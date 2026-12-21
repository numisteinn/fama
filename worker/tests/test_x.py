from pathlib import Path

import httpx
import pytest

from fama_worker import work
from fama_worker.api import ClaimedJob
from fama_worker.extract import extract, x
from fama_worker.model import UrlSource


def _block(kind: str, text: str) -> dict:
    return {"type": kind, "text": text, "data": {}, "entityRanges": [], "inlineStyleRanges": []}


def _article(blocks: list[dict]) -> dict:
    return {
        "id": "20",
        "lang": None,
        "text": "https://x.com/i/article/99",
        "author": {"name": "Ada Writer", "screen_name": "ada"},
        "article": {
            "title": "  Ships   and Harbours ",
            "cover_media": {"media_info": {"original_img_url": "https://pbs.twimg.com/media/cover.jpg"}},
            "content": {"blocks": blocks, "entityMap": []},
        },
    }


def _reply(monkeypatch, response: httpx.Response) -> list[str]:
    calls: list[str] = []

    def get(url, **_):
        calls.append(url)
        return response

    monkeypatch.setattr(x.httpx, "get", get)
    monkeypatch.setattr(x, "download_cover", lambda url: None)
    return calls


@pytest.mark.parametrize("url, post", [
    ("https://x.com/addyosmani/status/2128026328871952420", "2128026328871952420"),
    ("https://twitter.com/jack/status/20?s=46&t=abc", "20"),
    ("https://www.x.com/i/status/20", "20"),
    ("https://mobile.twitter.com/jack/statuses/20/photo/1", "20"),
    ("https://x.com/i/web/status/20", "20"),
    ("https://x.com/jack", None),
    ("https://x.com/i/article/99", None),
    ("https://example.com/jack/status/20", None),
    ("https://notx.com/jack/status/20", None),
])
def test_post_id_matches_only_x_status_links(url, post):
    assert x.post_id(url) == post


def test_article_reads_headings_lists_and_quotes_and_skips_images():
    tweet = _article([
        _block("unstyled", "Boats leave the harbour at dawn every day of the year."),
        _block("atomic", " "),
        _block("header-two", "The morning tide"),
        _block("unordered-list-item", "Check the ropes before you leave."),
        _block("ordered-list-item", "Count the crew twice."),
        _block("blockquote", "The sea keeps no promises."),
        _block("code-block", "print('hello')"),
    ])
    document, declared = x.from_post(tweet, fetch_cover=False)

    assert (document.title, document.author, declared) == ("Ships and Harbours", "Ada Writer", "")
    assert [c.title for c in document.chapters] == ["Ships and Harbours"]
    assert " ".join(document.chapters[0].text.split()) == (
        "Boats leave the harbour at dawn every day of the year. The morning tide. "
        "Check the ropes before you leave. Count the crew twice. The sea keeps no promises."
    )


def test_long_article_splits_at_its_headings():
    paragraph = "The crew rows past the lighthouse and waves to the keeper. " * 30
    blocks = [_block("unstyled", paragraph)]
    for name in ("One", "Two", "Three"):
        blocks += [_block("header-two", f"Part {name}")] + [_block("unstyled", paragraph)] * 3
    document, _ = x.from_post(_article(blocks), fetch_cover=False)

    assert [c.title for c in document.chapters] == ["Ships and Harbours", "Part One", "Part Two", "Part Three"]


def test_plain_post_drops_links_and_titles_from_its_first_words():
    tweet = {
        "lang": "en",
        "text": "Morning tide is high today, so the ferry leaves at nine sharp.\n\nRead more https://example.com/tide",
        "author": {"name": "Harbour Master"},
    }
    document, declared = x.from_post(tweet)

    assert declared == "en"
    assert document.title == "Morning tide is high today, so the ferry"
    assert document.author == "Harbour Master"
    assert document.chapters[0].text == "Morning tide is high today, so the ferry leaves at nine sharp.\n\nRead more"


def test_x_link_extracts_through_fxtwitter(monkeypatch):
    paragraph = "Boats leave the harbour at dawn and come back when the light goes."
    calls = _reply(monkeypatch, httpx.Response(200, json={"code": 200, "tweet": _article([_block("unstyled", paragraph)])}))

    document = extract(UrlSource("https://x.com/ada/status/20?s=20"))

    assert calls == ["https://api.fxtwitter.com/status/20"]
    assert document.title == "Ships and Harbours"
    assert document.language == "en"


@pytest.mark.parametrize("response", [
    httpx.Response(200, text="<html><head><title>FxTwitter</title></head></html>"),
    httpx.Response(200, json={"code": 404, "message": "NOT_FOUND"}),
    httpx.Response(401, json={"code": 401, "message": "PRIVATE_TWEET"}),
])
def test_missing_or_private_post_has_a_plain_reason(monkeypatch, response):
    _reply(monkeypatch, response)
    with pytest.raises(ValueError, match="X has no public post at this link"):
        extract(UrlSource("https://x.com/ada/status/1"))


def test_fxtwitter_failure_names_the_code(monkeypatch):
    _reply(monkeypatch, httpx.Response(500, json={"code": 500, "message": "API_FAIL"}))
    with pytest.raises(ValueError, match=r"FxTwitter answered with an error \(500\)"):
        extract(UrlSource("https://x.com/ada/status/1"))


def test_worker_ignores_the_uploaded_shell_of_an_x_page(tmp_path: Path):
    class NoApi:
        def source(self, job):
            raise AssertionError("the worker must not read the uploaded X page")

    job = ClaimedJob("ep", "lease", UrlSource("https://x.com/ada/status/20"), "/api/worker/jobs/ep/source",
                     None, None, None, 1.0, {})
    assert work._source(NoApi(), job, tmp_path) == UrlSource("https://x.com/ada/status/20")
