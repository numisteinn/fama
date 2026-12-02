"""Measure the cost of synthesizing a fixed corpus on Modal, or replay a capture offline."""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from collections.abc import Iterator, Mapping, Sequence
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from itertools import cycle, islice
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPORT_PATH = HERE / "COSTS.md"
RAW_PATH = HERE.parent / "out" / "modal-cost.json"
CORPUS_VERSION = "harbour-v1"
RATE_SOURCE = "https://modal.com/pricing"
RATE_DATE = "2026-12-02"
GPU_RATES = {"T4": 0.000150, "L4": 0.000206, "A10G": 0.000275}
CPU_CORE_RATE = 0.0000131
MEMORY_GIB_RATE = 0.00000222
CPU_CORES = 2
MEMORY_MIB = 4096
CPU_MEMORY_RATE = CPU_CORES * CPU_CORE_RATE + MEMORY_MIB / 1024 * MEMORY_GIB_RATE
DEFAULT_RATES = {tier: rate + CPU_MEMORY_RATE for tier, rate in GPU_RATES.items()} | {"CPU": CPU_MEMORY_RATE}
WARM_READS = 3
JOB_MINUTES = (10, 30, 60)
PENDING = "PENDING: requires operator-approved Modal run"

# Original article prose. Repeat whole paragraphs to give each Voice roughly 10 minutes
# of audio. Keep the corpus version and ffprobe references in step with the inputs.
ARTICLES = {
    "en": (
        "The first ferry leaves the harbour before the shops open. From the upper deck, passengers can see "
        "the lights of the town reflected in the water. The crossing is usually calm, but a strong wind from "
        "the west can delay the boat by half an hour. In winter the crew checks the forecast before each trip.\n\n"
        "At the far end of the quay, a stone warehouse has stood since 1926. The fishing company that built "
        "it kept salt on the ground floor and nets upstairs. A narrow door once opened straight onto the "
        "water. Today it leads to a small exhibition about the people who worked on the boats.\n\n"
        "Last spring, volunteers cleared the path between the village and the lighthouse. They lifted the "
        "loose stones and rebuilt two steps where rain had washed out the slope. The route is 3.5 kilometres "
        "long. The shortest way back follows the old road past the school and the post office.\n\n"
        "When the tide falls, the sand between the rocks is dark and firm. Small pools hold shore crabs and "
        "the occasional fish. Visitors often stop at the largest pool, just below the path. From there, the "
        "best view of the islands is to the north, where the cliffs rise above the channel.\n\n"
        "The harbour office keeps records of every crossing. On 17 June, the summer timetable comes into "
        "effect and the boats run later in the evening. The last departure from the island is at nine. Even "
        "on a quiet day, it is worth arriving early enough to watch the crew tie up at the pier.\n\n"
        "The station at the mouth of the bay reports the wind and the height of the waves. Its measurements "
        "help the ferry crew decide whether to sail. They also help the people who maintain the sea wall. "
        "Every autumn, the town uses the records to decide which parts of the wall need repair."
    ),
    "is": (
        "Fyrsta ferjan fer úr höfn áður en verslanirnar opna. Frá efra þilfarinu sjá farþegar ljósin í bænum "
        "speglast í vatninu. Yfirleitt er sjórinn kyrr, en hvass vestanvindur getur tafið bátinn um hálfa "
        "klukkustund. Á veturna skoðar áhöfnin veðurspána fyrir hverja ferð.\n\n"
        "Við enda bryggjunnar stendur steinhús sem var reist árið 1926. Útgerðin geymdi salt á neðri hæð og "
        "net á þeirri efri. Einu sinni opnaðist mjó hurð beint út að sjó. Þar er nú lítil sýning um fólkið "
        "sem vann á bátunum og fjölskyldurnar sem biðu eftir því í landi.\n\n"
        "Síðasta vor hreinsuðu sjálfboðaliðar stíginn milli þorpsins og vitans. Þeir fjarlægðu lausa steina "
        "og hlóðu tvö ný þrep þar sem rigningin hafði rofið brekkuna. Leiðin er 3,5 kílómetrar. Stysta leiðin "
        "til baka liggur eftir gamla veginum fram hjá skólanum og pósthúsinu.\n\n"
        "Þegar fjarar er sandurinn milli klettanna dökkur og þéttur. Í litlum pollum má sjá krabba og stöku "
        "fisk. Gestir staldra oft við stærsta pollinn fyrir neðan stíginn. Þaðan sést vel til eyjanna í "
        "norðri, þar sem klettarnir rísa bratt upp úr sundinu.\n\n"
        "Hafnarskrifstofan heldur skrá yfir allar ferðir ferjunnar. Sumaráætlunin tekur gildi 17. júní og þá "
        "siglir báturinn lengur fram eftir kvöldi. Síðasta ferðin frá eyjunni er klukkan níu. Jafnvel á "
        "rólegum degi er gaman að koma snemma og horfa á áhöfnina festa bátinn við bryggjuna.\n\n"
        "Veðurstöðin við mynni fjarðarins mælir vind og ölduhæð. Mælingarnar hjálpa áhöfninni að ákveða hvort "
        "óhætt sé að sigla. Þær nýtast líka fólkinu sem sér um sjóvarnargarðinn. Á hverju hausti skoðar "
        "bærinn gögnin og velur þá hluta garðsins sem þarf að laga fyrir veturinn."
    ),
}
PARAGRAPH_COUNTS = {"en": 33, "is": 31}
TITLES = {"en": "Life at the harbour", "is": "Lífið við höfnina"}
WARM_UP = {"en": "The harbour opens in the morning.", "is": "Höfnin opnar snemma um morguninn."}


