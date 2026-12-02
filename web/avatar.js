/* Muselet — 3D avatar rig.
 *
 * A real WebGL character, not a drawing: a lathe-built plush body, a head with
 * cheeks and ears, glossy eyes under eyelid caps, tube brows, and a mouth with
 * an actual jaw, lip ring, teeth and tongue. Speech drives the jaw from two
 * sources at once — the viseme timeline (shape) and the live audio RMS
 * (openness) — and gestures rotate real shoulder and elbow joints.
 *
 * Public surface (must match web/app.js):
 *   new Rig(canvas, { palette })
 *   rig.setPalette(name) / setExpression(name) / setMouth(viseme)
 *   rig.playGesture(name) / resize() / update(dt) / draw()
 *   rig.audio (0..1) / rig.listeningLevel (0..1) / rig.busy / rig.time
 */
(function (global) {
  "use strict";

  if (!global.THREE) {
    throw new Error("Muselet rig requires /web/vendor/three.min.js to load first");
  }
  const THREE = global.THREE;

  // ---------------------------------------------------------------- helpers
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);
  const ease = (t) => smooth(clamp(t, 0, 1));
  const damp = (current, target, rate, dt) => lerp(current, target, 1 - Math.exp(-rate * dt));

  function hash3(x, y, z) {
    const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function valueNoise(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = smooth(xf), v = smooth(yf), w = smooth(zf);
    let total = 0;
    for (let dz = 0; dz < 2; dz += 1) {
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const weight = (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
          total += weight * hash3(xi + dx, yi + dy, zi + dz);
        }
      }
    }
    return total * 2 - 1;
  }

  // A tileable fine-grain normal map stands in for plush pile: without it the
  // body reads as plastic no matter how the lights are placed.
  function fuzzTexture(size) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const i = (y * size + x) * 4;
        const n = valueNoise(x * 0.55, y * 0.55, 3.1) * 0.5 + valueNoise(x * 1.7, y * 1.7, 8.4) * 0.5;
        const m = valueNoise(x * 0.55 + 40, y * 0.55, 5.5) * 0.5 + valueNoise(x * 1.7 + 9, y * 1.7, 1.2) * 0.5;
        image.data[i] = 128 + n * 46;
        image.data[i + 1] = 128 + m * 46;
        image.data[i + 2] = 255;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(9, 9);
    return texture;
  }

  // Studio-ish soft environment: a warm ceiling, a cool floor and one bright
  // softbox. Gives the plush a believable sheen instead of a flat diffuse wash.
  function studioEnvironment(renderer) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    const sky = ctx.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, "#fff4e2");
    sky.addColorStop(0.46, "#f0e4d6");
    sky.addColorStop(0.5, "#9c8f88");
    sky.addColorStop(1, "#231c26");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 256);
    const box = ctx.createRadialGradient(150, 66, 4, 150, 66, 120);
    box.addColorStop(0, "rgba(255,255,255,1)");
    box.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = box;
    ctx.fillRect(0, 0, 512, 256);
    const warm = ctx.createRadialGradient(392, 96, 6, 392, 96, 150);
    warm.addColorStop(0, "rgba(255,186,120,0.85)");
    warm.addColorStop(1, "rgba(255,186,120,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 512, 256);
    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;
    if ("encoding" in texture) texture.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const target = pmrem.fromEquirectangular(texture);
    texture.dispose();
    pmrem.dispose();
    return target.texture;
  }

  function haloTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
          const glow = ctx.createRadialGradient(128, 128, 4, 128, 128, 126);
    glow.addColorStop(0, "rgba(255,255,255,0.42)");
    glow.addColorStop(0.28, "rgba(255,255,255,0.14)");
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }

  // The mouth lives in a texture mapped onto a patch of the head sphere, so it
  // always follows the curve of the face. Two painted states cross-fade: a
  // closed smile stroke and a shallow dark opening.
  // One painted shape per viseme. Articulation is the whole point: "AA" and "O"
  // must not be the same opening at different sizes, so each shape has its own
  // aspect, corner behaviour and lip line, the way a mouth chart does.
  const MOUTH_SHAPES = {
    rest: { closed: true, halfW: 196, dip: 30, weight: 12 },
    MBP: { closed: true, halfW: 150, dip: 10, weight: 16, press: true },
    FV: { closed: true, halfW: 160, dip: 14, weight: 13, bite: true },
    AA: { halfW: 152, top: -96, bottom: 128, topDip: 8, wide: false },
    E: { halfW: 220, top: -62, bottom: 74, topDip: 6, wide: true },
    I: { halfW: 212, top: -46, bottom: 50, topDip: 4, wide: true },
    O: { halfW: 128, top: -96, bottom: 100, topDip: 8, round: true },
    U: { halfW: 92, top: -68, bottom: 72, topDip: 6, round: true },
    L: { halfW: 168, top: -72, bottom: 88, topDip: 10, wide: false }
  };

  function mouthTexture(kind) {
    const size = 512;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const cx = size / 2;
    const cy = size / 2;
    const shape = MOUTH_SHAPES[kind] || MOUTH_SHAPES.rest;
    ctx.clearRect(0, 0, size, size);

    if (shape.closed) {
      ctx.filter = "blur(5px)";
      ctx.strokeStyle = shape.press ? "#331016" : "#3a1219";
      ctx.lineWidth = shape.weight;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx - shape.halfW, cy - 8);
      ctx.quadraticCurveTo(cx, cy + shape.dip, cx + shape.halfW, cy - 8);
      ctx.stroke();
      if (shape.bite) {
        // lower lip tucked under the top teeth on F/V
        ctx.filter = "blur(4px)";
        ctx.fillStyle = "rgba(255, 233, 210, 0.5)";
        ctx.beginPath();
        ctx.ellipse(cx, cy + 8, shape.halfW * 0.72, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.filter = "blur(3px)";
      ctx.strokeStyle = "rgba(255, 226, 198, 0.30)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - shape.halfW + 18, cy + shape.dip * 0.7);
      ctx.quadraticCurveTo(cx, cy + shape.dip + 16, cx + shape.halfW - 18, cy + shape.dip * 0.7);
      ctx.stroke();
    } else {
      const top = cy + shape.top;
      const bottom = cy + shape.bottom;
      const halfW = shape.halfW;
      const fill = ctx.createLinearGradient(0, top, 0, bottom);
      fill.addColorStop(0, "#170408");
      fill.addColorStop(0.55, "#33101a");
      fill.addColorStop(1, "#52202b");
      ctx.filter = "blur(4px)";
      ctx.shadowColor = "rgba(64, 40, 24, 0.45)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = fill;
      ctx.beginPath();
      if (shape.round) {
        ctx.ellipse(cx, (top + bottom) / 2, halfW, (bottom - top) / 2, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(cx - halfW, top);
        ctx.quadraticCurveTo(cx, top + shape.topDip, cx + halfW, top);
        if (shape.wide) {
          ctx.quadraticCurveTo(cx + halfW * 0.7, bottom + 6, cx, bottom + 10);
          ctx.quadraticCurveTo(cx - halfW * 0.7, bottom + 6, cx - halfW, top);
        } else {
          ctx.quadraticCurveTo(cx + halfW * 0.5, bottom + 10, cx, bottom + 18);
          ctx.quadraticCurveTo(cx - halfW * 0.5, bottom + 10, cx - halfW, top);
        }
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.filter = "blur(12px)";
      ctx.fillStyle = "rgba(10, 2, 5, 0.55)";
      ctx.beginPath();
      ctx.ellipse(cx, top + (bottom - top) * 0.16, halfW * 0.86, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.filter = "blur(4px)";
      ctx.strokeStyle = "rgba(255, 219, 188, 0.30)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(cx - halfW * 0.55, bottom - 6);
      ctx.quadraticCurveTo(cx, bottom + 12, cx + halfW * 0.55, bottom - 6);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    return texture;
  }

  // --------------------------------------------------------------- palettes
  const PALETTES = {
    amber: { fur: "#e9d5b4", shade: "#d3b78b", inner: "#bd7c6d", accent: "#f5a524", warm: "#ffd9a0" },
    brick: { fur: "#f2d9c4", shade: "#dcb79d", inner: "#b46a5c", accent: "#e0684b", warm: "#ffbfa6" },
    slate: { fur: "#dfe3ea", shade: "#c2c8d6", inner: "#8d93a8", accent: "#8aa2ff", warm: "#c9d6ff" },
    teal: { fur: "#dcebe4", shade: "#bcd8cb", inner: "#6f9e93", accent: "#3fbfa8", warm: "#b7f0e2" },
    rose: { fur: "#f7e2e4", shade: "#e6c3c8", inner: "#cf8f9c", accent: "#ef7f9c", warm: "#ffd3de" },
    graphite: { fur: "#d2ccc6", shade: "#b3aca5", inner: "#7b7470", accent: "#b0a89f", warm: "#e2d9cd" }
  };

  // Viseme shapes. open = jaw drop, wide = lip spread, round = pucker,
  // smile = corner lift. Numbers are deliberately physical, not 0..1 opaque.
  const VISEMES = {
    rest: { open: 0.02, wide: 1.00, round: 0.00, smile: 0.34 },
    AA: { open: 0.86, wide: 1.14, round: 0.00, smile: 0.18 },
    E: { open: 0.44, wide: 1.24, round: 0.00, smile: 0.42 },
    I: { open: 0.24, wide: 1.30, round: 0.00, smile: 0.50 },
    O: { open: 0.66, wide: 0.80, round: 1.00, smile: 0.14 },
    U: { open: 0.36, wide: 0.68, round: 1.00, smile: 0.10 },
    MBP: { open: 0.00, wide: 0.98, round: 0.22, smile: 0.26 },
    FV: { open: 0.10, wide: 1.04, round: 0.00, smile: 0.34 },
    L: { open: 0.32, wide: 1.00, round: 0.10, smile: 0.30 }
  };

  const EXPRESSIONS = {
    neutral: { brow: 0.10, browAngle: 0.00, eye: 1.00, smile: 0.30, tilt: 0.00, gaze: [0, 0] },
    warm: { brow: 0.20, browAngle: 0.00, eye: 0.94, smile: 0.62, tilt: 0.03, gaze: [0, 0] },
    delighted: { brow: 0.46, browAngle: -0.04, eye: 1.06, smile: 0.92, tilt: 0.06, gaze: [0.02, 0.02] },
    curious: { brow: 0.34, browAngle: -0.16, eye: 1.06, smile: 0.30, tilt: 0.14, gaze: [0.10, -0.04] },
    thinking: { brow: 0.22, browAngle: 0.26, eye: 0.80, smile: 0.12, tilt: 0.07, gaze: [-0.16, 0.12] },
    concerned: { brow: 0.42, browAngle: 0.30, eye: 0.88, smile: -0.04, tilt: -0.06, gaze: [0, 0] },
    amused: { brow: 0.28, browAngle: 0.04, eye: 0.74, smile: 0.74, tilt: 0.05, gaze: [0.04, 0] },
    surprised: { brow: 0.62, browAngle: -0.10, eye: 1.16, smile: 0.22, tilt: 0.00, gaze: [0, 0] },
    focused: { brow: 0.02, browAngle: 0.18, eye: 0.90, smile: 0.20, tilt: -0.02, gaze: [0, 0] },
    apologetic: { brow: 0.38, browAngle: 0.30, eye: 0.82, smile: 0.18, tilt: -0.05, gaze: [0.06, -0.03] },
    excited: { brow: 0.52, browAngle: -0.06, eye: 1.10, smile: 0.95, tilt: 0.04, gaze: [0, 0.02] },
    listening: { brow: 0.30, browAngle: -0.02, eye: 1.00, smile: 0.36, tilt: 0.07, gaze: [0, 0] }
  };

  const GESTURES = {
    wave: { dur: 2.30, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: -2.05 * a, x: -0.15 * a },
        elR: { z: -0.55 * a + Math.sin(p * Math.PI * 7) * 0.30 * a, x: 0.1 * a },
        handR: { z: Math.sin(p * Math.PI * 7 + 1) * 0.35 * a },
        head: { z: 0.06 * a, y: -0.05 * a }, brow: 0.25 * a
      };
    } },
    offer: { dur: 1.70, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: 0.75 * a, x: -0.55 * a }, shL: { z: -0.75 * a, x: -0.55 * a },
        elR: { x: -0.85 * a }, elL: { x: -0.85 * a },
        head: { x: -0.05 * a }, torso: { x: -0.02 * a }, brow: 0.3 * a
      };
    } },
    point_up: { dur: 1.50, pose: (p) => {
      const a = ease(p);
      return { shR: { z: -1.75 * a, x: -0.35 * a }, elR: { z: -0.35 * a }, head: { x: -0.07 * a, z: 0.05 * a }, brow: 0.3 * a };
    } },
    chin_think: { dur: 2.60, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: 0.55 * a, x: -0.85 * a }, elR: { x: -1.75 * a, z: -0.35 * a },
        head: { x: 0.05 * a, z: 0.10 * a, y: -0.06 * a }, brow: 0.15 * a
      };
    } },
    shrug: { dur: 1.45, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: 0.55 * a, x: -0.15 * a }, shL: { z: -0.55 * a, x: -0.15 * a },
        elR: { x: -0.95 * a, z: 0.2 * a }, elL: { x: -0.95 * a, z: -0.2 * a },
        head: { z: 0.12 * a, x: -0.04 * a }, torso: { z: 0.02 * a }, brow: 0.45 * a
      };
    } },
    open_both: { dur: 1.85, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: -1.05 * a, x: -0.5 * a }, shL: { z: 1.05 * a, x: -0.5 * a },
        elR: { x: -0.5 * a }, elL: { x: -0.5 * a },
        head: { x: -0.04 * a }, torso: { x: -0.03 * a }, brow: 0.35 * a
      };
    } },
    emphasis: { dur: 0.85, pose: (p) => {
      const a = ease(p);
      const beat = Math.sin(p * Math.PI * 3);
      return { shR: { z: 0.35 * a, x: -0.55 * a }, elR: { x: -1.15 * a + beat * 0.22 * a }, head: { x: -0.03 * a }, brow: 0.2 * a };
    } },
    hand_chest: { dur: 2.10, pose: (p) => {
      const a = ease(p);
      return {
        shR: { z: 0.95 * a, x: -0.95 * a }, elR: { x: -1.95 * a, z: 0.35 * a },
        head: { x: 0.06 * a, z: -0.05 * a }, torso: { x: 0.02 * a }, brow: 0.3 * a
      };
    } },
    nod: { dur: 1.05, pose: (p) => {
      const a = Math.sin(clamp(p, 0, 1) * Math.PI);
      return { head: { x: 0.16 * a, z: 0 }, brow: 0.12 * a };
    } },
    lean_in: { dur: 2.20, pose: (p) => {
      const a = ease(p);
      return { torso: { x: 0.06 * a }, head: { x: -0.02 * a, z: 0.03 * a }, shR: { z: -0.1 * a }, shL: { z: 0.1 * a }, brow: 0.2 * a };
    } }
  };

  const ZERO = { x: 0, y: 0, z: 0 };
  function part(delta, key) {
    if (!delta || !delta[key]) return ZERO;
    return { x: delta[key].x || 0, y: delta[key].y || 0, z: delta[key].z || 0 };
  }

  // ------------------------------------------------------------------- Rig
  class Rig {
    constructor(canvas, options) {
      this.canvas = canvas;
      this.paletteName = (options && options.palette) || "amber";
      this.palette = PALETTES[this.paletteName] || PALETTES.amber;
      this.time = 0;
      this.audio = 0;
      this.listeningLevel = 0;
      this.reduced = global.matchMedia ? global.matchMedia("(prefers-reduced-motion: reduce)").matches : false;

      this.expressionName = "listening";
      this.expression = EXPRESSIONS.listening;
      this.expressionTarget = EXPRESSIONS.listening;
      this.mouthName = "rest";
      this.mouth = { ...VISEMES.rest };
      this.mouthTarget = { ...VISEMES.rest };
      this.gesture = null;
      this.gesturePose = {};
      this.blink = { next: 1.6 + Math.random() * 2.4, t: -1, closing: true, queue: 0 };
      this.gaze = { x: 0, y: 0, tx: 0, ty: 0, next: 1.2 };
      this.cameraRig = { z: 5.05, y: 1.62, target: new THREE.Vector3(0, 1.55, 0) };
      this.framing = "beside";

      this._initRenderer();
      this._initScene();
      this._initCharacter();
      this.resize();
    }

    // ------------------------------------------------------------- renderer
    _initRenderer() {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance"
      });
      renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.74;
      if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) {
        renderer.outputColorSpace = THREE.SRGBColorSpace;
      } else if ("outputEncoding" in renderer) {
        renderer.outputEncoding = THREE.sRGBEncoding;
      }
      renderer.setClearColor(0x000000, 0);
      this.renderer = renderer;
      this.fuzz = fuzzTexture(256);
    }

    _initScene() {
      this.scene = new THREE.Scene();
      this.scene.environment = studioEnvironment(this.renderer);

      this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
      this.camera.position.set(0, 1.6, 5.0);
      this.camera.lookAt(0, 1.56, 0);

      const hemi = new THREE.HemisphereLight(0xffe9cf, 0x1f1727, 0.20);
      this.scene.add(hemi);

      const ambient = new THREE.AmbientLight(0xffffff, 0.045);
      this.scene.add(ambient);

      const key = new THREE.DirectionalLight(0xfff1dc, 2.45);
      key.position.set(4.4, 3.9, 1.7);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 14;
      key.shadow.camera.left = -3;
      key.shadow.camera.right = 3;
      key.shadow.camera.top = 4;
      key.shadow.camera.bottom = -1;
      key.shadow.radius = 5;
      key.shadow.bias = -0.0009;
      key.shadow.normalBias = 0.02;
      this.scene.add(key);
      this.keyLight = key;

      const fill = new THREE.DirectionalLight(0xbccbff, 0.18);
      fill.position.set(-3.2, 1.6, 2.6);
      this.scene.add(fill);

      const bounce = new THREE.DirectionalLight(0xffd6ab, 0.16);
      bounce.position.set(0, -2.2, 2.4);
      this.scene.add(bounce);

      this.rimLight = new THREE.DirectionalLight(0xffb066, 2.1);
      this.rimLight.position.set(-2.4, 2.2, -3.6);
      this.scene.add(this.rimLight);

      const rim2 = new THREE.DirectionalLight(0xfff0dd, 0.55);
      rim2.position.set(2.2, 2.0, -3.0);
      this.scene.add(rim2);

      // Contact shadow: grounds the character without a visible floor.
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(26, 26),
        new THREE.ShadowMaterial({ color: 0x120c16, opacity: 0.42 })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = 0.002;
      shadowPlane.receiveShadow = true;
      this.scene.add(shadowPlane);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloTexture(),
        color: new THREE.Color(this.palette.accent),
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      }));
      halo.scale.set(6.4, 6.4, 1);
      halo.position.set(0, 1.5, -1.8);
      this.scene.add(halo);
      this.halo = halo;
    }

    // ------------------------------------------------------------ character
    _plushMaterial(color, extra) {
      const material = new THREE.MeshPhysicalMaterial(Object.assign({
        color: new THREE.Color(color),
        roughness: 0.92,
        metalness: 0.0,
        clearcoat: 0.06,
        clearcoatRoughness: 0.8,
        sheen: 0.72,
        sheenRoughness: 0.8,
        sheenColor: new THREE.Color("#fff3e2"),
        normalMap: this.fuzz,
        normalScale: new THREE.Vector2(0.22, 0.22),
        envMapIntensity: 0.30
      }, extra || {}));
      return material;
    }

    _initCharacter() {
      this.root = new THREE.Group();
      this.root.position.y = 0;
      this.scene.add(this.root);

      this.torso = new THREE.Group();
      this.root.add(this.torso);

      const bodyMaterial = this._plushMaterial(this.palette.fur);
      this.matFur = bodyMaterial;
      const bodyGeometry = (() => {
        const profile = [
          [0.0, 0.02], [0.30, 0.0], [0.47, 0.06], [0.57, 0.2], [0.63, 0.42],
          [0.645, 0.62], [0.615, 0.86], [0.55, 1.06], [0.47, 1.24], [0.37, 1.38],
          [0.245, 1.47], [0.0, 1.51]
        ].map(([x, y]) => new THREE.Vector2(x, y));
        const geometry = new THREE.LatheGeometry(profile, 96);
        const pos = geometry.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i += 1) {
          v.fromBufferAttribute(pos, i);
          const n = valueNoise(v.x * 3.1, v.y * 3.1, v.z * 3.1) * 0.006;
          const len = Math.hypot(v.x, v.z) || 1;
          pos.setX(i, v.x + (v.x / len) * n);
          pos.setZ(i, v.z + (v.z / len) * n);
        }
        geometry.computeVertexNormals();
        return geometry;
      })();
      const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
      body.castShadow = true;
      body.receiveShadow = true;
      this.torso.add(body);

      // Faked ambient occlusion: darken the plush toward the floor and just under
      // the head, which is what makes two intersecting primitives read as one
      // sewn object instead of two shapes pushed together.
      const shadeBody = (mesh, top, bottom) => {
        const position = mesh.geometry.attributes.position;
        const colors = new Float32Array(position.count * 3);
        for (let i = 0; i < position.count; i += 1) {
          const y = position.getY(i);
          const floorShadow = 1 - 0.16 * smooth(clamp((0.55 - y) / 0.55, 0, 1));
          const neckShadow = 1 - 0.20 * smooth(clamp((y - 0.62) / 0.55, 0, 1));
          const value = floorShadow * neckShadow;
          colors[i * 3] = value;
          colors[i * 3 + 1] = value;
          colors[i * 3 + 2] = value;
        }
        mesh.geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
        mesh.material = mesh.material.clone();
        mesh.material.vertexColors = true;
        mesh.material.needsUpdate = true;
      };
      shadeBody(body);

      // Feet
      const footGeometry = new THREE.SphereGeometry(0.2, 32, 24);
      for (const side of [-1, 1]) {
        const foot = new THREE.Mesh(footGeometry, bodyMaterial);
        foot.scale.set(1.05, 0.62, 1.32);
        foot.position.set(side * 0.275, 0.13, 0.08);
        foot.castShadow = true;
        foot.receiveShadow = true;
        this.torso.add(foot);
      }

      // Arms: shoulder pivot -> upper arm -> elbow pivot -> forearm -> hand.
      const upperGeometry = new THREE.CapsuleGeometry(0.142, 0.18, 12, 24);
      const foreGeometry = new THREE.CapsuleGeometry(0.128, 0.14, 12, 24);
      const handGeometry = new THREE.SphereGeometry(0.158, 28, 20);
      this.arms = {};
      for (const side of [-1, 1]) {
        const key = side < 0 ? "L" : "R";
        const shoulder = new THREE.Group();
        shoulder.position.set(side * 0.555, 1.12, 0.13);
        shoulder.rotation.z = side * -0.30;
        this.torso.add(shoulder);

        const upper = new THREE.Mesh(upperGeometry, bodyMaterial);
        upper.position.y = -0.22;
        upper.castShadow = true;
        shoulder.add(upper);

        const elbow = new THREE.Group();
        elbow.position.y = -0.42;
        shoulder.add(elbow);

        const fore = new THREE.Mesh(foreGeometry, bodyMaterial);
        fore.position.y = -0.21;
        fore.castShadow = true;
        elbow.add(fore);

        const hand = new THREE.Mesh(handGeometry, bodyMaterial);
        hand.scale.set(1.0, 0.92, 0.86);
        hand.position.y = -0.38;
        hand.castShadow = true;
        elbow.add(hand);

        const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 18), bodyMaterial);
        shoulderCap.scale.set(1.0, 0.94, 0.95);
        shoulderCap.position.set(side * -0.055, 0.01, 0);
        shoulderCap.castShadow = true;
        shoulder.add(shoulderCap);

        this.arms[key] = { shoulder, elbow, hand };
      }

      // Head
      this.head = new THREE.Group();
      this.head.position.set(0, 1.88, 0);
      this.torso.add(this.head);

      const headGeometry = new THREE.SphereGeometry(0.60, 72, 56);
      const hp = headGeometry.attributes.position;
      const hv = new THREE.Vector3();
      for (let i = 0; i < hp.count; i += 1) {
        hv.fromBufferAttribute(hp, i);
        const n = valueNoise(hv.x * 4.2, hv.y * 4.2, hv.z * 4.2) * 0.006;
        const len = hv.length() || 1;
        hp.setXYZ(i, hv.x + (hv.x / len) * n, hv.y + (hv.y / len) * n, hv.z + (hv.z / len) * n);
      }
      headGeometry.computeVertexNormals();
      const skull = new THREE.Mesh(headGeometry, bodyMaterial);
      skull.scale.set(1.02, 0.97, 0.96);
      skull.castShadow = true;
      skull.receiveShadow = true;
      this.head.add(skull);

      const headShade = new Float32Array(headGeometry.attributes.position.count * 3);
      for (let i = 0; i < headGeometry.attributes.position.count; i += 1) {
        const y = headGeometry.attributes.position.getY(i);
        const value = 1 - 0.14 * smooth(clamp((-y - 0.05) / 0.5, 0, 1));
        headShade[i * 3] = value;
        headShade[i * 3 + 1] = value;
        headShade[i * 3 + 2] = value;
      }
      headGeometry.setAttribute("color", new THREE.BufferAttribute(headShade, 3));
      skull.material = skull.material.clone();
      skull.material.vertexColors = true;
      skull.material.needsUpdate = true;

      // Cheeks soften the face silhouette the way the plush reference does.
      const cheekGeometry = new THREE.SphereGeometry(0.15, 24, 18);
      for (const side of [-1, 1]) {
        const cheek = new THREE.Mesh(cheekGeometry, bodyMaterial);
        cheek.position.set(side * 0.255, -0.175, 0.365);
        cheek.scale.set(1.0, 0.82, 0.52);
        this.head.add(cheek);
      }

      // Ears
      const earGeometry = new THREE.SphereGeometry(0.19, 28, 22);
      const innerMaterial = this._plushMaterial(this.palette.inner, { roughness: 0.95, sheen: 0.7 });
      this.matInnerRef = innerMaterial;
      this.matInner = innerMaterial;
      this.ears = [];
      for (const side of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(side * 0.40, 0.47, -0.02);
        ear.rotation.z = side * 0.34;
        this.head.add(ear);
        const outer = new THREE.Mesh(earGeometry, bodyMaterial);
        outer.scale.set(0.62, 1.0, 0.55);
        outer.castShadow = true;
        ear.add(outer);
        const inner = new THREE.Mesh(earGeometry, innerMaterial);
        inner.scale.set(0.4, 0.74, 0.3);
        inner.position.set(0, -0.01, 0.10);
        ear.add(inner);
        this.ears.push(ear);
      }

      // Eyes: dark glossy spheres under cream eyelid caps.
      const eyeMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#0a0809"),
        roughness: 0.09,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMapIntensity: 0.55
      });
      const glintMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
      const eyeGeometry = new THREE.SphereGeometry(0.101, 32, 24);
      this.eyes = [];
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.193, 0.052, 0.545);
        this.head.add(pivot);

        const eyeball = new THREE.Mesh(eyeGeometry, eyeMaterial);
        eyeball.scale.set(1.0, 1.05, 0.78);
        pivot.add(eyeball);

        const glint = new THREE.Mesh(new THREE.SphereGeometry(0.021, 12, 10), glintMaterial);
        glint.position.set(side * 0.023, 0.038, 0.079);
        pivot.add(glint);
        const glint2 = new THREE.Mesh(new THREE.SphereGeometry(0.010, 10, 8), glintMaterial);
        glint2.position.set(-side * 0.031, -0.026, 0.081);
        glint2.material = glintMaterial.clone();
        glint2.material.opacity = 0.45;
        pivot.add(glint2);

        this.eyes.push({ pivot, eyeball, glints: [glint, glint2], side });
      }

      // Brows: tube curves that read as soft plush ridges.
      const browMaterial = this._plushMaterial(new THREE.Color(this.palette.shade).multiplyScalar(0.88).getStyle(), { roughness: 0.9 });
      this.matShade = browMaterial;
      this.brows = [];
      for (const side of [-1, 1]) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.085, -0.012, 0),
          new THREE.Vector3(0, 0.022, 0.004),
          new THREE.Vector3(0.085, 0.004, 0)
        ]);
        const brow = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0225, 10, false), browMaterial);
        brow.position.set(side * 0.193, 0.213, 0.552);
        brow.rotation.z = side * -0.05;
        brow.castShadow = true;
        this.head.add(brow);
        this.brows.push({ mesh: brow, side, base: brow.position.clone(), baseRot: brow.rotation.clone() });
      }

      this._initMouth();
    }

    _initMouth() {
      // Nine patches of the head's own surface, one per viseme, sharing geometry.
      // A painted opening that follows the skull reads as a cartoon mouth; a lip
      // ring with teeth and a tongue reads as an orifice on a plush face.
      const halfPhi = 0.265;
      const halfTheta = 0.178;
      const geometry = new THREE.SphereGeometry(
        0.604, 48, 36,
        Math.PI / 2 - halfPhi, halfPhi * 2,
        Math.PI / 2 + 0.29 - halfTheta, halfTheta * 2
      );
      geometry.computeBoundingBox();
      const center = geometry.boundingBox.getCenter(new THREE.Vector3());
      geometry.translate(-center.x, -center.y, -center.z);

      this.mouthBaseScale = new THREE.Vector3(1.02, 0.97, 0.96); // the skull's own scale
      this.mouthBasePos = center.clone().multiply(this.mouthBaseScale);

      const surface = {
        transparent: true,
        roughness: 0.96,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4
      };
      this.mouthPatches = {};
      for (const name of Object.keys(MOUTH_SHAPES)) {
        const material = new THREE.MeshStandardMaterial({ ...surface, map: mouthTexture(name) });
        material.opacity = name === "rest" ? 1 : 0;
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.copy(this.mouthBasePos);
        mesh.scale.copy(this.mouthBaseScale);
        mesh.renderOrder = 2;
        mesh.castShadow = false;
        this.head.add(mesh);
        this.mouthPatches[name] = mesh;
      }
      this.mouthName = "rest";
    }

    // ------------------------------------------------------------------ API
    setPalette(name) {
      const palette = PALETTES[name];
      if (!palette) return;
      this.paletteName = name;
      this.palette = palette;
      const fur = new THREE.Color(palette.fur);
      const shade = new THREE.Color(palette.shade);
      const inner = new THREE.Color(palette.inner);
      this.matFur.color.copy(fur);
      this.matShade.color.copy(shade);
      this.matInner.color.copy(inner);
      this.rimLight.color.set(palette.warm);
      if (this.halo) this.halo.material.color.set(palette.accent);
    }

    setExpression(name) {
      const expression = EXPRESSIONS[name];
      if (!expression) return;
      this.expressionName = name;
      this.expressionTarget = expression;
    }

    setMouth(name) {
      const shape = VISEMES[name] || VISEMES.rest;
      this.mouthName = name;
      this.mouthTarget = shape;
    }

    playGesture(name) {
      const gesture = GESTURES[name];
      if (!gesture) return;
      this.gesture = { name, definition: gesture, elapsed: 0 };
    }

    get busy() {
      return !!this.gesture;
    }

    resize() {
      const width = this.canvas.clientWidth || this.canvas.parentElement.clientWidth || 640;
      const height = this.canvas.clientHeight || this.canvas.parentElement.clientHeight || 640;
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / Math.max(1, height);
      this.camera.updateProjectionMatrix();
    }

    // --------------------------------------------------------------- update
    update(dt) {
      const step = Math.min(dt, 0.05);
      this.time += step;
      const t = this.time;
      const mode = (global.document && document.body && document.body.dataset.mode) || this.framing;
      const motion = this.reduced ? 0.35 : 1;

      // Expression ease
      const ex = this.expression;
      const exT = this.expressionTarget;
      for (const key of ["brow", "browAngle", "eye", "smile", "tilt"]) {
        ex[key] = damp(ex[key] ?? 0, exT[key] ?? 0, 6, step);
      }
      ex.gaze = ex.gaze || [0, 0];
      ex.gaze[0] = damp(ex.gaze[0], exT.gaze[0], 5, step);
      ex.gaze[1] = damp(ex.gaze[1], exT.gaze[1], 5, step);

      // Mouth: shape from the viseme timeline, truth from the live audio level.
      const audio = clamp(this.audio, 0, 1);
      const target = this.mouthTarget;
      const attack = target.open > this.mouth.open ? 26 : 15;
      this.mouth.open = damp(this.mouth.open, target.open, attack, step);
      this.mouth.wide = damp(this.mouth.wide, target.wide, 16, step);
      this.mouth.round = damp(this.mouth.round, target.round, 16, step);
      this.mouth.smile = damp(this.mouth.smile, target.smile, 12, step);

      const speaking = audio > 0.015 || this.mouthTarget.open > 0.05;
      const open = clamp(this.mouth.open * 0.82 + audio * 0.55, 0, 1.12);
      const jitter = speaking ? Math.sin(t * 37) * 0.008 * audio : 0;
      const wide = this.mouth.wide;
      const round = this.mouth.round;
      const smile = this.mouth.smile + ex.smile * 0.12;

      // Articulation: the viseme picks the shape, the live audio only adds
      // amplitude on top. Shapes cross-fade, so AA to O is a change of shape
      // rather than the same opening breathing in and out.
      const shapeName = this.mouthPatches[this.mouthName] ? this.mouthName : "rest";
      const rate = shapeName === "rest" ? 13 : 30;
      for (const name of Object.keys(this.mouthPatches)) {
        const mesh = this.mouthPatches[name];
        const goal = name === shapeName ? 1 : 0;
        mesh.material.opacity = damp(mesh.material.opacity, goal, goal ? rate : rate * 0.8, step);
        mesh.visible = mesh.material.opacity > 0.012;
      }
      const live = this.mouthPatches[shapeName];
      if (live) {
        const grow = 1 + clamp(open, 0, 1.1) * 0.24 + jitter;
        live.scale.set(this.mouthBaseScale.x, this.mouthBaseScale.y * grow, this.mouthBaseScale.z);
        live.position.y = this.mouthBasePos.y - open * 0.006;
        live.position.z = this.mouthBasePos.z + smile * 0.003;
      }
      if (this.mouthPatches.rest) {
        this.mouthPatches.rest.position.y = this.mouthBasePos.y + smile * 0.004;
      }

      // Blink: a lid cap sliding over the eye, with the odd double blink.
      const blink = this.blink;
      blink.next -= step;
      if (blink.next <= 0 && blink.t < 0) {
        blink.t = 0;
        blink.closing = true;
        blink.next = 2.0 + Math.random() * 3.4;
        blink.queue = Math.random() < 0.16 ? 1 : 0;
      }
      let lidClose = 0;
      if (blink.t >= 0) {
        blink.t += step;
        const down = 0.085, up = 0.115;
        if (blink.t < down) lidClose = blink.t / down;
        else if (blink.t < down + up) lidClose = 1 - (blink.t - down) / up;
        else {
          blink.t = -1;
          if (blink.queue > 0) { blink.queue -= 1; blink.t = 0; }
        }
        lidClose = ease(lidClose);
      }
      const eyeOpen = clamp(ex.eye, 0.2, 1.25) * (1 - lidClose * 0.97);

      // Saccades: eyes lead the head, which is what makes a puppet look alive.
      const gaze = this.gaze;
      gaze.next -= step;
      if (gaze.next <= 0) {
        gaze.tx = (Math.random() * 2 - 1) * 0.12 + ex.gaze[0] * 0.5;
        gaze.ty = (Math.random() * 2 - 1) * 0.07 + ex.gaze[1] * 0.5;
        gaze.next = 0.9 + Math.random() * 1.9;
      }
      gaze.x = damp(gaze.x, gaze.tx, 14, step);
      gaze.y = damp(gaze.y, gaze.ty, 14, step);
      // A blink is the eye itself squashing shut: no separate lid geometry, so
      // there is never a cream shell sitting proud of the eye at rest.
      const squash = clamp(eyeOpen, 0.05, 1.3);
      for (const eye of this.eyes) {
        eye.pivot.rotation.y = gaze.x;
        eye.pivot.rotation.x = gaze.y;
        eye.eyeball.scale.set(1, 1.05 * squash, 0.78);
        for (const glint of eye.glints) {
          glint.scale.set(1, squash, 1);
          glint.material.opacity = 0.95 * Math.min(1, squash * 1.6);
        }
      }

      // Brows
      for (const brow of this.brows) {
        const raise = ex.brow;
        brow.mesh.position.y = brow.base.y + raise * 0.05;
        brow.mesh.position.z = brow.base.z + raise * 0.004;
        brow.mesh.rotation.z = brow.baseRot.z + brow.side * (ex.browAngle * 0.34);
      }

      // Gesture pose
      const gesturePose = {};
      if (this.gesture) {
        const g = this.gesture;
        g.elapsed += step;
        const p = clamp(g.elapsed / g.definition.dur, 0, 1);
        const pose = g.definition.pose(p);
        for (const key of Object.keys(pose)) {
          if (key === "brow") continue;
          gesturePose[key] = pose[key];
        }
        gesturePose.brow = pose.brow || 0;
        if (p >= 1) this.gesture = null;
      }
      this.gesturePose = gesturePose;
      const gb = gesturePose.brow || 0;

      // Arms
      for (const key of ["L", "R"]) {
        const arm = this.arms[key];
        const shoulderDelta = part(gesturePose, "sh" + key);
        const elbowDelta = part(gesturePose, "el" + key);
        const handDelta = part(gesturePose, "hand" + key);
        const side = key === "L" ? -1 : 1;
        const idleSway = Math.sin(t * 0.7 + (side > 0 ? 1.4 : 0)) * 0.03 * motion;
        arm.shoulder.rotation.set(
          damp(arm.shoulder.rotation.x, shoulderDelta.x - 0.04 + idleSway * 0.4, 9, step),
          damp(arm.shoulder.rotation.y, shoulderDelta.y, 9, step),
          damp(arm.shoulder.rotation.z, side * -0.20 + side * shoulderDelta.z, 9, step)
        );
        arm.elbow.rotation.set(
          damp(arm.elbow.rotation.x, elbowDelta.x - 0.10, 10, step),
          damp(arm.elbow.rotation.y, elbowDelta.y, 10, step),
          damp(arm.elbow.rotation.z, elbowDelta.z, 10, step)
        );
        arm.hand.rotation.set(handDelta.x, handDelta.y, handDelta.z);
      }

      // Head and torso: breathing, weight shift, listening tilt, gesture.
      const breath = Math.sin(t * 1.35) * 0.012;
      const headDelta = part(gesturePose, "head");
      const torsoDelta = part(gesturePose, "torso");
      const lean = this.listeningLevel * 0.05 * motion;
      this.torso.scale.set(1 + breath * 0.5, 1 + breath, 1 + breath * 0.5);
      this.torso.rotation.x = damp(this.torso.rotation.x, torsoDelta.x + lean * 0.4, 5, step);
      this.torso.rotation.z = damp(this.torso.rotation.z, torsoDelta.z + Math.sin(t * 0.47) * 0.008 * motion, 4, step);
      this.torso.position.y = damp(this.torso.position.y, Math.sin(t * 1.35 + 0.4) * 0.012 * motion, 6, step);

      const nodFromSpeech = speaking ? Math.sin(t * 9.5) * 0.012 * audio : 0;
      this.head.rotation.x = damp(this.head.rotation.x,
        ex.tilt * 0.10 + headDelta.x + nodFromSpeech, 7, step);
      this.head.rotation.y = damp(this.head.rotation.y,
        headDelta.y + Math.sin(t * 0.33) * 0.05 * motion, 6, step);
      this.head.rotation.z = damp(this.head.rotation.z,
        ex.tilt + headDelta.z + Math.sin(t * 0.41) * 0.012 * motion, 6, step);
      this.head.position.y = 1.88 + Math.sin(t * 1.35 + 0.7) * 0.008 * motion;

      if (gb > 0) {
        for (const brow of this.brows) brow.mesh.position.y += gb * 0.03;
      }

      // Ear twitch, occasionally, and always a little lag behind the head.
      for (let i = 0; i < this.ears.length; i += 1) {
        const ear = this.ears[i];
        const twitch = Math.max(0, Math.sin(t * 0.9 + i * 2.1) - 0.985) * 8;
        ear.rotation.z = (i === 0 ? -1 : 1) * (0.34 + twitch * 0.25 * motion);
        ear.rotation.x = Math.sin(t * 0.6 + i) * 0.02 * motion;
      }

      this._updateCamera(step, mode);
      this._updateLights();
    }

    _updateCamera(step, mode) {
      const targets = {
        beside: { z: 4.72, y: 1.62, look: 1.58 },
        full: { z: 6.65, y: 1.5, look: 1.20 },
        voice: { z: 4.6, y: 1.62, look: 1.60 }
      };
      const target = targets[mode] || targets.beside;
      const cam = this.cameraRig;
      cam.z = damp(cam.z, target.z, 4.5, step);
      cam.y = damp(cam.y, target.y, 4.5, step);
      cam.target.y = damp(cam.target.y, target.look, 4.5, step);
      this.camera.position.set(0, cam.y, cam.z);
      this.camera.lookAt(0, cam.target.y, 0);
    }

    _updateLights() {
      const accent = this.palette ? this.palette.accent : "#f5a524";
      const speaking = clamp(this.audio, 0, 1);
      this.rimLight.intensity = 1.8 + speaking * 1.2;
      if (this.halo) {
        this.halo.material.opacity = 0.09 + speaking * 0.13 + this.listeningLevel * 0.05;
        this.halo.position.y = 1.45;
        this.halo.material.color.set(accent);
      }
    }

    draw() {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // The voice-only mode still needs a presence: a soft orb, drawn on 2D canvas.
  function drawOrb(ctx, level, time, accent) {
    if (!ctx) return;
    const { width, height } = ctx.canvas;
    const cx = width / 2;
    const cy = height / 2;
    const base = Math.min(width, height) * 0.28;
    const pulse = 1 + level * 0.16 + Math.sin(time * 2.1) * 0.015;
    ctx.clearRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(cx, cy, base * 0.2, cx, cy, base * 2.1);
    glow.addColorStop(0, hexToRgba(accent, 0.42));
    glow.addColorStop(0.45, hexToRgba(accent, 0.10));
    glow.addColorStop(1, hexToRgba(accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const core = ctx.createRadialGradient(cx - base * 0.25, cy - base * 0.3, base * 0.1, cx, cy, base * pulse);
    core.addColorStop(0, "rgba(255,246,232,0.98)");
    core.addColorStop(0.55, hexToRgba(accent, 0.92));
    core.addColorStop(1, hexToRgba(accent, 0.15));
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, base * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 2;
    for (let ring = 0; ring < 3; ring += 1) {
      const spread = base * (1.18 + ring * 0.26) * (1 + level * 0.22);
      ctx.strokeStyle = hexToRgba(accent, 0.26 - ring * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, spread, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function hexToRgba(hex, alpha) {
    const value = String(hex || "#f5a524").replace("#", "");
    const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
    const num = parseInt(full, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  global.MuseletRig = { PALETTES, VISEMES, EXPRESSIONS, GESTURES, Rig, drawOrb };
})(window);
