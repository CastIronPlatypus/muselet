# Muselet — design, and how Meta Muse actually does it

Muselet is a Hermes plugin that puts a live avatar on a video call with you: you talk,
it hears you, the host model thinks, a local voice answers, and a vector character
performs that answer — mouth fitted to the audio, hands fitted to the words.

This document does two things. First, the brainstorm and the research: what Meta's
Muse Realtime Avatar really is, and which of its ideas are portable to a laptop.
Second, the design that came out of that: what Muselet copies, what it deliberately
does differently, and where the honest limits are.

---

## 1. What Meta shipped (research)

Meta announced Muse Realtime Avatar on 2026-09-23 and rolled live voice + avatars into
the Muse app on 2026-11-05. The technical claims, from Meta's own research post and the
reporting around it:

| Property | Value | Source |
|---|---|---|
| Output | 448×768 portrait video, 25 fps | Meta AI Research, “Bringing Your Muse to Life” |
| Latency | ~870 ms from end of user turn to first byte of synchronised voice+video | same |
| Architecture | audio-driven Diffusion Transformer, conditioned on speech tokens + reference media + rolling window of recent video latents | same |
| Sync mechanism | one stream of VQ speech tokens feeds both the audio decoder and the video model | same |
| Distillation | 40-step, 3-way-CFG teacher (120 model evaluations per chunk) → 2-step unguided student (60×) | same |
| Stability | self-forcing: the student trains on its own generated context, resisting drift | same |
| Serving | 8 frames (320 ms) generated in 20 ms per step on a GB200; 12 concurrent sessions per GB200 | same |
| Watermarking | Meta Video Seal embedded in generated video | same |

The key structural idea is the **shared speech-token stream**. Muse Realtime Voice
produces tokens that carry both *what* is said and *how* (intonation, pace, pauses).
The audio decoder turns those tokens into sound; the avatar model consumes the same
stream to produce video. Because both legs read the same representation, lip movement
and voice are synchronised *by construction* rather than by a post-hoc aligner. A
rolling window of recent latents then carries appearance and mannerism forward, which
is what keeps a long conversation from drifting.

The second idea is that **the avatar is conditioned on a reference image** — a photo, an
illustration, an animal, an object — so "who is on the call" is data, not a bespoke rig.
The third is that the performance is **directed**, not incidental: expressions and
gestures are part of the reply, matched to its tone, and it reacts while listening.

Reporting adds the experiential details worth designing for: three presence modes
(voice only, avatar beside the conversation, full screen), hundreds of selectable
voices, interruption of a reply mid-sentence, and an avatar that "reacts while you
talk, so you can tell it's following along".

Sources:

- Meta AI Research, *Bringing Your Muse to Life*, 2026-09-23 — <https://research.meta.ai/blog/bringing-your-muse-to-life>
- Meta Newsroom, *Give Your Muse a Voice*, 2026-11-05 — <https://about.fb.com/news/2026/11/introducing-muse-ai-voice-expressive-avatars/>
- TechCrunch, *Meta says US users can now video chat with their Muse AI avatar*, 2026-11-05 — <https://techcrunch.com/2026/11/05/meta-says-us-users-can-now-video-chat-with-their-muse-ai-avatar>
- PPC Land, *Meta's Muse gains voice and avatars in the US*, 2026-11-08 — <https://ppc.land/metas-muse-gains-voice-and-avatars-in-the-us-not-yet-in-canada>
- AlphaSignal, *Meta's Muse Slashes Real-Time Avatar Generation from 120 Model Calls to Two* — <https://alphasignal.ai/news/meta-s-muse-slashes-real-time-avatar-generation-from-120-model-calls-to-two>
- AI2Face, *Muse Realtime Avatar: Voice and Live Avatars in Muse* — <https://ai2face.com/news/muse-realtime-avatar>

## 2. Brainstorm: what is actually load-bearing?

Before writing code, the question was which of those mechanisms produce the *feeling*
of presence, and which are just how Meta got there at Meta scale.

1. **Sync is the whole trick.** A mouth that leads or lags the voice by 100 ms reads as
   broken, no matter how good the art is. Anything that derives mouth shape from a
   *separate* estimate of the text will drift against the audio. So the mouth must be
   driven by the audio that is playing, right now.
2. **Direction, not decoration.** "Expressive" is not "more animation". It is the right
   small movement at the right moment: a brow lift on the stressed word, a hand that
   opens when an offer is made, a tilt while listening. Randomised fidgeting reads as
   noise; a gesture tied to a clause reads as thought.
3. **Listening is half the performance.** Muse reacts while you talk. An avatar that is
   inert until its turn is a puppet. Blinks, gaze saccades, micro-nods on your own
   loudness, and a slight lean are what make the silence feel attentive.
4. **Continuity is a state problem.** Meta's rolling latent window is doing the work of
   "don't reset". The portable version is a rolling *conversation and pose* state: last
   few turns, current expression target, last gesture. Between turns, nothing snaps back
   to a canonical rest pose.
5. **The reference-image idea is a data-model idea.** A diffusion model can animate a
   photo. A rig cannot. What a rig can do is make "who is on the call" a *parameter set*
   — palette, proportions, persona, voice — so the same engine wears different characters.
6. **Latency is a product feature.** 870 ms is the number Meta publishes because turn-end
   to first sound is what makes a call feel live. You cannot claim it; you have to
   measure each stage and show it.