@dataclass(frozen=True)
class Fixture:
    language: str
    voice: str
    reference_seconds: float

    @property
    def text(self) -> str:
        paragraphs = ARTICLES[self.language].split("\n\n")
        return "\n\n".join(islice(cycle(paragraphs), PARAGRAPH_COUNTS[self.language]))


FIXTURES = (
    Fixture("en", "kokoro:af_heart", 599.280000),
    Fixture("is", "piper:is_IS-salka-medium", 614.299456),
    Fixture("is", "piper:is_IS-steinn-medium", 573.644490),
)
BY_VOICE = {fixture.voice: fixture for fixture in FIXTURES}


@dataclass(frozen=True)
class WarmRead:
    audio_seconds: float
    synthesis_wall_seconds: float


@dataclass(frozen=True)
class Measurement:
    tier: str
    voice: str
    initialization_seconds: float
    startup_proxy_seconds: float
    reads: tuple[WarmRead, ...]


@dataclass(frozen=True)
class Cost:
    rtf: float
    warm: float
    cold: tuple[float, ...]


def validate_duration(audio_seconds: float, reference_seconds: float) -> None:
    positive_number(reference_seconds, "reference_seconds")
    if not math.isfinite(audio_seconds) or not 0.95 * reference_seconds <= audio_seconds <= 1.05 * reference_seconds:
        raise ValueError(f"audio duration {audio_seconds:.2f}s is outside 5% of reference {reference_seconds:.2f}s")


def cost_per_audio_hour(measurement: Measurement, reference_seconds: float, rate: float) -> Cost:
    positive_number(rate, "rate")
    positive_number(measurement.initialization_seconds, "initialization_seconds")
    positive_number(measurement.startup_proxy_seconds, "startup_proxy_seconds", allow_zero=True)
    if not measurement.reads:
        raise ValueError("at least one warm read is required")
    for read in measurement.reads:
        validate_duration(read.audio_seconds, reference_seconds)
        positive_number(read.synthesis_wall_seconds, "synthesis_wall_seconds")
    audio_seconds = sum(read.audio_seconds for read in measurement.reads)
    synthesis_seconds = sum(read.synthesis_wall_seconds for read in measurement.reads)
    rtf = audio_seconds / synthesis_seconds
    warm = rate * 3600 / rtf
    cold_seconds = measurement.initialization_seconds + measurement.startup_proxy_seconds
    cold = tuple(warm + rate * cold_seconds * 60 / minutes for minutes in JOB_MINUTES)
    return Cost(rtf, warm, cold)


def positive_number(value: object, field: str, *, allow_zero: bool = False) -> float:
    if not isinstance(value, (float, int)) or isinstance(value, bool) or not math.isfinite(value):
        raise ValueError(f"{field} must be a finite number")
    if value < 0 or (value == 0 and not allow_zero):
        requirement = "non-negative" if allow_zero else "positive"
        raise ValueError(f"{field} must be {requirement}")
    return float(value)


def benchmark_plan(tiers: Sequence[str]) -> Iterator[tuple[str, Fixture]]:
    for tier in tiers:
        for fixture in FIXTURES:
            if tier != "CPU" or fixture.language == "is":
                yield tier, fixture


