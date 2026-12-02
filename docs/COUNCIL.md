# Council — six seats, worked in series

The `/persona-council` skill normally fans a debate out to subagents over agent-mail. This run has no
subagents, so the seats were worked **in series by the same agent**, one after another, each one reading
the current design cold and attacking it from its own mandate before the next seat spoke. The personas are
real records from the personas DB; the voice given to each one below is this run's reading of that record's
mandate, not a transcript of the persona speaking.

The rule the whole exercise obeys: **no seat may approve what it has not inspected**, and every decision
below is tied to something in the repo you can check.

| Seat | Persona | Mandate brought to Muselet |
| --- | --- | --- |
| 1 | 0100 Interactive Real-Time Engine Architect | turn structure, budgets, what runs where |
| 2 | 0006 Apple Silicon ML Inference Performance Engineer | local speech in and out on this laptop |
| 3 | 0077 Speaker Diarization Systems Scientist | what "we heard you" is allowed to mean |
| 4 | 0116 Motion / Micro-Interaction Designer | the avatar's aliveness, gesture spacing |
| 5 | 0095 Front-End Craftsperson | the page as a surface, not a demo |
| 6 | 0134 Visual-Identity Director | whether the character reads as a *character* |

---

## Seat 1 — 0100, Interactive Real-Time Engine Architect

> "A video call is a latency claim before it is a feature. Where does the turn actually happen, and what
> happens to the UI while it happens?"

Findings:

1. The first design had the page own the turn (browser asks the model, browser synthesises). That puts the
   model credential and the synthesis in the wrong process and makes the call die when the tab blurs.
2. The call must be **one stream per reply**: visemes, accents and gesture cues fitted to the *measured*
   duration of the audio, then both the player and the rig read that one stream. Two independent generators
   would drift apart within a sentence.
3. A turn has four clocks — heard, thought, voiced, first frame — and the UI must show all four, because
   "it feels slow" is not actionable.

Adopted:

- The server plans the performance **after** synthesis, from the WAV's real duration (`muselet_core/performance.py`
  fits segments to `audio.duration`; `scripts/plugin_test.py` asserts timeline == audio length within 0.5 s).
- The page measures `first sound` and `first frame` itself (`web/app.js`) and posts them to `/api/timing`.
- The rig never invents a shape the timeline did not ask for; audio only modulates amplitude.

## Seat 2 — 0006, Apple Silicon ML Inference Performance Engineer

> "You have no network at inference time and a laptop fan. What is actually warm, and what are you
> pretending is warm?"

Findings:

1. Starting `mlx-whisper` per utterance is a multi-second tax on every turn. The worker must be started
   once and kept warm (`tools/stt_worker.py`, `voice._SttWorker`).
2. `say` + `ffmpeg` is the right local voice path, but the *preflight* that proves it must not sit in the
   readiness path: warming the recogniser was making the call's socket look dead for five seconds
   (found by `scripts/plugin_test.py` failing with "the call server never became ready"). Readiness now
   probes `/api/ping`; `/api/health` does the expensive checks and caches a good result for two minutes.
3. HF cache location matters: the default pointed at an unmounted volume, so `HF_HOME` must be set for the
   worker (`scripts/setup_stt.sh`).

Adopted: warm worker, ping-based readiness, cached preflight, `HF_HOME` pinned into the venv wrapper.

## Seat 3 — 0077, Speaker Diarization Systems Scientist

> "Do not let the product claim it heard something it did not. Silence, noise and speech are three
> different inputs and only one of them may produce a turn."

Findings:

1. A fixed VAD threshold fails in a room with a fan. The client keeps a noise floor and requires both a
   margin over it and 320 ms of speech before a turn is attempted (`web/app.js`).
2. An empty transcript must be *reported*, not turned into a guess. `/api/audio` returns `empty: true` with
   a reason and the page says so.
3. Barge-in is a first-class input: talking over the avatar should stop it, not queue behind it.

Adopted: adaptive floor, minimum utterance, explicit empty-result path, interrupt on sustained speech
during playback, and a typed-turn path so a denied microphone does not end the call.

## Seat 4 — 0116, Motion / Micro-Interaction Designer

