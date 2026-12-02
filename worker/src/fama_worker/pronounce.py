"""Apply a User's pronunciation rules to speech after the Segment boundaries are fixed."""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from functools import lru_cache
from itertools import groupby
from typing import Protocol

from fama_worker.chunk import Segment


@dataclass(frozen=True)
class PronunciationRule:
    term: str
    spoken: str
    language: str | None
    case_sensitive: bool


def _primary(language: str) -> str:
    return language.lower().replace("_", "-").split("-", 1)[0]


def filter_rules(rules: Iterable[PronunciationRule], language: str) -> tuple[PronunciationRule, ...]:
    primary = _primary(language)
    return tuple(rule for rule in rules if rule.language is None or _primary(rule.language) == primary)


def rules_digest(rules: Iterable[PronunciationRule]) -> str:
    ordered = sorted((r.term, r.spoken, r.language or "", r.case_sensitive) for r in rules)
    if not ordered:
        return ""
    data = json.dumps(ordered, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def _alternation(terms: list[str]) -> str:
    """Factor shared prefixes without changing the order of matching branches."""
    parts = []
    for first, group in groupby(terms, key=lambda term: term[:1]):
        if not first:
            parts.extend("()" for _ in group)
            continue
        tails = [term[1:] for term in group]
        if len(tails) == 1:
            parts.append(re.escape(first + tails[0]) + "()")
        else:
            parts.append(re.escape(first) + _alternation(tails))
    return parts[0] if len(parts) == 1 else "(?:" + "|".join(parts) + ")"


class _Pronouncer(Protocol):
    def __call__(self, text: str, used: set[PronunciationRule] | None = None) -> str: ...


def compile_pronouncer(rules: Iterable[PronunciationRule]) -> _Pronouncer:
    return _compile_pronouncer(tuple(rules))


@lru_cache(maxsize=16)
def _compile_pronouncer(rules: tuple[PronunciationRule, ...]) -> _Pronouncer:
    # For equal lengths, prefer exact case, then a rule for the Document's language over a global one.
    ordered = sorted(rules, key=lambda r: (-len(r.term), not r.case_sensitive, r.language is None,
                                           r.term, r.language or "", r.spoken))
    if not ordered:
        return lambda text, used=None: text
    branches = []
    for sensitive, group in groupby(ordered, key=lambda rule: rule.case_sensitive):
        branch = _alternation([rule.term for rule in group])
        branches.append(branch if sensitive else f"(?i:{branch})")
    pattern = re.compile(r"(?<!\w)(?:" + "|".join(branches) + r")(?!\w)")

    def pronounce(text: str, used: set[PronunciationRule] | None = None) -> str:
        def substitute(match: re.Match[str]) -> str:
            assert match.lastindex is not None
            rule = ordered[match.lastindex - 1]
            if used is not None:
                used.add(rule)
            return rule.spoken

        return pattern.sub(substitute, text)

    return pronounce


def apply_to_segments(segments: Sequence[Segment], rules: Iterable[PronunciationRule], language: str, *,
                      used: set[PronunciationRule] | None = None) -> tuple[Segment, ...]:
    applicable = filter_rules(rules, language)
    if not applicable:
        return tuple(segments)
    pronounce = compile_pronouncer(applicable)
    return tuple(replace(segment, spoken=pronounce(segment.spoken, used)) for segment in segments)