def fixture_table() -> str:
    lines = ["| Language | Voice | Body words | Body paragraphs | Reference audio (s) |",
             "|---|---|---:|---:|---:|"]
    for fixture in FIXTURES:
        paragraphs = fixture.text.count("\n\n") + 1
        lines.append(f"| {fixture.language} | `{fixture.voice}` | {len(fixture.text.split())} | "
                     f"{paragraphs} | {fixture.reference_seconds:.2f} |")
    return "\n".join(lines)


def render_report(measurements: Sequence[Measurement], rates: Mapping[str, float]) -> str:
    results = {(row.tier, row.voice): row for row in measurements}
    lines = [
        "# Modal synthesis cost",
        "",
        "## Method",
        "",
        f"Corpus `{CORPUS_VERSION}` uses fixed English and Icelandic article prose. The same passage repeats to "
        "give each Voice about 10 minutes of audio at speed 1.0. Each reference is the `ffprobe` duration of an "
        "AAC Chapter that the local Worker made on Apple Silicon (Kokoro on MPS, Piper on CPU). Every timed read "
        "must be within 5% of its Voice reference.",
        "",
        f"Each tier and Voice gets a fresh container with baked model weights. The first short synthesis loads "
        f"the model. Then the Worker renders the Chapter {WARM_READS} times with its normal Segment plan and "
        "no chunk cache. Timed synthesis includes Chapter audio assembly. RTF is total audio seconds divided "
        "by total synthesis wall seconds across the reads. Higher is faster.",
        "",
        "Warm USD per audio hour is the effective rate times 3,600 divided by RTF. Each cold estimate adds "
        "one start per 10, 30, or 60 minutes of audio. Start seconds include imports, model load and the first "
        "short synthesis, plus the first call's round trip less its in-container time. This last part is a "
        "proxy that includes queue and network time. These estimates omit image builds, idle time, Episode "
        "extraction, encoding, and API I/O. Use Modal usage for billed totals.",
        "",
        "Kokoro uses CUDA on GPU tiers. Piper uses ONNX Runtime on CPU in all rows. Piper on a GPU tier still "
        "pays for reserving the GPU. The CPU tier measures both Piper Voices.",
        "",
        "## Corpus",
        "",
        fixture_table(),
        "",
        "## Rates",
        "",
        f"[Modal list prices]({RATE_SOURCE}) checked {RATE_DATE}. Effective rates use "
        f"{CPU_CORES} physical CPU cores and {MEMORY_MIB / 1024:g} GiB RAM per container. Modal can charge for "
        "usage above these requests.",
        "",
        "| Resource | List USD/s per unit | Unit |",
        "|---|---:|---|",
        *(f"| {tier} | {rate:.8f} | GPU |" for tier, rate in GPU_RATES.items()),
        f"| CPU | {CPU_CORE_RATE:.8f} | physical core |",
        f"| Memory | {MEMORY_GIB_RATE:.8f} | GiB |",
        "",
        "| Compute tier | Effective USD/s |",
        "|---|---:|",
        *(f"| {tier} | {rates[tier]:.8f} |" for tier in DEFAULT_RATES),
        "",
        "## Results",
        "",
        "| Tier | Voice | Audio/read (s) | Synthesis/read (s) | Cold start (s) | RTF | Warm USD/audio h | "
        "Cold 10 min | Cold 30 min | Cold 60 min | Status |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for tier, fixture in benchmark_plan(tuple(DEFAULT_RATES)):
        prefix = f"| {tier} | `{fixture.voice}` |"
        measurement = results.get((tier, fixture.voice))
        if measurement is None:
            lines.append(f"{prefix} — | — | — | — | — | — | — | — | {PENDING} |")
            continue
        try:
            cost = cost_per_audio_hour(measurement, fixture.reference_seconds, rates[tier])
        except ValueError as error:
            raise ValueError(f"{tier} / {fixture.voice}: {error}") from error
        count = len(measurement.reads)
        audio = sum(read.audio_seconds for read in measurement.reads) / count
        wall = sum(read.synthesis_wall_seconds for read in measurement.reads) / count
        start = measurement.initialization_seconds + measurement.startup_proxy_seconds
        cold = " | ".join(f"${value:.4f}" for value in cost.cold)
        lines.append(f"{prefix} {audio:.2f} | {wall:.2f} | {start:.2f} | {cost.rtf:.2f} | "
                     f"${cost.warm:.4f} | {cold} | Measured |")
    lines += [
        "",
        "Cold columns also use USD per audio hour.",
        "",
        "## Run",
        "",
        "Run these commands from `worker/`.",
        "",
        "```sh",
        "uv run python bakeoff/modal_cost.py --dry-run",
        "uv run python bakeoff/modal_cost.py --from-json out/modal-cost.json",
        "```",
        "",
        "With operator approval, run the GPU benchmark and the Piper CPU comparison in an ephemeral Modal App.",
        "",
        "```sh",
        "uv run --group modal python bakeoff/modal_cost.py --run-modal --gpus T4,L4,A10G,CPU",
        "```",
        "",
        "Use `--gpus T4,L4,A10G` for the GPU tiers alone. The run saves raw data to `out/modal-cost.json` "
        "and updates this report. Keep the raw data to regenerate the report offline. Use "
        "`--rate L4=0.00025` to replace the effective rate for a tier. Repeat `--rate` for other tiers.",
        "",
    ]
    return "\n".join(lines)


def decode_capture(value: object) -> tuple[list[Measurement], dict[str, float]]:
    if not isinstance(value, dict) or value.get("corpus") != CORPUS_VERSION:
        raise ValueError(f"capture must use corpus {CORPUS_VERSION}")
    raw_rates, rows = value.get("rates"), value.get("measurements")
    if not isinstance(raw_rates, dict) or raw_rates.keys() != DEFAULT_RATES.keys():
        raise ValueError("capture must include the effective rates for T4, L4, A10G, and CPU")
    rates = {tier: positive_number(raw_rates[tier], f"{tier} rate") for tier in DEFAULT_RATES}
    if not isinstance(rows, list) or not rows:
        raise ValueError("capture must include measurements")

    allowed = {(tier, fixture.voice) for tier, fixture in benchmark_plan(tuple(DEFAULT_RATES))}
    seen = set()
    measurements = []
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("each measurement must be an object")
        tier, voice = row.get("tier"), row.get("voice")
        if not isinstance(tier, str) or not isinstance(voice, str) or (tier, voice) not in allowed:
            raise ValueError(f"unexpected tier and Voice: {tier!r}, {voice!r}")
        if (tier, voice) in seen:
            raise ValueError(f"duplicate measurement for {tier} / {voice}")
        seen.add((tier, voice))
        initialization = positive_number(row.get("initialization_seconds"), "initialization_seconds")
        startup = positive_number(row.get("startup_proxy_seconds"), "startup_proxy_seconds", allow_zero=True)
        raw_reads = row.get("reads")
        if not isinstance(raw_reads, list) or not raw_reads:
            raise ValueError(f"{tier} / {voice}: at least one warm read is required")
        reads = []
        for read in raw_reads:
            if not isinstance(read, dict):
                raise ValueError("each warm read must be an object")
            reads.append(WarmRead(positive_number(read.get("audio_seconds"), "audio_seconds"),
                                  positive_number(read.get("synthesis_wall_seconds"), "synthesis_wall_seconds")))
        measurements.append(Measurement(tier, voice, initialization, startup, tuple(reads)))
    return measurements, rates


def measure(language: str, voice_id: str, text: str, title: str, device: str, warm_up: str,
            reads: int) -> tuple[float, float, list[tuple[float, float]]]:
    """One container. Return initialization time, total function wall time, and warm reads."""
    began = time.perf_counter()

    from fama_worker.cache import ChunkCache
    from fama_worker.engines import get_engine
    from fama_worker.model import Audio, Chapter, Document, VoiceRef
    from fama_worker.pipeline import plan, render_chapter

    class NoCache(ChunkCache):
        def get(self, key: str) -> None:
            return None

        def put(self, key: str, audio: Audio) -> None:
            pass

    voice = VoiceRef.parse(voice_id)
    engine = get_engine(voice.engine, device=device)
    warm_audio = engine.synthesize(warm_up, voice.voice_id, 1.0)
    if warm_audio.duration_s <= 0:
        raise RuntimeError(f"no warm-up audio for {voice}")
    initialization = time.perf_counter() - began

    document = Document(title, None, language, (Chapter(title, text),))
    chapter_plan = plan(document, voice, 1.0, engine)
    cache = NoCache()
    results = []
    for _ in range(reads):
        started = time.perf_counter()
        audio, _ = render_chapter(chapter_plan.chapters[0], chapter_plan, engine, cache)
        wall = time.perf_counter() - started
        results.append((audio.duration_s, wall))
        del audio
    return initialization, time.perf_counter() - began, results


def run_modal(tiers: Sequence[str]) -> Iterator[Measurement]:
    import modal

    # A direct script invocation puts bakeoff/ on the import path. The Worker image
    # lives in worker/. Load it only here so all other modes work without Modal.
    sys.path.insert(0, str(HERE.parent))
    try:
        from modal_app import modal_gpu, worker_image
    finally:
        sys.path.pop(0)

    app = modal.App("fama-modal-cost")
    functions = {
        tier: app.function(
            name=f"measure_{tier.lower()}",
            image=worker_image,
            env={"HF_HUB_OFFLINE": "1"},
            gpu=modal_gpu(None if tier == "CPU" else tier),
            cpu=CPU_CORES,
            memory=MEMORY_MIB,
            serialized=True,
            include_source=False,
            single_use_containers=True,
            timeout=600,
        )(measure)
        for tier in tiers
    }
    with modal.enable_output(), app.run():
        for tier, fixture in benchmark_plan(tiers):
            print(f"Measuring {tier} / {fixture.voice}", flush=True)
            device = "cuda" if fixture.language == "en" else "cpu"
            started = time.perf_counter()
            initialization, runtime, reads = functions[tier].remote(
                fixture.language, fixture.voice, fixture.text, TITLES[fixture.language],
                device, WARM_UP[fixture.language], WARM_READS,
            )
            startup_proxy = max(0.0, time.perf_counter() - started - runtime)
            yield Measurement(tier, fixture.voice, initialization, startup_proxy,
                              tuple(WarmRead(*read) for read in reads))


def parse_tiers(value: str) -> tuple[str, ...]:
    tiers = tuple(part.strip().upper() for part in value.split(","))
    if any(tier not in DEFAULT_RATES for tier in tiers) or len(tiers) != len(set(tiers)):
        raise argparse.ArgumentTypeError("list distinct tiers from T4,L4,A10G,CPU")
    return tiers


def parse_rate(value: str) -> tuple[str, float]:
    tier, separator, raw_rate = value.upper().partition("=")
    if not separator or tier not in DEFAULT_RATES:
        raise argparse.ArgumentTypeError("use TIER=USD/s with T4, L4, A10G, or CPU")
    try:
        return tier, positive_number(float(raw_rate), "rate")
    except ValueError as error:
        raise argparse.ArgumentTypeError(f"invalid rate: {raw_rate!r}") from error


def main(argv: Sequence[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--dry-run", action="store_true", help="print the plan and exit offline")
    mode.add_argument("--from-json", type=Path, help="regenerate the report offline from a capture")
    mode.add_argument("--run-modal", action="store_true", help="start an ephemeral App (billable)")
    parser.add_argument("--gpus", type=parse_tiers, default=tuple(DEFAULT_RATES), help="comma-separated tiers")
    parser.add_argument("--rate", type=parse_rate, action="append", default=[], metavar="TIER=USD/s",
                        help="override a tier's effective rate; repeat for multiple tiers")
    parser.add_argument("--report", type=Path, default=REPORT_PATH, help="Markdown output path")
    parser.add_argument("--raw-out", type=Path, default=RAW_PATH, help="capture path for --run-modal")
    args = parser.parse_args(argv)
    overrides = dict(args.rate)

    if args.dry_run:
        plan_rows = list(benchmark_plan(args.gpus))
        rates = DEFAULT_RATES | overrides
        print(f"Offline plan for {CORPUS_VERSION}: {len(plan_rows)} fresh containers, {WARM_READS} warm reads each.")
        for tier, fixture in plan_rows:
            device = "CUDA" if fixture.language == "en" else "CPU"
            print(f"  {tier} / {fixture.voice} on {device} at ${rates[tier]:.8f}/s")
        print()
        print(fixture_table())
        return

    try:
        if args.from_json is not None:
            measurements, rates = decode_capture(json.loads(args.from_json.read_text(encoding="utf-8")))
            rates.update(overrides)
        else:
            rates = DEFAULT_RATES | overrides
            measurements = []
            captured_at = datetime.now(UTC).isoformat()
            args.raw_out.parent.mkdir(parents=True, exist_ok=True)
            for measurement in run_modal(args.gpus):
                measurements.append(measurement)
                capture = {"corpus": CORPUS_VERSION, "captured_at": captured_at, "rates": rates,
                           "measurements": [asdict(row) for row in measurements]}
                args.raw_out.write_text(json.dumps(capture, indent=2) + "\n", encoding="utf-8")
        report = render_report(measurements, rates)
        args.report.write_text(report, encoding="utf-8")
    except (ValueError, OSError) as error:
        parser.exit(1, f"{parser.prog}: {error}\n")


if __name__ == "__main__":
    main()
