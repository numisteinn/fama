"""Offline checks of the Modal cost benchmark and its Worker settings."""

from __future__ import annotations

import importlib.util
import json
import runpy
import subprocess
import sys
from dataclasses import asdict
from pathlib import Path

import httpx
import pytest

from fama_worker.api import Api
from fama_worker.work import run
from test_modal_app import _AnyModal

WORKER = Path(__file__).resolve().parents[1]
SCRIPT = WORKER / "bakeoff" / "modal_cost.py"
spec = importlib.util.spec_from_file_location("fama_modal_cost", SCRIPT)
assert spec is not None and spec.loader is not None
bench = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = bench
spec.loader.exec_module(bench)


def test_cost_uses_total_audio_over_total_wall_and_one_start_per_job():
    reads = (bench.WarmRead(100, 2), bench.WarmRead(102, 8))
    measurement = bench.Measurement("L4", "kokoro:af_heart", 6, 4, reads)
    cost = bench.cost_per_audio_hour(measurement, reference_seconds=100, rate=0.0002)

    assert cost.rtf == pytest.approx(202 / 10)
    assert cost.warm == pytest.approx(0.0002 * 3600 * 10 / 202)
    assert cost.cold == pytest.approx((cost.warm + 0.012, cost.warm + 0.004, cost.warm + 0.002))


@pytest.mark.parametrize("duration", [94.99, 105.01, float("nan")])
def test_each_warm_read_must_be_within_five_percent(duration):
    reads = (bench.WarmRead(100, 5), bench.WarmRead(duration, 5))
    measurement = bench.Measurement("L4", "kokoro:af_heart", 6, 4, reads)
    with pytest.raises(ValueError, match="outside 5%"):
        bench.cost_per_audio_hour(measurement, reference_seconds=100, rate=0.0002)


@pytest.mark.parametrize("duration", [95.0, 105.0])
def test_exactly_five_percent_is_allowed(duration):
    bench.validate_duration(duration, 100)


@pytest.fixture
def capture_file(tmp_path):
    fixture = bench.FIXTURES[0]
    read = bench.WarmRead(fixture.reference_seconds, fixture.reference_seconds / 20)
    measurement = bench.Measurement("L4", fixture.voice, 7, 3, (read,) * bench.WARM_READS)
    capture = {"corpus": bench.CORPUS_VERSION, "rates": bench.DEFAULT_RATES, "measurements": [asdict(measurement)]}
    path = tmp_path / "capture.json"
    path.write_text(json.dumps(capture), encoding="utf-8")
    return path


def offline_cli(*args: str) -> subprocess.CompletedProcess[str]:
    # `-S` leaves site-packages off the import path, including Modal and the Worker.
    return subprocess.run([sys.executable, "-S", str(SCRIPT), *args],
                          cwd=WORKER, check=True, capture_output=True, text=True)


def test_from_json_renders_markdown_without_modal(capture_file, tmp_path):
    report = tmp_path / "costs.md"
    offline_cli("--from-json", str(capture_file), "--report", str(report), "--rate", "L4=0.0002")
    rendered = report.read_text(encoding="utf-8")

    assert "| L4 | 0.00020000 |" in rendered
    assert "| 10.00 | 20.00 | $0.0360 | $0.0480 | $0.0400 | $0.0380 | Measured |" in rendered
    assert f"| T4 | `kokoro:af_heart` | — | — | — | — | — | — | — | — | {bench.PENDING} |" in rendered
    offline_cli("--from-json", str(capture_file), "--report", str(report), "--rate", "L4=0.0002")
    assert report.read_text(encoding="utf-8") == rendered


def test_dry_run_prints_requested_tiers_and_fixture_stats_without_modal(tmp_path):
    report = tmp_path / "costs.md"
    result = offline_cli("--dry-run", "--gpus", "T4,CPU", "--report", str(report))

    assert "5 fresh containers, 3 warm reads each" in result.stdout
    assert "T4 / kokoro:af_heart on CUDA" in result.stdout
    assert "CPU / piper:is_IS-salka-medium on CPU" in result.stdout
    assert "CPU / kokoro" not in result.stdout
    assert "L4 /" not in result.stdout
    assert "Reference audio (s)" in result.stdout
    assert not report.exists()


@pytest.mark.parametrize(("setting", "tier", "modal_gpu"), [
    (None, "L4", "L4"),
    ("t4", "T4", "T4"),
    ("L4", "L4", "L4"),
    ("A10G", "A10G", "A10"),
    ("none", None, None),
    ("CPU", None, None),
])
def test_modal_drain_gpu_comes_from_the_environment(monkeypatch, setting, tier, modal_gpu):
    functions = []

    class RecordingModal(_AnyModal):
        def function(self, **kwargs):
            functions.append(kwargs)
            return lambda fn: fn

    monkeypatch.setitem(sys.modules, "modal", RecordingModal())
    if setting is None:
        monkeypatch.delenv("FAMA_MODAL_GPU", raising=False)
    else:
        monkeypatch.setenv("FAMA_MODAL_GPU", setting)
    module = runpy.run_path(str(WORKER / "modal_app.py"))

    assert module["GPU"] == tier
    assert functions[0]["gpu"] == modal_gpu
    assert functions[0]["env"]["FAMA_MODAL_GPU"] == (tier or "CPU")


def test_invalid_modal_gpu_setting_fails_at_registration(monkeypatch):
    monkeypatch.setitem(sys.modules, "modal", _AnyModal())
    monkeypatch.setenv("FAMA_MODAL_GPU", "typo")
    with pytest.raises(ValueError, match="Invalid FAMA_MODAL_GPU"):
        runpy.run_path(str(WORKER / "modal_app.py"))


def test_drain_summary_reports_the_compute_tier(tmp_path, capsys):
    api = Api("http://api", "token", "test", transport=httpx.MockTransport(lambda request: httpx.Response(204)))
    with api.client:
        run("http://api", "token", "test", out_dir=tmp_path, api=api, drain=True, compute_tier="CPU")
    summary = capsys.readouterr().err.strip().splitlines()[-1]
    assert "drained 0 jobs, 0s audio" in summary
    assert summary.endswith("wall, compute CPU")
