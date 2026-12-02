# Muselet

A live avatar video call that runs **inside a Hermes session**. You talk; the host model answers; a local
voice speaks; a 3D plush character lip-syncs to that exact voice and gestures while it talks. No second API
key, no cloud avatar service, no mockups — the page, the voice, the recogniser and the character all run on
this machine.

```
/muselet            → starts the call, prints a tokenised loopback URL
```

![the call](docs/img/call.png)

## Why it exists

Meta's Muse Realtime Avatar is the reference: a real-time, audio-driven avatar you can have a spoken
conversation with. Its published approach is one shared speech-token stream that drives *both* the audio and
the video, with a diffusion transformer conditioned on that stream, a reference image and rolling latents.
`docs/DESIGN.md` collects the research and maps it onto something a laptop can actually do:

**one performance stream per reply.** The reply is synthesized first, the real duration of that audio is
measured, and only then is a timeline built — viseme segments, stressed-word accents and gesture cues, all
fitted to the audio you are about to hear. The player and the rig read the same stream, so the mouth cannot
drift from the voice. Audio additionally drives amplitude: the text gives the shape, the voice gives the
truth.

## What you get

- **Real 3D character.** Lathe-built plush body, head with cheeks and ears, glossy eyes with lids, tube
  brows, arms on shoulder and elbow joints. three.js, vendored locally, no CDN.
- **Nine mouth shapes.** AA, E, I, O, U, MBP, FV, L and rest, each painted and mapped onto a patch of the
  head's own surface, cross-faded by the viseme timeline. Not one opening that breathes.
- **Aliveness.** Blinks (with the odd double), saccades, breath, head sway, ear twitch, gesture spacing.
- **Turn-taking.** Adaptive noise floor, 320 ms minimum utterance, barge-in by talking over it, and a typed
  turn box when there is no microphone.
- **Local everything.** macOS `say` + `ffmpeg` for voice, a warm `mlx-whisper` worker for hearing, and the
  host model through `ctx.llm` for thinking. Zero extra credentials.
- **Honest numbers.** The rail shows heard / thought / voice / first sound / first frame / render for each
  turn, measured, not estimated.

## Run it

Requirements: macOS with `say` and `ffmpeg`, Hermes, and (for spoken input) the recogniser venv.

```bash
# one-time: offline recogniser (uv + python 3.12 + mlx-whisper)
./scripts/setup_stt.sh

# the plugin is already linked at ~/.hermes/plugins/muselet
hermes plugins enable muselet

# in a Hermes session
/muselet
```

`/muselet` (or the `muselet_call` tool with `action="start"`) starts a loopback server inside the Hermes
process and returns a URL with a per-call token. The call lives and dies with that process.

`/muselet status` shows turns and timings; `/muselet stop` ends the call. `muselet_call` also takes
`persona` (muselet, sonny, iris, marrow, rae, wren), `voice` (any macOS voice name) and `open_browser`.

### Without a Hermes session

For development there is a harness that serves the real page and engine with a scripted reply:

```bash
python3 scripts/harness.py --port 8760 --token devtoken
open "http://127.0.0.1:8760/?t=devtoken"
```

The harness is clearly a development path: its replies come from a script, not from a model. The rail says
`model: scripted/harness-reply` when it is in use.

## How it fits together

```
Hermes session
├── register(ctx)                     __init__.py: muselet_call tool + /muselet
│   └── CallServer (loopback, token)  muselet_core/server.py
│       ├── CallSession               muselet_core/session.py   turns, audio, metrics
│       ├── PresenceEngine            muselet_core/presence.py  one turn = one llm call + one performance
│       │   ├── ctx.llm.complete_structured  → {speech, expression, gestures, emphasis}
│       │   ├── voice.synthesize             → say + ffmpeg → WAV
│       │   ├── audio.measure                → real duration, envelope
│       │   └── performance.plan_performance → visemes + accents + gestures fitted to that duration
│       └── static shell + token-gated /api  web/
└── browser: web/index.html + app.js + avatar.js (three.js)
```

The personality, the palette and the voice hint per persona live in `assets/personas.json`.

## Verify it

Every check below runs headlessly; none of them needs a human to click anything.

```bash
python3 scripts/plugin_test.py        # plugin wiring + whole turn over HTTP, incl. 403s
python3 scripts/smoke.py              # local speech in/out, timeline fitted to audio, preflight
node scripts/e2e.mjs                  # the real page: join, greeting, typed turn, no console errors
node scripts/shoot.mjs                # one PNG per viseme/expression/pose, for looking at the rig
hermes plugins doctor .               # manifest, import, registration
```

`scripts/e2e.mjs` and `scripts/shoot.mjs` need `puppeteer-core` under `.agents/tmp/shoot` and a local Chrome.

## Limits, stated plainly

- **The rig is parametric, not generative.** Meta renders pixels with a diffusion transformer; this animates
  geometry with a canvas-painted mouth. It is a cartoon character that articulates, not a photoreal human.
  `docs/DESIGN.md` says what was copied conceptually and what was not attempted.
- **macOS only.** Voice output is `say`; the recogniser is `mlx-whisper` on Apple Silicon.
- **One speaker assumed.** A second voice in the room is treated as the user.
- **The call is only as alive as the session that started it.** Closing Hermes ends the call, by design.
- **Camera and microphone were denied in the test browser.** The headless end-to-end run therefore proves the
  typed-turn path and the rendered avatar; the spoken path is proven separately by `smoke.py` (recogniser
  latency on a real clip) and by the VAD code path, not by a microphone in a headless browser.

## Graph state (stratified action)

The plan lives in `.stratified-action/` (69 nodes, 20 requirements). `chaperone doctor` reports two
long-standing failures and one introduced during an experiment:

- `inline-links`: 38 authored edges are not referenced inline in node prose.
- `bead-overlap`: several requirement-level `*-impl` bindings share a file with the component that owns it.
  Those seventeen duplicate nodes were created by an experiment in binding requirements directly to files;
  the edges were voided again, but retiring the nodes needs `chaperone begin change`, which this session did
  not start. `docs/COUNCIL.md` records this as unfinished, rather than claiming a clean graph.

Every other check passes: cycles, orphans, beads, frontier, requirement gate, edge reasons, edge types,
embeddings, and the firewalls.

## Licence

MIT — see `LICENSE`.
