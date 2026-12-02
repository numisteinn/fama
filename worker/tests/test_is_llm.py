import hashlib
import json
from dataclasses import replace
from pathlib import Path

import httpx
import pytest

from fama_worker import cli, work
from fama_worker.cache import ChunkCache
from fama_worker.chunk import Segment, segments
from fama_worker.is_llm import IcelandicLlmConfig, apply_icelandic_llm, needs_icelandic_llm
from fama_worker.model import Chapter, Document, VoiceRef
from fama_worker.normalize import normalize
from fama_worker.pipeline import narrate
from fama_worker.pronounce import PronunciationRule

INPUT = "Hún á 3 bækur."
RULE_BASED = "Hún á þrír bækur."
REWRITTEN = "Hún á þrjár bækur."
CONFIG = IcelandicLlmConfig("test-model", "http://127.0.0.1:11434/v1/", "test-key")
VOICE = VoiceRef("tone", "a")


def _completion(content: str, **fields) -> httpx.Response:
    return httpx.Response(200, json={"choices": [{"message": {"content": content, **fields}}]})


@pytest.fixture
def llm_http(monkeypatch):
    def use(handler):
        client = httpx.Client(transport=httpx.MockTransport(handler))
        clients.append(client)
        monkeypatch.setattr(httpx, "post", client.post)

    clients = []
    yield use
    for client in clients:
        client.close()


def _document(language: str = "is", text: str = INPUT) -> Document:
    return Document("Fréttir", None, language, (Chapter("Fréttir", text),))


def test_prefilter_limits_calls_on_1000_words_of_news_prose(tmp_path, llm_http):
    prose = (Path(__file__).parent / "fixtures" / "icelandic-news.txt").read_text(encoding="utf-8")
    assert len(prose.split()) == 1000
    batch = segments(prose, 500, lambda text: normalize(text, "is"))
    calls = []

    def answer(request):
        spoken = json.loads(request.content)["messages"][-1]["content"]
        calls.append(spoken)
        return _completion(spoken)

    llm_http(answer)
    assert apply_icelandic_llm(batch, "is", CONFIG, tmp_path) == tuple(batch)
    assert 0 < len(calls) / len(batch) < 0.40


@pytest.mark.parametrize("text", [
    INPUT, "Verkið hefst 1. maí.", "Sjá kafla XL.", "Á XIX. öld.", "Karl XVI Gústaf var konungur.", "Jóhannes Páll II",
    "Þetta kostar €.", "Verðið er gefið upp í ISK.", "Notkun er gefin upp í kWh.",
    "Hlutfallið er gefið upp í %.", "Þetta er skv. reglunum.", "Þetta er t. d. oft nefnt.",
])
def test_prefilter_accepts_speech_patterns(text):
    assert needs_icelandic_llm(text)


@pytest.mark.parametrize("text", [
    "Hún á margar bækur.", "Skrifaðu orðið lok.", "Merkin IV og VII hurfu af töflunni.",
    "Leitaðu í kaflanum um hafnir.", "Það var gaman að hitta fólkið í bænum.",
])
def test_prefilter_skips_plain_prose(text):
    assert not needs_icelandic_llm(text)


def test_rewrite_keeps_segment_text_and_uses_disk_cache(tmp_path, llm_http):
    segment = Segment(INPUT, RULE_BASED, True)
    calls = []

    def answer(request):
        calls.append(request)
        assert request.method == "POST"
        assert request.url == "http://127.0.0.1:11434/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-key"
        body = json.loads(request.content)
        assert body["model"] == CONFIG.model
        assert body["messages"][-1] == {"role": "user", "content": RULE_BASED}
        return _completion(REWRITTEN)

    llm_http(answer)
    first = apply_icelandic_llm([segment, segment], "is-IS", CONFIG, tmp_path)
    assert first == (replace(segment, spoken=REWRITTEN),) * 2
    assert first[0] is not segment
    key = hashlib.sha256(json.dumps(["is-llm-v1", RULE_BASED, CONFIG.model, CONFIG.prompt_version]).encode()).hexdigest()
    assert (tmp_path / "is-llm" / key[:2] / f"{key}.txt").read_text(encoding="utf-8") == REWRITTEN
    assert apply_icelandic_llm([segment, segment], "is", CONFIG, tmp_path) == first
    assert len(calls) == 1
    apply_icelandic_llm([segment], "is", replace(CONFIG, prompt_version="is-norm-v2"), tmp_path)
    assert len(calls) == 2


