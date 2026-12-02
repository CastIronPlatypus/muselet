# Demo — sixty seconds, no mockups

Everything below is the real thing: a real Hermes session, the real local voice, the real recogniser, the
real 3D character.

## 0. Before you start (once)

```bash
cd /data/projects/CastIronPlatypus/muselet
./scripts/setup_stt.sh          # if the recogniser venv is missing
hermes plugins enable muselet    # the plugin is linked at ~/.hermes/plugins/muselet
```

## 1. Start the call (5 s)

In a Hermes session:

```
/muselet
```

Hermes prints a line like:

```
Call live: http://127.0.0.1:53421/?t=7Qm2...
Call is live. Open the URL, allow camera and microphone, and talk; the avatar answers
out loud with a lip-synced mouth and gestures.
```

The browser opens on the call page. Five checks are listed on the gate — system voice, audio transcoder,
offline recogniser, runtime, host model — and all five are green before **Join the call** enables. If one is
red, it says exactly what is missing; it does not pretend to be ready.

## 2. Join (5 s)

Click **Join the call** and allow camera and microphone. (If this machine's browser denies them, click
**Join without camera or mic** — the call still works, you just type your turns.)

You should see, immediately:

- the character in "Beside" framing, breathing, blinking, eyes moving before the head;
- the state pill reading `LISTENING`;
- the persona nameplate: *Muselet — Bright, quick, a bit of a magpie*.

## 3. The greeting (10 s)

The avatar greets you out loud **and its mouth moves with its own voice**. Watch the mouth specifically:

- on a wide vowel the jaw drops into a deep opening;
- on a rounded vowel it narrows into a small round shape;
- on a labial (m, b, p) it closes completely;
- on f or v it closes with the lower lip tucked.

These are nine painted shapes cross-faded by the timeline, so the mouth is articulating, not pulsing.

## 4. Talk to it (20 s)

Say something with a bit of shape to it:

> "Tell me what you actually are, in two sentences."

The state pill goes `THINKING` (a hand comes up to the chin), then `SPEAKING`. The rail fills in, for that
turn:

| heard | thought | voice | first sound | first frame | render |
| --- | --- | --- | --- | --- | --- |
| 412 ms | 1840 ms | 980 ms | 2.3 s | 2.4 s | 60 fps |

Those are measured, not decorative: `heard` is the recogniser, `thought` is the host model, `voice` is
`say`+`ffmpeg`, and the last three are measured in the browser.

Then interrupt it: start talking while it is speaking. Playback stops, the avatar shuts its mouth, the toast
says **Interrupted — go ahead**, and your new turn is taken. That is barge-in, not a queue.

## 5. The character work (10 s)

- **Personas:** click *Iris*, then *Captain Marrow*, then *Wren*. The palette, the voice hint and the way it
  talks change. The rig re-tints without reloading.
- **Pace:** drag the Pace slider and ask again; the voice speed changes and the mouth timeline re-fits to the
  new audio, because it is planned from the measured duration.
- **Presence modes:** `Voice` swaps the body for an orb that pulses with the same audio; `Full` pulls back to
  the whole character, feet and all.

## 6. End (5 s)

Click the red hangup, or `/muselet stop`. The toast reports the call's mean numbers. The server dies with the
session; the URL stops answering.

## If you want to see the rig without a call

```bash
node scripts/shoot.mjs        # writes one PNG per viseme, expression, full body and gesture
open .agents/tmp/shots
```

That is how the rig was reviewed during development: nine mouth shapes side by side, twelve expressions,
one gesture pose, all rendered headlessly.

## What to say if someone asks "is this Meta Muse?"

No. It is the same *architecture idea* — one performance stream drives both the voice and the face — with a
parametric 3D rig instead of a diffusion model, and local speech instead of a hosted realtime model.
`docs/DESIGN.md` has the research and the honest comparison.
