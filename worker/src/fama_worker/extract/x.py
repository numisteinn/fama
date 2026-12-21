"""X posts and X Articles. The x.com page is a script shell, so the text comes from the FxTwitter API."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import httpx

from fama_worker.extract.common import END_SECTIONS, LONG_ARTICLE_WORDS, heading_sentence, paragraphs, words
from fama_worker.extract.plain import first_words
from fama_worker.extract.web import USER_AGENT, download_cover
from fama_worker.model import Chapter, Document

API = "https://api.fxtwitter.com/status/{id}"
_HOSTS = {"x.com", "twitter.com", "mobile.x.com", "mobile.twitter.com"}
_STATUS = re.compile(r"^/(?:i/web/|i/|[A-Za-z0-9_]{1,15}/)status(?:es)?/(\d+)(?:/|$)", re.IGNORECASE)
_URL = re.compile(r"https?://\S+")
_HEADINGS = {"header-one": 1, "header-two": 2, "header-three": 3}
_SKIPPED = {"atomic", "code-block"}
_COVER_HOST = "pbs.twimg.com"


def post_id(url: str) -> str | None:
    """The post ID of an x.com or twitter.com status link, or None for any other URL."""
    parsed = urlparse(url)
    host = (parsed.hostname or "").removeprefix("www.")
    match = _STATUS.match(parsed.path) if parsed.scheme in ("http", "https") and host in _HOSTS else None
    return match[1] if match else None


def _post(post: str) -> dict[str, Any]:
    try:
        response = httpx.get(API.format(id=post), follow_redirects=True, timeout=30,
                             headers={"User-Agent": USER_AGENT})
    except httpx.HTTPError as error:
        raise ValueError(f"Could not reach FxTwitter for this X post: {error}") from error
    try:
        data = response.json()
    except ValueError:
        data = None
    if isinstance(data, dict) and data.get("code") == 200 and isinstance(data.get("tweet"), dict):
        return data["tweet"]
    # FxTwitter answers a missing or private post with a 200 HTML page or a JSON code.
    code = data.get("code") if isinstance(data, dict) and data.get("code") is not None else response.status_code
    if code in (200, 401, 404):
        raise ValueError("X has no public post at this link.")
    raise ValueError(f"FxTwitter answered with an error ({code}).")


def _text(value: Any) -> str:
    return " ".join(str(value or "").split())


def article_chapters(blocks: Any, title: str) -> list[Chapter]:
    """Draft.js blocks to chapters. The block text is plain text, so it is not parsed as markdown.

    Short articles stay one chapter with headings read inline. Long ones get one chapter per
    top-level heading. Images, embeds, code and citation sections are not read.
    """
    sections: list[tuple[int, str, list[str]]] = [(0, "", [])]
    for block in blocks if isinstance(blocks, list) else []:
        if not isinstance(block, dict):
            continue
        kind, text = block.get("type") or "unstyled", _text(block.get("text"))
        if not text or kind in _SKIPPED:
            continue
        if kind in _HEADINGS:
            sections.append((_HEADINGS[kind], text, []))
        else:
            sections[-1][2].append(text)

    kept: list[tuple[int, str, list[str]]] = []
    dropped_level: int | None = None
    for level, heading, body in sections:
        if dropped_level is not None and level > dropped_level:
            continue
        dropped_level = None
        if heading and END_SECTIONS.match(heading):
            dropped_level = level
            continue
        kept.append((level, heading, body))

    total = sum(words(p) for _, _, body in kept for p in body)
    levels = [level for level, heading, _ in kept if heading]
    split_level = min(levels) if levels and total > LONG_ARTICLE_WORDS else None
    chapters: list[tuple[str, list[str]]] = [(title, [])]
    for level, heading, body in kept:
        if split_level is not None and level == split_level:
            chapters.append((heading, []))
        elif heading:
            chapters[-1][1].append(heading_sentence(heading))
        chapters[-1][1].extend(body)
    return [Chapter(t, "\n\n".join(parts)) for t, parts in chapters if any(words(p) for p in parts)]


def cover_url(article: dict[str, Any]) -> str | None:
    """The article's cover image, only from X's image host."""
    image = ((article.get("cover_media") or {}).get("media_info") or {}).get("original_img_url")
    if not isinstance(image, str):
        return None
    parsed = urlparse(image)
    return image if parsed.scheme == "https" and parsed.hostname == _COVER_HOST else None


def _language(tweet: dict[str, Any]) -> str:
    """The declared language, without X's codes that name no language (und, zxx, art, qaa-qtz)."""
    lang = tweet.get("lang")
    if not isinstance(lang, str) or not re.fullmatch(r"[a-z]{2,3}", lang):
        return ""
    return "" if lang in ("und", "zxx", "art") or "qaa" <= lang <= "qtz" else lang


def from_post(tweet: dict[str, Any], *, fetch_cover: bool = True) -> tuple[Document, str]:
    """Return the document (language unset) and the declared language."""
    author = _text((tweet.get("author") or {}).get("name")) or None
    article = tweet.get("article")
    if isinstance(article, dict):
        title = _text(article.get("title")) or "X article"
        chapters = article_chapters((article.get("content") or {}).get("blocks"), title)
        if not chapters:
            raise ValueError("Found no text to read in this X article.")
        image = cover_url(article)
        cover = download_cover(image) if fetch_cover and image else None
        return Document(title, author, "", tuple(chapters), cover), _language(tweet)
    text = paragraphs(_URL.sub("", str(tweet.get("text") or "")))
    if not text:
        raise ValueError("Found no text to read in this X post.")
    return Document(first_words(text), author, "", (Chapter(first_words(text), text),)), _language(tweet)


def extract_post(post: str) -> tuple[Document, str]:
    return from_post(_post(post))