@pytest.mark.parametrize("failure", ["timeout", "http", "invalid-json", "invalid-shape",
                                    "empty", "too-long", "refusal", "explicit-refusal"])
def test_narration_uses_rule_based_speech_on_llm_failure(tone, tmp_path, llm_http, caplog, failure):
    def answer(request):
        if failure == "timeout":
            raise httpx.ReadTimeout("test timeout", request=request)
        return {
            "http": lambda: httpx.Response(503),
            "invalid-json": lambda: httpx.Response(200, text="invalid JSON"),
            "invalid-shape": lambda: httpx.Response(200, json={"choices": []}),
            "empty": lambda: _completion("   "),
            "too-long": lambda: _completion(REWRITTEN * 4),
            "refusal": lambda: _completion("Ég get ekki aðstoðað við það."),
            "explicit-refusal": lambda: _completion(REWRITTEN, refusal="refused"),
        }[failure]()

    llm_http(answer)
    cache = ChunkCache(tmp_path / "cache")
    book = narrate(_document(), VOICE, 1, tmp_path / "out", icelandic_llm=CONFIG, cache=cache)
    assert book.path.is_file() and book.duration_ms > 0
    assert tone.calls == ["Fréttir.", RULE_BASED]
    assert "Using rule-based speech." in caplog.text
    assert not list(cache.root.rglob("*.txt"))


def test_llm_chapter_hash_is_versioned_only_for_enabled_icelandic(tone, tmp_path, llm_http):
    calls = []

    def answer(request):
        calls.append(request)
        return _completion(REWRITTEN)

    llm_http(answer)
    for language, config, llm_key in [
        ("is", None, ""), ("en", CONFIG, ""), ("is", CONFIG, "test-model:is-norm-v1"),
        ("is", replace(CONFIG, prompt_version="is-norm-v2"), "test-model:is-norm-v2"),
        ("is-IS", CONFIG, "test-model:is-norm-v1"),
    ]:
        document = _document(language, "She has 3 books." if language == "en" else INPUT)
        book = narrate(document, VOICE, 1, tmp_path, icelandic_llm=config)
        inputs = ["chapter-v2" if llm_key else "chapter-v1", 0, "Fréttir", document.chapters[0].text,
                  "Fréttir", None, language, str(VOICE), 1.0, tone.model_version]
        if llm_key:
            inputs.extend(["", llm_key])
        assert book.chapters[0].input_hash == hashlib.sha256(json.dumps(inputs).encode()).hexdigest()
    assert len(calls) == 3


def test_user_pronunciation_rule_wins_after_llm(tone, tmp_path, llm_http):
    llm_http(lambda _: _completion(REWRITTEN))
    rules = (PronunciationRule("þrjár", "þrennar", "is", False),)
    book = narrate(_document(), VOICE, 1, tmp_path, icelandic_llm=CONFIG, pronunciations=rules)
    assert tone.calls[-1] == "Hún á þrennar bækur."
    timing = json.loads(book.chapters[0].timing.read_text())
    assert timing["segments"][-1]["text"] == INPUT


def test_work_cli_prefers_flags_to_env(monkeypatch):
    monkeypatch.setenv("FAMA_IS_LLM_MODEL", "env-model")
    monkeypatch.setenv("FAMA_IS_LLM_URL", "http://env-server/v1")
    monkeypatch.setenv("FAMA_IS_LLM_API_KEY", "env-key")
    seen = []
    monkeypatch.setattr(work, "run", lambda *args, **kwargs: seen.append(kwargs["icelandic_llm"]))
    args = ["work", "--api", "http://api", "--token", "token"]
    cli.main(args)
    cli.main(args + ["--icelandic-llm", CONFIG.model, "--icelandic-llm-url", CONFIG.base_url,
                     "--icelandic-llm-key", CONFIG.api_key])
    assert seen == [IcelandicLlmConfig("env-model", "http://env-server/v1", "env-key"), CONFIG]
