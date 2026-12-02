import hashlib
import json
from time import perf_counter

from fama_worker.api import parse_work
from fama_worker.chunk import Segment
from fama_worker.model import Chapter, Document, VoiceRef
from fama_worker.pipeline import chapter_input_hash, plan
from fama_worker.pronounce import PronunciationRule, apply_to_segments, compile_pronouncer, filter_rules, rules_digest
from fama_worker.sample import make_sample


def test_language_filter_matches_primary_tag_and_keeps_global_rules():
    english = PronunciationRule("Fama", "Fah-mah", "en", False)
    icelandic = PronunciationRule("Fama", "Famma", "is-IS", False)
    global_rule = PronunciationRule("Fama", "Fama app", None, False)
    rules = (english, icelandic, global_rule)
    assert filter_rules(rules, "EN-US") == (english, global_rule)
    assert filter_rules(rules, "is-IS") == (icelandic, global_rule)
    assert filter_rules(rules, "fr") == (global_rule,)
    assert compile_pronouncer(filter_rules(rules, "en"))("Fama") == "Fah-mah"


def test_unicode_word_boundaries_case_and_longest_literal_match():
    rules = (
        PronunciationRule("Ár", "R", None, False),
        PronunciationRule("Ár", "S", "is", True),
        PronunciationRule("ár og dagur", "árabil", None, False),
        PronunciationRule("C++", "C plus plus", None, True),
    )
    pronounce = compile_pronouncer(rules)
    assert pronounce("(ÁR), Ár; ár, árin, hálfár, Ár2, sár, sÁr.") == "(R), S; R, árin, hálfár, Ár2, sár, sÁr."
    assert pronounce("Ár og dagur; C++, c++; Ár og dagurinn.") == "árabil; C plus plus, c++; S og dagurinn."


def test_only_spoken_is_rewritten_and_replacements_are_literal():
    first = Segment("Ár og 3 dagar.", "Ár og þrír dagar.", False)
    second = Segment("Næsta ár.", "Næsta ár.", True)
    rules = (
        PronunciationRule("þrír", r"tveir\1", "is", False),
        PronunciationRule("tveir", "einn", "is", False),
    )
    assert apply_to_segments([first, second], rules, "is-IS") == (
        Segment(first.text, r"Ár og tveir\1 dagar.", False), second,
    )


def test_old_claims_parse_and_both_new_work_types_carry_rules():
    base = {"episodeId": "e1", "leaseToken": "lease", "documentPath": "/document", "speed": 1}
    for claim in (
        {**base, "_tag": "Narrate", "source": {"_tag": "Text", "title": None, "text": "Fama"},
         "sourcePath": None, "coverPath": None, "voice": None, "chapters": []},
        {**base, "_tag": "Sample", "voice": "tone:a"},
    ):
        assert parse_work(claim).pronunciations == ()
        assert parse_work({**claim, "pronunciations": [
            {"term": "Fama", "spoken": "Fah-mah", "language": None, "caseSensitive": True},
        ]}).pronunciations == (PronunciationRule("Fama", "Fah-mah", None, True),)


def test_chapter_hash_keeps_exact_v1_and_v2_adds_new_inputs():
    chapter = Chapter("First", "Fama reads aloud.")
    document = Document("Fama", "Þóra", "en", (chapter,))
    voice = VoiceRef("tone", "a")
    inputs = [0, chapter.title, chapter.text, document.title, document.author, document.language, str(voice), 1.0, "v1"]

    def digest(payload):
        return hashlib.sha256(json.dumps(payload).encode("utf-8")).hexdigest()

    assert rules_digest(()) == ""
    assert chapter_input_hash(document, 0, voice, 1, "v1", "", "") == digest(["chapter-v1", *inputs])
    first = PronunciationRule("Fama", "Fah-mah", None, False)
    second = PronunciationRule("aloud", "a loud", "en", True)
    canonical = rules_digest([first, second])
    assert canonical == rules_digest([second, first])
    assert chapter_input_hash(document, 0, voice, 1, "v1", canonical) == digest(["chapter-v2", *inputs, canonical, ""])
    assert chapter_input_hash(document, 0, voice, 1, "v1", llm_key="model:v1") == digest([
        "chapter-v2", *inputs, "", "model:v1",
    ])
    changed = rules_digest([PronunciationRule("Fama", "Fah muh", None, False), second])
    assert chapter_input_hash(document, 0, voice, 1, "v1", changed) != digest(["chapter-v2", *inputs, canonical, ""])


def test_narration_plan_and_sample_add_rules_after_segmentation(tone, tmp_path):
    document = Document("About Fama", None, "en", (
        Chapter("First", "Fama reads a story here. Fama reads another story."),
        Chapter("Second", "Then we hear the last story."),
    ))
    voice = VoiceRef("tone", "a")
    rule = PronunciationRule("Fama", "Fah. Mah", None, False)
    base = plan(document, voice, 1, tone).chapters
    first, second = plan(document, voice, 1, tone, pronunciations=(rule,)).chapters
    assert [segment.text for segment in first.intro + first.body] == [s.text for s in base[0].intro + base[0].body]
    assert first.pronunciation_digest == rules_digest([rule])
    assert second == base[1]
    assert first.intro[0].spoken == "About Fah. Mah."
    assert first.body[0].spoken == "Fah. Mah reads a story here."

    make_sample(document, voice, 1, tmp_path / "sample.m4a", pronunciations=(rule,))
    assert tone.calls == [segment.spoken for segment in first.body]


def test_500_rules_rewrite_10000_words_in_under_50_ms():
    rules = tuple(PronunciationRule(f"harbour {index:03}", "port", None, index % 2 == 0) for index in range(500))
    # Exercise hits and misses with a common prefix. Include the cold compilation in the measurement.
    text = "Harbour 499 and harbour 498 are open. Harbour 999 closed. " * 10
    batch = [Segment(text, text, True)] * 100
    assert sum(len(segment.spoken.split()) for segment in batch) == 10_000
    start = perf_counter()
    rewritten = apply_to_segments(batch, rules, "en")
    elapsed_ms = (perf_counter() - start) * 1000
    assert elapsed_ms < 50, f"Pronunciation pass took {elapsed_ms:.1f} ms"
    assert rewritten[0].spoken.startswith("port and port are open. Harbour 999 closed.")
