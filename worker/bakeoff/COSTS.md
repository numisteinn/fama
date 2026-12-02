# Modal synthesis cost

## Method

Corpus `harbour-v1` uses fixed English and Icelandic article prose. The same passage repeats to give each Voice about 10 minutes of audio at speed 1.0. Each reference is the `ffprobe` duration of an AAC Chapter that the local Worker made on Apple Silicon (Kokoro on MPS, Piper on CPU). Every timed read must be within 5% of its Voice reference.

Each tier and Voice gets a fresh container with baked model weights. The first short synthesis loads the model. Then the Worker renders the Chapter 3 times with its normal Segment plan and no chunk cache. Timed synthesis includes Chapter audio assembly. RTF is total audio seconds divided by total synthesis wall seconds across the reads. Higher is faster.

Warm USD per audio hour is the effective rate times 3,600 divided by RTF. Each cold estimate adds one start per 10, 30, or 60 minutes of audio. Start seconds include imports, model load and the first short synthesis, plus the first call's round trip less its in-container time. This last part is a proxy that includes queue and network time. These estimates omit image builds, idle time, Episode extraction, encoding, and API I/O. Use Modal usage for billed totals.

Kokoro uses CUDA on GPU tiers. Piper uses ONNX Runtime on CPU in all rows. Piper on a GPU tier still pays for reserving the GPU. The CPU tier measures both Piper Voices.

## Corpus

| Language | Voice | Body words | Body paragraphs | Reference audio (s) |
|---|---|---:|---:|---:|
| en | `kokoro:af_heart` | 1743 | 33 | 599.28 |
| is | `piper:is_IS-salka-medium` | 1341 | 31 | 614.30 |
| is | `piper:is_IS-steinn-medium` | 1341 | 31 | 573.64 |

## Rates

[Modal list prices](https://modal.com/pricing) checked 2026-12-02. Effective rates use 2 physical CPU cores and 4 GiB RAM per container. Modal can charge for usage above these requests.

| Resource | List USD/s per unit | Unit |
|---|---:|---|
| T4 | 0.00015000 | GPU |
| L4 | 0.00020600 | GPU |
| A10G | 0.00027500 | GPU |
| CPU | 0.00001310 | physical core |
| Memory | 0.00000222 | GiB |

| Compute tier | Effective USD/s |
|---|---:|
| T4 | 0.00018508 |
| L4 | 0.00024108 |
| A10G | 0.00031008 |
| CPU | 0.00003508 |

## Results

| Tier | Voice | Audio/read (s) | Synthesis/read (s) | Cold start (s) | RTF | Warm USD/audio h | Cold 10 min | Cold 30 min | Cold 60 min | Status |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| T4 | `kokoro:af_heart` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| T4 | `piper:is_IS-salka-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| T4 | `piper:is_IS-steinn-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| L4 | `kokoro:af_heart` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| L4 | `piper:is_IS-salka-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| L4 | `piper:is_IS-steinn-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| A10G | `kokoro:af_heart` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| A10G | `piper:is_IS-salka-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| A10G | `piper:is_IS-steinn-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| CPU | `piper:is_IS-salka-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |
| CPU | `piper:is_IS-steinn-medium` | — | — | — | — | — | — | — | — | PENDING: requires operator-approved Modal run |

Cold columns also use USD per audio hour.

## Run

Run these commands from `worker/`.

```sh
uv run python bakeoff/modal_cost.py --dry-run
uv run python bakeoff/modal_cost.py --from-json out/modal-cost.json
```

With operator approval, run the GPU benchmark and the Piper CPU comparison in an ephemeral Modal App.

```sh
uv run --group modal python bakeoff/modal_cost.py --run-modal --gpus T4,L4,A10G,CPU
```

Use `--gpus T4,L4,A10G` for the GPU tiers alone. The run saves raw data to `out/modal-cost.json` and updates this report. Keep the raw data to regenerate the report offline. Use `--rate L4=0.00025` to replace the effective rate for a tier. Repeat `--rate` for other tiers.
