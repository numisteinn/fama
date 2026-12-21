"""X posts and X Articles. The x.com page is a script shell, so the text comes from the FxTwitter API."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import httpx

from fama_worker.extract.common import markdown_chapters, paragraphs
from fama_worker.extract.plain import first_words
from fama_worker.extract.web import USER_AGENT, download_cover
from fama_worker.model import Chapter, Document

API = "https://api.fxtwitter.com/status/{id}"
_HOSTS = {"x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"}
_STATUS = re.compile(r"^/(?:i/web/|i/|[A-Za-z0-9_]{1,15}/)status(?:es)?/(\d+)")
_URL = re.compile(r"https?://\S+")
_HEADINGS = {"header-one": "##", "header-two": "###", "header-three": "####"}
_LISTS = {"unordered-list-item": "- ", "ordered-list-item": "1. "}


def post_id(url: str) -> str | None:
    """The post ID of an x.com or twitter.com status link, or None for any other URL."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").removeprefix("www.")
    match = _STATUS.match(parsed.path) if host in _HOSTS else None
    return match[1] if match else None


def _post(post: str) -> dict[str, Any]:
    try:
        response = httpx.get(API.format(id=post), follow_redirects=True, timeout=30,
                             headers={"User-Agent": USER_AGENT})
    except httpx.TransportError as error:
        raise ValueError(f"Could not reach FxTwitter for this X post: {error}") from error
    try:
        data = response.json()
    except ValueError:
        data = None
    if isinstance(data, dict) and data.get("code") == 200 and isinstance(data.get("tweet"), dict):
        return data["tweet"]
    # FxTwitter answers a missing or private post with a 200 HTML page or a JSON code.
    code = data.get("code") if isinstance(data, dict) else response.status_code
    if code in (200, 401, 404):
        raise ValueError("X has no public post at this link.")
    raise ValueError(f"FxTwitter answered with an error ({code}).")


def article_markdown(blocks: list[dict[str, Any]]) -> str:
    """Draft.js blocks to markdown. Images, embeds and code are not read."""
    lines: list[str] = []
    for block in blocks:
        kind, text = block.get("type", "unstyled"), " ".join(str(block.get("text", "")).split())
        if not text or kind in ("atomic", "code-block"):
            continue
        if kind in _HEADINGS:
            lines.append(f"{_HEADINGS[kind]} {text}")
        elif kind in _LISTS:
            lines.append(f"{_LISTS[kind]}{text}")
        elif kind == "blockquote":
            lines.append(f"> {text}")
        else:
            lines.append(text)
    return "\n\n".join(lines)


def _language(tweet: dict[str, Any]) -> str:
    lang = tweet.get("lang") or ""
    return lang if re.fullmatch(r"[a-z]{2,3}", lang) and lang not in ("und", "zxx", "qme", "qht") else ""


def from_post(tweet: dict[str, Any], *, fetch_cover: bool = True) -> tuple[Document, str]:
    """Return the document (language unset) and the declared language."""
    author = (tweet.get("author") or {}).get("name") or None
    article = tweet.get("article")
    if isinstance(article, dict):
        title = " ".join(str(article.get("title") or "").split()) or "X article"
        markdown = article_markdown((article.get("content") or {}).get("blocks") or [])
        _, chapters = markdown_chapters(markdown, title)
        image = ((article.get("cover_media") or {}).get("media_info") or {}).get("original_img_url")
        cover = download_cover(image) if fetch_cover else None
        return Document(title, author, "", tuple(chapters), cover), _language(tweet)
    text = paragraphs(_URL.sub("", str(tweet.get("text") or "")))
    if not text:
        raise ValueError("Found no text to read in this X post.")
    return Document(first_words(text), author, "", (Chapter(first_words(text), text),)), _language(tweet)


def extract_post(post: str) -> tuple[Document, str]:
    return from_post(_post(post))