7. **Presence modes are not settings, they are social choices.** Voice only when you are
   walking; beside when you are working; full screen when you want to talk face to face.

What is *not* portable to a laptop, and should not be faked: a diffusion video model,
distillation from a 120-evaluation teacher, GB200 serving, and video watermarking. A
laptop cannot generate photoreal video at 25 fps inside a conversational latency budget,
and pretending otherwise would be the mockup this project is explicitly not allowed to be.

## 3. Muselet's design

Muselet keeps the *architecture of the idea* and swaps the machinery for things a Mac can
actually do in real time:

| Muse | Muselet |
|---|---|
| VQ speech tokens drive audio + video | one **performance stream** per reply drives audio playback + the rig |
| video diffusion transformer, 25 fps | Canvas 2D vector rig, 60 fps, ~40 animated parameters |
| conditioned on a reference image | conditioned on a persona card (palette, prompt, voice, rate) |
| rolling window of video latents | rolling call state: turns, expression target, last gesture |
| 870 ms turn-end → first frame | measured per stage, shown on screen, no estimates |
| hundreds of voices | macOS system voices + six persona cards |
| three presence modes | the same three, and they change layout without reloading |
| Video Seal watermark | n/a — nothing photoreal is generated |

### The performance stream

`muselet_core/performance.py` is the heart. For each reply it takes the *spoken text*
and the *measured duration of the synthesised audio* and produces:

- `segments` — viseme intervals (`t0`, `t1`, viseme, weight) covering the audio;
- `words` — word timings, which is what the captions follow;
- `accents` — positions to lean on (head accent, bold caption word);
- `gestures` — one to three cue points, snapped to vowel onsets so a hand never lands
  in the middle of a consonant;
- `expression` / `energy` — the face and the amount of motion.

Visemes come from a letter→shape mapping (labials close the mouth, rounded vowels
pucker it, `L` opens it), with durations weighted so vowels last longer than plosives,
then the whole sequence is **linearly fitted to the real audio duration**. At playback
the page additionally modulates mouth opening by the live RMS of the audio graph, so a
loud vowel opens wider than a quiet one and a consonant closure really closes. Text
gives the *shape*; audio gives the *truth*. That is the substitute for sharing tokens.

### The rig

`web/avatar.js` draws a plush character from parameters: breath, sway, head tilt and
nod, gaze, blink state, brow raise and angle, eye openness, cheek blush, mouth
(open/width/round/corner/teeth), two arms with raise/spread/hand shape, and a palette.
Twelve expressions are blends of those; ten gestures are keyframe tracks (wave, offer,
point, chin-think, shrug, open-both, emphasis, hand-to-chest, nod, lean-in) eased in and
out and cross-faded with the idle layer. The idle layer never stops: blinking on a
random 2.4–6.6 s schedule with occasional doubles, gaze saccades, breathing, and
micro-nods that follow *your* microphone level while it listens.

### Turn-taking, offline

The page captures 16 kHz mono PCM through an `AudioWorklet`, runs energy VAD with an
adaptive noise floor, a 320 ms minimum-speech gate, a 700 ms silence hangover and a
22 s cap. Barge-in is deliberate: while the avatar speaks, ~260 ms of sustained user
speech stops the audio mid-word and returns to listening. Speech-to-text runs in a warm
`mlx-whisper` worker owned by the plugin (no cloud STT), measured at ~90 ms for a 2.4 s
clip once warm.

### Where the intelligence comes from

`ctx.llm` — the host Hermes model, with the host's own credentials. Muselet asks for one
JSON object per turn: `speech`, `expression`, `gestures`, `energy`, `emphasis`. The
reply is spoken, not written: short sentences, no markdown. The persona card supplies
the character; the call supplies continuity through the rolling transcript.

### Privacy

The server binds `127.0.0.1` on an ephemeral port; every request needs the per-call
token from the tool result; a browser reporting a foreign `Origin` is refused. Camera
and microphone never leave the machine; audio is synthesised and analysed locally. The
only thing that leaves is the text of a turn, to the provider Hermes is already
configured with.

## 4. Honest limits

- **It is a rig, not a diffusion model.** No photoreal face, no video file, no
  reference-photo likeness. The trade buys 60 fps on a laptop and zero generation cost.
- **Lip sync is envelope + phoneme-shaped, not phoneme-accurate.** It reads correctly at
  conversational distance; it is not a viseme-perfect aligner.
- **Latency is dominated by the model and `say`.** Both are measured and displayed; on a
  slow provider the call will feel slow, and it will say so rather than hiding it.
- **Voice quality is the system voice.** Muselet lists whatever macOS has installed; it
  does not ship its own TTS.
- **English-only viseme mapping today**, because the phoneme heuristic is English.

## 5. What was rejected, and why

- **Cloud TTS/STT for quality.** Rejected: the brief asked for offline paths, and a
  network hop is the one thing you cannot make feel local.
- **A pre-rendered video loop per reply.** Rejected: that is a mockup with extra steps,
  and it dies on interruption.
- **Three.js / WebGL character.** Rejected for this version: the 2D canvas rig hits frame
  budget with far less code and reads cleanly at call distance; a 3D head would be a
  different project.
- **Fake latency numbers.** Rejected outright: every number on screen is measured for
  the turn that produced it.
