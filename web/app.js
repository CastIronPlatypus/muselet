/* The call controller.
 *
 * Owns the microphone, the turn-taking state machine, playback of the answers
 * and the numbers. Every latency shown on screen is measured here or on the
 * server for that specific turn; nothing is a placeholder.
 */
(function () {
  "use strict";

  const { Rig, drawOrb, VISEMES } = window.MuseletRig;
  const token = new URLSearchParams(location.search).get("t") || "";
  const $ = (id) => document.getElementById(id);

  const state = {
    session: null,
    voices: [],
    personas: [],
    persona: null,
    stream: null,
    audioCtx: null,
    analyser: null,
    pcms: [],
    running: false,
    mode: "beside",
    muted: false,
    captions: true,
    phase: "idle",        // idle | listening | thinking | speaking
    turnStart: 0,
    firstAudio: null,
    firstFrame: null,
    speaking: false,
    vad: { floor: 0.006, speaking: false, silence: 0, speechMs: 0, force: false },
    fps: { last: performance.now(), sample: performance.now(), frames: 0, value: 0, mouth: 0 },
    timeline: null,
    firedGestures: new Set(),
    audioEl: null,
    audioStarted: 0
  };

  // ---------------------------------------------------------------- helpers
  async function api(path, options = {}) {
    const opts = { ...options, headers: { "X-Muselet-Token": token, ...(options.headers || {}) } };
    if (opts.body && typeof opts.body !== "string" && !(opts.body instanceof Blob)) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(opts.body);
    }
    const response = await fetch(path, opts);
    const text = await response.text();
    let payload = {};
    try { payload = text ? JSON.parse(text) : {}; } catch (_) { payload = { raw: text }; }
    if (!response.ok) throw new Error(payload.error || `request failed (${response.status})`);
    return payload;
  }

  function toast(message, isError) {
    const el = $("toast");
    el.textContent = message;
    el.classList.toggle("is-error", !!isError);
    el.classList.add("is-on");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => el.classList.remove("is-on"), isError ? 8000 : 3800);
  }

  function setPhase(phase) {
    state.phase = phase;
    document.body.dataset.state = phase;
    $("state-pill").textContent = phase === "thinking" ? "thinking" : phase;
    $("state-pill").dataset.state = phase;
    const cues = {
      idle: "press start to join",
      listening: "listening — just talk",
      thinking: "thinking…",
      speaking: state.persona ? state.persona.name.toLowerCase() + " is speaking" : "speaking"
    };
    const cue = $("cue");
    cue.hidden = phase === "idle";
    cue.textContent = cues[phase] || "";
  }

  // --------------------------------------------------------------- startup
  async function boot() {
    if (!token) {
      showGateError("This page needs the tokenised link the Hermes tool returned.");
      return;
    }
    try {
      const [health, session, voices] = await Promise.all([
        api("/api/health"), api("/api/session"), api("/api/voices")
      ]);
      state.voices = voices.voices;
      state.personas = session.personas;
      renderVoices(voices.selected, voices.rate);
      renderPersonas();
      applySelection(session.session);
      renderChecks(health);
      $("gate-start").disabled = false;
      $("gate-start").textContent = "Join the call";
      $("gate-textonly").disabled = false;
      $("session-tag").textContent = "#" + health.session;
      $("gate-start").addEventListener("click", () => startCall(false));
      $("gate-textonly").addEventListener("click", () => startCall(true));
    } catch (error) {
      showGateError(error.message);
    }
  }

  function showGateError(message) {
    $("gate-fine").textContent = message;
    $("gate-fine").classList.add("bad");
    $("gate-start").disabled = true;
    $("gate-start").textContent = "Can't join yet";
  }

  function renderChecks(health) {
    const list = $("gate-checks");
    list.innerHTML = "";
    const labels = {
      model: "host model", stt: "offline recogniser", say: "system voice",
      ffmpeg: "audio transcoder", python: "runtime"
    };
    let blocked = [];
    for (const [key, check] of Object.entries(health.checks)) {
      const li = document.createElement("li");
      li.className = check.ok ? "ok" : "fail";
      li.innerHTML = `<span class="mark">${check.ok ? "✓" : "!"}</span>
        <span><b>${labels[key] || key}</b> — ${escapeHtml(check.detail)}</span>`;
      list.appendChild(li);
      if (!check.ok) blocked.push(`${labels[key] || key}: ${check.detail}`);
    }
    if (blocked.length) {
      $("gate-fine").textContent = "Fix these first — the call refuses to pretend: " + blocked.join("; ");
      $("gate-fine").classList.add("bad");
    }
  }

  function renderVoices(selected, rate) {
    const select = $("voice-select");
    select.innerHTML = "";
    const groups = {};
    for (const voice of state.voices) {
      const lang = voice.language.split("-")[0].toUpperCase();
      (groups[lang] = groups[lang] || []).push(voice);
    }
    for (const lang of Object.keys(groups)) {
      const group = document.createElement("optgroup");
      group.label = lang;
      for (const voice of groups[lang]) {
        const option = document.createElement("option");
        option.value = voice.name;
        option.textContent = voice.name;
        option.selected = voice.name === selected;
        group.appendChild(option);
      }
      select.appendChild(group);
    }
    $("rate").value = rate;
    $("rate-out").textContent = rate;
  }

  function renderPersonas() {
    const holder = $("persona-chips");
    holder.innerHTML = "";
    for (const persona of state.personas) {
      const chip = document.createElement("button");
      chip.className = "chip";
      chip.dataset.persona = persona.id;
      chip.textContent = persona.name;
      chip.title = persona.tagline || "";
      chip.addEventListener("click", () => choosePersona(persona.id));
      holder.appendChild(chip);
    }
  }

  function applySelection(selection) {
    state.persona = selection.persona;
    state.rig.setPalette(selection.persona.palette);
    state.rig.setExpression("listening");
    document.documentElement.style.setProperty("--accent", selection.persona.accent || "#F5A524");
    $("persona-name").textContent = selection.persona.name;
    $("persona-tagline").textContent = selection.persona.tagline || "";
    $("voice-select").value = selection.voice;
    for (const chip of document.querySelectorAll(".chip[data-persona]")) {
      chip.classList.toggle("is-active", chip.dataset.persona === selection.persona.id);
    }
  }

  async function choosePersona(id) {
    try {
      const { session } = await api("/api/select", { method: "POST", body: { persona: id } });
      applySelection(session);
      $("voice-select").value = session.voice;
      $("rate").value = session.rate;
      $("rate-out").textContent = session.rate;
      toast(`${session.persona.name} is on the line.`);
    } catch (error) { toast(error.message, true); }
  }

  // ----------------------------------------------------------------- media
  // A permission prompt that never resolves would freeze the gate, so every
  // media attempt is bounded and the outcome is always announced.
  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error("timed out waiting for permission")), ms))
    ]);
  }

  async function startCall(textOnly) {
    const button = $("gate-start");
    button.disabled = true;
    $("gate-textonly").disabled = true;
    button.textContent = textOnly ? "Joining…" : "Opening camera and mic…";
    try {
      // Camera is desirable, microphone is the call. Anything unavailable is
      // announced in the call, never silently dropped.
      let stream = null;
      let notes = [];
      const audioOnly = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
      if (!textOnly && navigator.mediaDevices) {
        try {
          stream = await withTimeout(navigator.mediaDevices.getUserMedia({
            ...audioOnly,
            video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }
          }), 8000);
        } catch (error) {
          notes.push("no camera (" + error.message + ")");
          try {
            stream = await withTimeout(navigator.mediaDevices.getUserMedia(audioOnly), 6000);
          } catch (audioError) {
            notes.push("no microphone (" + audioError.message + ") — type instead");
            stream = null;
          }
        }
      } else if (textOnly) {
        notes.push("joined without camera or mic — typed turns only");
      }
      state.stream = stream;
      if (stream && stream.getVideoTracks().length) {
        $("cam").srcObject = stream;
        $("selfview").hidden = false;
      }
      await ensureAudioCtx();
      if (stream && stream.getAudioTracks().length) await attachMic(stream);
      if (notes.length) toast("Joining anyway — " + notes.join("; ") + ".", true);
      $("gate").classList.add("is-gone");
      state.running = true;
      playCue("connect");
      setPhase("listening");
      startClock();
      requestAnimationFrame(frame);
      greet();
    } catch (error) {
      button.disabled = false;
      button.textContent = "Join the call";
      toast("Camera or microphone was refused: " + error.message, true);
    }
  }

  async function ensureAudioCtx() {
    if (state.audioCtx) {
      if (state.audioCtx.state === "suspended") await state.audioCtx.resume();
      return state.audioCtx;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new Context();
    if (state.audioCtx.state === "suspended") await state.audioCtx.resume();
    return state.audioCtx;
  }

  async function attachMic(stream) {
    const ctx = await ensureAudioCtx();
    await ctx.audioWorklet.addModule("/web/pcm-worklet.js?v=1");
    const source = ctx.createMediaStreamSource(stream);
    const tap = new AudioWorkletNode(ctx, "pcm-tap");
    tap.port.onmessage = (event) => onPcm(event.data.samples);
    const mute = ctx.createGain();
    mute.gain.value = 0; // never monitor the mic into the speakers
    source.connect(tap);
    tap.connect(mute).connect(ctx.destination);
    state.micGain = mute;
  }

  function downTo16k(samples, rate) {
    if (rate === 16000) return samples;
    const ratio = rate / 16000;
    const length = Math.floor(samples.length / ratio);
    const out = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(samples.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j += 1) sum += samples[j];
      out[i] = sum / Math.max(1, end - start);
    }
    return out;
  }

  function encodeWav(samples, rate) {
    const pcm = downTo16k(samples, rate);
    const buffer = new ArrayBuffer(44 + pcm.length * 2);
    const view = new DataView(buffer);
    const write = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
    write(0, "RIFF");
    view.setUint32(4, 36 + pcm.length * 2, true);
    write(8, "WAVEfmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, 16000, true);
    view.setUint32(28, 32000, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, pcm.length * 2, true);
    let offset = 44;
    for (let i = 0; i < pcm.length; i += 1) {
      const s = Math.max(-1, Math.min(1, pcm[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    return new Blob([view], { type: "audio/wav" });
  }

  // ------------------------------------------------------------------- VAD
  function onPcm(samples) {
    const ctx = state.audioCtx;
    if (!ctx) return;
    let energy = 0;
    for (let i = 0; i < samples.length; i += 1) energy += samples[i] * samples[i];
    const rms = Math.sqrt(energy / samples.length);
    const meter = Math.min(1, rms * 9);
    $("mic-meter").style.height = (8 + meter * 92) + "%";
    state.rig.listeningLevel = state.speaking ? 0 : Math.min(1, rms * 6);

    // The avatar speaking takes priority: barge-in is deliberate.
    if (state.speaking) {
      if (!state.muted && rms > Math.max(0.028, state.vad.floor * 4.5)) {
        state.vad.speechMs += (samples.length / ctx.sampleRate) * 1000;
        if (state.vad.speechMs > 260) interrupt();
      } else {
        state.vad.speechMs = Math.max(0, state.vad.speechMs - 60);
      }
      return;
    }
    if (state.phase !== "listening") return;

    const frames = samples.length / ctx.sampleRate;
    const threshold = Math.max(0.011, state.vad.floor * 2.7);
    const active = !state.muted && rms > threshold;
    if (!active) state.vad.floor = state.vad.floor * 0.97 + rms * 0.03;

    if (active) {
      if (!state.vad.speaking) {
        state.vad.speaking = true;
        state.pcms = [];
        state.turnStart = performance.now();
      }
      state.vad.silence = 0;
      state.vad.speechMs += frames * 1000;
      state.pcms.push(new Float32Array(samples));
    } else if (state.vad.speaking) {
      state.vad.silence += frames * 1000;
      state.pcms.push(new Float32Array(samples));
      if (state.vad.silence > 700) endUtterance();
    }
    if (state.vad.speaking && state.vad.speechMs > 22000) endUtterance();
  }

  function concat(pcms) {
    const length = pcms.reduce((total, chunk) => total + chunk.length, 0);
    const out = new Float32Array(length);
    let offset = 0;
    for (const chunk of pcms) { out.set(chunk, offset); offset += chunk.length; }
    return out;
  }

  async function endUtterance() {
    const spoke = state.vad.speechMs;
    state.vad.speaking = false;
    state.vad.silence = 0;
    state.vad.speechMs = 0;
    const chunks = state.pcms;
    state.pcms = [];
    if (spoke < 320 || !chunks.length) return;
    const wav = encodeWav(concat(chunks), state.audioCtx.sampleRate);
    await runTurn({ audio: wav, turnStart: state.turnStart });
  }

  // ------------------------------------------------------------------ turn
  async function runTurn({ text, audio, turnStart }) {
    if (state.phase === "thinking") return;
    setPhase("thinking");
    state.rig.setExpression("thinking");
    if (!state.rig.busy) state.rig.playGesture("chin_think");
    try {
      let heard = text;
      if (audio) {
        const result = await api("/api/audio", { method: "POST", body: audio, headers: { "Content-Type": "audio/wav" } });
        if (result.empty) {
          toast(result.reason || "I couldn't hear words in that.", true);
          returnToListening();
          return;
        }
        heard = result.transcript;
        addTranscript("them", heard, `${Math.round(result.timings.stt_ms)} ms to read it`);
        state.lastStt = result.timings.stt_ms;
      } else {
        addTranscript("them", heard, "typed");
        state.lastStt = null;
      }
      state.turnStart = turnStart || performance.now();
      const payload = await api("/api/turn", { method: "POST", body: { text: heard } });
      await speak(payload);
    } catch (error) {
      addTranscript("err", error.message, "turn failed");
      toast(error.message, true);
      returnToListening();
    }
  }

  async function greet() {
    try {
      setPhase("thinking");
      const payload = await api("/api/greeting", { method: "POST", body: {} });
      await speak(payload);
    } catch (error) {
      toast(error.message, true);
      returnToListening();
    }
  }

  // -------------------------------------------------------------- playback
  async function speak(payload) {
    await ensureAudioCtx();
    return new Promise((resolve) => {
      const perf = payload.performance;
      state.timeline = perf;
      state.firedGestures = new Set();
      state.firstAudio = null;
      state.firstFrame = null;
      state.speaking = true;
      setPhase("speaking");
      state.rig.setExpression(perf.expression || "warm");
      rigAudioReset();

      const audio = new Audio(payload.audio_url + "?t=" + token);
      state.audioEl = audio;
      audio.crossOrigin = "anonymous";
      const source = state.audioCtx.createMediaElementSource(audio);
      const analyser = state.audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.55;
      source.connect(analyser);
      analyser.connect(state.audioCtx.destination);
      state.analyser = analyser;
      state.audioBuffer = new Float32Array(analyser.fftSize);

      audio.addEventListener("playing", () => {
        state.audioStarted = performance.now();
        if (state.firstAudio === null) {
          state.firstAudio = Math.round(state.audioStarted - state.turnStart);
        }
      }, { once: true });

      audio.addEventListener("ended", () => finishSpeaking(payload, resolve), { once: true });
      audio.addEventListener("error", () => {
        toast("The reply audio could not be played.", true);
        finishSpeaking(payload, resolve);
      }, { once: true });

      addTranscript("avatar", payload.speech, describeTimings(payload));
      showCaptions(perf);
      updateAttribution(payload);
      audio.play().catch((error) => {
        toast("Playback was blocked: " + error.message, true);
        finishSpeaking(payload, resolve);
      });
    });
  }

  function finishSpeaking(payload, resolve) {
    state.speaking = false;
    state.analyser = null;
    state.audioEl = null;
    state.timeline = null;
    state.rig.audio = 0;
    state.rig.setMouth("rest");
    state.rig.setExpression("listening");
    const firstFrame = state.firstFrame;
    api("/api/timing", {
      method: "POST",
      body: {
        first_audio_ms: state.firstAudio, first_frame_ms: firstFrame,
        fps: state.fps.value, mouth_ms: payload.timings.plan_ms
      }
    }).then(renderStats).catch(() => {});
    updateStats(payload.timings, state.firstAudio, firstFrame);
    returnToListening();
    if (resolve) resolve();
  }

  function returnToListening() {
    if (!state.running) return;
    state.rig.setExpression("listening");
    state.rig.setMouth("rest");
    setPhase("listening");
    hideCaptionsSoon();
  }

  async function interrupt() {
    if (!state.speaking) return;
    if (state.audioEl) {
      state.audioEl.pause();
      state.audioEl.currentTime = 0;
    }
    state.vad.speechMs = 0;
    toast("Interrupted — go ahead.");
    try { await api("/api/interrupt", { method: "POST", body: {} }); } catch (_) {}
    state.speaking = false;
    state.analyser = null;
    state.audioEl = null;
    state.rig.audio = 0;
    state.rig.setExpression("curious");
    state.rig.setMouth("rest");
    playCue("interrupt");
    setPhase("listening");
    state.turnStart = performance.now();
    state.pcms = [];
    state.vad.speaking = true; // the user is already mid-sentence
    state.vad.speechMs = 300;
    state.vad.silence = 0;
  }

  function rigAudioReset() {
    state.rig.audio = 0;
    state.fps.mouth = 0;
  }

  // ---------------------------------------------------------- render loop
  function frame(now) {
    if (!state.running) return;
    const dt = Math.min(0.05, (now - state.fps.last) / 1000);
    state.fps.last = now;
    state.fps.frames += 1;
    const sampleFor = (now - state.fps.sample) / 1000;
    if (sampleFor >= 0.5) {
      state.fps.value = Math.round(state.fps.frames / sampleFor);
      state.fps.frames = 0;
      state.fps.sample = now;
      $("s-fps").textContent = state.fps.value + " fps";
    }

    // Live loudness of the avatar's own voice drives the mouth and body.
    if (state.analyser && state.speaking) {
      state.analyser.getFloatTimeDomainData(state.audioBuffer);
      let energy = 0;
      for (let i = 0; i < state.audioBuffer.length; i += 1) energy += state.audioBuffer[i] ** 2;
      const rms = Math.sqrt(energy / state.audioBuffer.length);
      state.rig.audio = Math.min(1, rms * 7.5);
      if (state.firstFrame === null && state.rig.audio > 0.001) {
        state.firstFrame = Math.round(performance.now() - state.turnStart);
      }
      scheduleTimeline();
      updateCaptionProgress();
    }

    state.rig.update(dt);
    state.rig.draw();
    if (state.mode === "voice") {
      drawOrb(state.orbCtx, state.rig.audio || state.rig.listeningLevel * 0.5, state.rig.time, state.accent || "#F5A524");
    }
    requestAnimationFrame(frame);
  }

  function scheduleTimeline() {
    const timeline = state.timeline;
    const audio = state.audioEl;
    if (!timeline || !audio) return;
    const t = audio.currentTime;
    const segments = timeline.segments || [];
    let current = segments[0];
    for (const segment of segments) {
      if (t >= segment.t0) current = segment; else break;
    }
    if (current) state.rig.setMouth(current.v);
    for (const gesture of timeline.gestures || []) {
      const key = gesture.name + "@" + gesture.t;
      if (t >= gesture.t && !state.firedGestures.has(key)) {
        state.firedGestures.add(key);
        state.rig.playGesture(gesture.name);
      }
    }
  }

  // ------------------------------------------------------------- captions
  function showCaptions(perf) {
    const holder = $("captions");
    const words = perf.words || [];
    holder.innerHTML = "";
    if (!words.length) {
      holder.textContent = "";
      return;
    }
    const bold = new Set((perf.accents || []).map((a) => a.t.toFixed(2)));
    for (const word of words) {
      const span = document.createElement("span");
      span.className = "word";
      span.textContent = word.w + " ";
      span.dataset.t0 = word.t0;
      span.dataset.t1 = word.t1;
      if (bold.has(word.t0.toFixed(2))) span.style.fontWeight = "600";
      holder.appendChild(span);
    }
  }

  function updateCaptionProgress() {
    const audio = state.audioEl;
    if (!audio) return;
    const t = audio.currentTime;
    for (const span of document.querySelectorAll("#captions .word")) {
      span.classList.toggle("is-said", t >= Number(span.dataset.t0));
    }
  }

  function hideCaptionsSoon() {
    setTimeout(() => { if (!state.speaking) $("captions").innerHTML = ""; }, 1800);
  }

  // ----------------------------------------------------------------- stats
  function describeTimings(payload) {
    const t = payload.timings || {};
    const bits = [];
    if (t.stt_ms != null) bits.push(`heard ${Math.round(t.stt_ms)}`);
    if (t.model_ms != null) bits.push(`thought ${Math.round(t.model_ms)}`);
    if (t.synth_ms != null) bits.push(`voice ${Math.round(t.synth_ms)}`);
    const attribution = payload.attribution;
    if (attribution && attribution.model) bits.push(shortModel(attribution.model));
    return bits.join(" · ");
  }

  function shortModel(model) {
    const parts = String(model).split("/");
    return parts[parts.length - 1];
  }

  function updateStats(timings, firstAudio, firstFrame) {
    if (timings.stt_ms != null) $("s-stt").textContent = Math.round(timings.stt_ms) + " ms";
    else if (state.lastStt != null) $("s-stt").textContent = Math.round(state.lastStt) + " ms";
    if (timings.model_ms != null) $("s-model").textContent = Math.round(timings.model_ms) + " ms";
    if (timings.synth_ms != null) $("s-synth").textContent = Math.round(timings.synth_ms) + " ms";
    if (firstAudio != null) $("s-audio").textContent = firstAudio + " ms";
    if (firstFrame != null) $("s-frame").textContent = firstFrame + " ms";
    $("stats-source").textContent = "Measured on this call. “First sound” runs from the end of your turn.";
    renderStats().catch(() => {});
  }

  async function renderStats() {
    const metrics = await api("/api/metrics");
    const mean = metrics.mean || {};
    if (metrics.turns > 0) {
      $("stats-source").textContent =
        `${metrics.turns} turns · mean heard ${fmt(mean.stt_ms)} · thought ${fmt(mean.model_ms)} · first sound ${fmt(mean.first_audio_ms)}`;
    }
  }

  function fmt(value) {
    return value == null ? "—" : Math.round(value) + " ms";
  }

  function updateAttribution(payload) {
    if (!payload.attribution) return;
    $("attribution").textContent = `model: ${payload.attribution.model} · ${payload.attribution.provider}`;
  }

  // ------------------------------------------------------------ transcript
  function addTranscript(role, text, meta) {
    if (role === "them-echo-skip" || !text) return;
    const list = $("transcript");
    const item = document.createElement("li");
    const who = role === "avatar" ? (state.persona ? state.persona.name : "avatar") :
                role === "err" ? "problem" : "you";
    item.className = role === "avatar" ? "avatar" : role === "err" ? "err" : "them";
    item.innerHTML = `<span class="who">${escapeHtml(who)}</span>
      <span class="what">${escapeHtml(text)}</span>
      ${meta ? `<span class="meta">${escapeHtml(meta)}</span>` : ""}`;
    list.appendChild(item);
    list.scrollTop = list.scrollHeight;
    while (list.children.length > 40) list.removeChild(list.firstChild);
  }

  // ------------------------------------------------------------------- cues
  const cueCache = {};
  function playCue(name) {
    try {
      if (!state.audioCtx) return;
      const audio = cueCache[name] || (cueCache[name] = new Audio(`/assets/sfx/${name}.wav?t=${token}`));
      audio.currentTime = 0;
      audio.volume = 0.5;
      audio.play().catch(() => {});
    } catch (_) { /* a missing cue must never break the call */ }
  }

  // ------------------------------------------------------------------- UI
  function startClock() {
    const started = Date.now();
    setInterval(() => {
      const seconds = Math.floor((Date.now() - started) / 1000);
      $("call-timer").textContent =
        String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
    }, 1000);
  }

  function setMode(mode) {
    state.mode = mode;
    document.body.dataset.mode = mode;
    for (const button of document.querySelectorAll(".mode")) {
      button.classList.toggle("is-active", button.dataset.mode === mode);
    }
    if (mode === "voice") {
      state.orbCtx = state.orbCtx || $("orb").getContext("2d");
      const orb = $("orb");
      orb.width = 520; orb.height = 520;
    }
    state.rig.resize();
  }

  function toggleMute() {
    state.muted = !state.muted;
    for (const track of state.stream ? state.stream.getAudioTracks() : []) track.enabled = !state.muted;
    $("btn-mute").setAttribute("aria-pressed", String(state.muted));
    toast(state.muted ? "Muted." : "Unmuted.");
  }

  function toggleCaptions() {
    state.captions = !state.captions;
    $("btn-cc").setAttribute("aria-pressed", String(state.captions));
    $("captions").style.display = state.captions ? "" : "none";
  }

  async function endCall() {
    playCue("hangup");
    if (state.stream) for (const track of state.stream.getTracks()) track.stop();
    if (state.audioEl) state.audioEl.pause();
    state.running = false;
    state.speaking = false;
    setPhase("idle");
    try {
      const result = await api("/api/end", { method: "POST", body: {} });
      const mean = result.metrics.mean || {};
      toast(`Call ended after ${result.metrics.turns} turns. ` +
            `Mean: heard ${fmt(mean.stt_ms)}, thought ${fmt(mean.model_ms)}, first sound ${fmt(mean.first_audio_ms)}.`);
    } catch (error) { toast(error.message, true); }
    $("gate").classList.remove("is-gone");
    $("gate-start").disabled = false;
    $("gate-textonly").disabled = false;
    $("gate-start").textContent = "Rejoin the call";
    $("gate-fine").textContent = "The call is over. Rejoin to start a fresh one.";
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  }

  function sendTyped() {
    const box = $("typebox");
    const text = box.value.trim();
    if (!text) return;
    box.value = "";
    runTurn({ text, turnStart: performance.now() });
  }

  // ------------------------------------------------------------------ wire
  function wire() {
    state.rig = new Rig($("avatar"), { palette: "amber" });
    if (!navigator.mediaDevices) {
      $("gate-fine").textContent = "This browser has no media devices API; the call will run text-only.";
    }
    state.accent = "#F5A524";
    state.rig.resize();
    window.addEventListener("resize", () => { state.rig.resize(); setMode(state.mode); });

    for (const button of document.querySelectorAll(".mode")) {
      button.addEventListener("click", () => setMode(button.dataset.mode));
    }
    $("btn-mute").addEventListener("click", toggleMute);
    $("btn-cc").addEventListener("click", toggleCaptions);
    $("btn-end").addEventListener("click", endCall);
    $("btn-send").addEventListener("click", sendTyped);
    $("typebox").addEventListener("keydown", (event) => {
      if (event.key === "Enter") { event.preventDefault(); sendTyped(); }
    });
    $("voice-select").addEventListener("change", async (event) => {
      try {
        const { session } = await api("/api/select", { method: "POST", body: { voice: event.target.value } });
        applySelection(session);
      } catch (error) { toast(error.message, true); }
    });
    $("rate").addEventListener("input", (event) => {
      $("rate-out").textContent = event.target.value;
    });
    $("rate").addEventListener("change", async (event) => {
      try { await api("/api/select", { method: "POST", body: { rate: Number(event.target.value) } }); }
      catch (error) { toast(error.message, true); }
    });
    document.addEventListener("keydown", (event) => {
      if (event.target.matches("input, select, textarea")) return;
      if (event.code === "Space" && state.running && !state.speaking) {
        event.preventDefault();
        // Push to talk: open the gate while held.
        state.vad.force = true;
        state.vad.speaking = true;
        state.vad.speechMs = 320;
        state.vad.silence = 0;
        state.pcms = [];
        state.turnStart = performance.now();
      }
      if (event.key === "m" || event.key === "M") toggleMute();
      if (event.key === "c" || event.key === "C") toggleCaptions();
      if (event.key === "f" || event.key === "F") setMode("full");
      if (event.key === "b" || event.key === "B") setMode("beside");
      if (event.key === "v" || event.key === "V") setMode("voice");
    });
    document.addEventListener("keyup", (event) => {
      if (event.code === "Space" && state.vad.force) {
        state.vad.force = false;
        if (state.vad.speaking) endUtterance();
      }
    });
  }

  wire();
  boot();
  setPhase("idle");
})();