> "Aliveness is not animation. It is the small, non-repeating things: a blink that is sometimes doubled, eyes
> that arrive before the head, a breath that does not metronome."

Findings:

1. First rig was 2D shapes with a mouth that only opened and closed. It read as a puppet with a hinge, not a
   face — and the mouth was a ring with teeth, which read as an orifice.
2. **Articulation must be shape, not amplitude.** Each viseme needs its own mouth shape: AA a deep D, E a
   wide lens, I a narrow slit, O and U round and progressively smaller, MBP and FV closed with different lip
   pressure, L a mid opening. Loudness may only add amplitude on top.
3. Blinking must be the eye closing, not a cream shell sliding over it (the shell read as a second pair of
   eyes).
4. Idle motion must be uncorrelated: blink 2–5.5 s with a 16% double, saccades every 0.9–2.8 s, breath at
   1.35 Hz, head sway at 0.33 Hz, ear twitch on its own slow beat.
5. Pointing the character at the user's mouse cursor is a gimmick that makes it look like a toy following a
   laser. Cut it (the user asked for exactly this).

Adopted: nine painted mouth shapes cross-faded by viseme, blink by eye squash, independent idle oscillators,
gesture poses with ease-in/out and a busy flag, no pointer tracking.

## Seat 5 — 0095, Front-End Craftsperson

> "The page is the product. A gate that says 'connecting…' forever is a bug, not a state."

Findings:

1. The first page joined with `getUserMedia` and hung forever when permission was denied or never answered
   (a real environment: this machine's test browser denies camera and mic). Every media attempt must be
   time-bounded and the outcome announced.
2. A call with no camera is still a call. There is a visible "join without camera or mic" path and a typed
   turn box; neither is hidden behind the permission gate.
3. The stylesheet and scripts were being fetched without the call token, so the page arrived unstyled and
   dead. Static shell is now served unauthenticated (it carries no data) and **every `/api/` route still
   requires the token**; foreign `Origin` is refused.
4. Browsers ask for `/favicon.ico` no matter what; serving 403 there filled the console with errors that hid
   real ones. It now answers 204 and the page links an SVG icon.

Adopted: bounded `getUserMedia` with explicit fallbacks, text-only join, static/API auth split, favicon.

## Seat 6 — 0134, Visual-Identity Director

> "Cream plush, one warm accent, a face you would trust with a question. If it looks like CSS, it is CSS."

Findings:

1. The 2D avatar was rejected on sight, correctly: flat fills, no light, no material. The character had to be
   a real 3D body — lathe-built torso, sphere head, seams, ears with a different inner material, glossy eyes
   with a specular source, plush sheen.
2. Two primitives intersecting is not a body: the head/body junction needs occlusion, or the eye reads the
   horizontal cut as a plastic seam. Vertex-colour occlusion plus a contact shadow grounds it.
3. The mouth is the identity: it must sit **on** the surface (a patch of the head's own sphere, painted and
   cross-faded), never float in front of it as a sticker ring.
4. Serious polish means the thing survives a close-up: I inspected 560×630 close-ups of every viseme and every
   expression, headlessly, and rejected the first four passes.

Adopted: three.js rig (`web/avatar.js`, vendored `three.min.js`), patch-based mouths, vertex AO, studio
environment map, warm key plus cool rim, palette per persona.

---

## What the council changed, in one list

- One performance stream per reply, fitted to measured audio; timeline == audio length asserted in tests.
- Warm STT worker; ping-based readiness; cached preflight.
- Adaptive VAD, explicit empty-transcript path, barge-in, typed turns, text-only join.
- Nine viseme mouth shapes; blink by eye squash; independent idle oscillators; no pointer tracking.
- Static shell vs token-gated API; favicon; bounded permissions.
- Real 3D character with plush material, occlusion and a surface-mounted mouth.

## What the council did **not** settle

- Whether a diffusion-rendered avatar (Meta's approach) is worth its GPU cost for a laptop call. Out of scope
  for v1; the rig is parametric on purpose.
- Diarisation of multiple speakers in one room. Single speaker assumed; a second voice is just "the user".
- Retiring seventeen duplicate `*-impl` graph nodes created during an experiment (see README, "Graph state");
  that needs a `chaperone begin change` run, which this session did not start.
