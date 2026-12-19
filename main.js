// OAT & EMBER — Pour in Spirals
// One ES module: splash → scroll film (chroma-keyed) → dive + circle reveal → 3D ring carousel.

// =====================================================================
// Helpers
// =====================================================================
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const eout = (x) => 1 - (1 - clamp(x)) ** 3;
const eio = (x) => { x = clamp(x); return x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2; };
const knots = (k, t) => {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) { const [a, va] = k[i - 1], [b, vb] = k[i]; return lerp(va, vb, (t - a) / (b - a)); }
  }
  return k[k.length - 1][1];
};
const TAU = Math.PI * 2;
const $ = (id) => document.getElementById(id);
const dprOf = () => Math.min(2, window.devicePixelRatio || 1);

// ---- Performance budget ----
// Weaker devices start at a lower render scale; a governor lowers it further if frames run long.
const LOW_TIER = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
let quality = LOW_TIER ? .75 : 1;
const pr = (cap) => Math.max(.6, Math.min(window.devicePixelRatio || 1, cap) * quality);
// Write a style only when it actually changes (per-frame code calls this a lot).
const setS = (el, k, v) => {
  const c = el.__s || (el.__s = {});
  if (c[k] !== v) { c[k] = v; if (k.startsWith("--")) el.style.setProperty(k, v); else el.style[k] = v; }
};
const r3 = (x) => Math.round(x * 1000) / 1000;
const idle = (fn, timeout = 1500) => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 60));
let splashDone, splashDonePromise = new Promise((r) => (splashDone = r));

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const smallMQ = matchMedia("(max-width:819px), (orientation:portrait) and (max-width:1024px)");

const CDN = "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/";
const FILM_URL = CDN + "hf_20261219_061652_a83848ad-f985-4d9f-a404-dc7ef760ee03.mp4";
const START_URL = CDN + "hf_20261219_061538_39776c38-ded0-41e8-b47f-e588d8ae75c7.png";
const POUR_URL = CDN + "hf_20261218_120031_f4dd9b2e-b4fd-4cba-a27c-e4a0f8d06a8d.png";
const wrapImg = (url, w) => `https://images.higgs.ai/?default=1&output=webp&url=${encodeURIComponent(url)}&w=${w}&q=85`;
const loadImg = (src) => new Promise((res, rej) => {
  const i = new Image(); i.crossOrigin = "anonymous"; i.decoding = "async";
  i.onload = () => res(i); i.onerror = rej; i.src = src;
});

// =====================================================================
// Shared state + one rAF loop that runs only while something moves
// =====================================================================
const S = {
  vw: innerWidth, vh: innerHeight, sc: 0, p: 0, reel: 3.94, q: 0, tr: 6.94,
  ft: 0, introFt: 0, introPlaying: false, introStart: 0,
  vortexShift: 0, entered: false,
};
let raf = 0, lastNow = performance.now();
const request = () => { if (!raf) raf = requestAnimationFrame(frame); };

const nav = $("nav");
const filmEl = $("film");
const stageEl = filmEl.querySelector(".film-stage");
let filmTop = 0;

// =====================================================================
// Entrance (once, after the splash hands off)
// =====================================================================
function entrance() {
  if (S.entered) return;
  S.entered = true;
  document.documentElement.classList.add("in");
  if (!reduced) {
    const ease = "cubic-bezier(.16,1,.3,1)";
    const navKids = [nav.querySelector(".logo"), ...nav.querySelectorAll(".links a"), ...nav.querySelectorAll(".tools > *")];
    navKids.forEach((el, i) => el.animate(
      [{ opacity: 0, transform: "translateY(-10px)" }, { opacity: 1, transform: "none" }],
      { duration: 1000, easing: ease, delay: i * 80, fill: "backwards" }));
    [$("h1a"), $("h1b"), $("spec")].forEach((el, i) => el.animate(
      [{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }],
      { duration: 1000, easing: ease, delay: 220 + i * 120, fill: "backwards" }));
  }
  film.startIntro();
}

// =====================================================================
// 1. Splash (2.05 s)
// =====================================================================
function splash() {
  const cv = $("splash");
  if (reduced || scrollY > 20) { cv.remove(); entrance(); splashDone(); return; }
  document.documentElement.style.overflow = "hidden";
  const ctx = cv.getContext("2d");
  let pour = null;
  loadImg(wrapImg(POUR_URL, 1280)).then((i) => (pour = i)).catch(() => {});

  // Seeded random, so every load looks the same
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tailDrops = Array.from({ length: 12 }, () => ({ u: rnd() * 1.4, v: .3 + rnd() * .7, s: .05 + rnd() * .08, j: rnd() - .5 }));
  const ringDrops = Array.from({ length: 34 }, () => ({ a: rnd() * TAU, v: .25 + rnd() * .6, s: .06 + rnd() * .12, d: rnd() * .25 }));

  const RK = [[1.16, .157], [1.24, .383], [1.32, .436], [1.40, .523], [1.48, .575], [1.56, .784], [1.64, .871], [1.80, 1.08], [2.05, 1.40]];
  const PHI0 = -Math.PI / 2 - .7;
  const UEND = 3.05 * Math.PI + .4;
  const LAYERS = [[1, 0, "#8A4F22", true], [.86, -.03, "#C98340"], [.5, -.1, "#E3A764"], [.14, -.24, "rgba(255,236,206,.92)"]];
  let dpr = Math.min(dprOf(), 1.5);

  function blob(x, y, s, ang) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.fillStyle = "#C98340"; ctx.beginPath(); ctx.ellipse(0, 0, 1.35 * s, s, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "rgba(255,236,206,.85)"; ctx.beginPath(); ctx.arc(-.3 * s, -.32 * s, .28 * s, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Glossy liquid: four offset bands along a path (pts, normals, widths)
  function liquid(P, N, Wd, closed) {
    const maxW = Math.max(...Wd);
    for (const [sc, sh, col, shadow] of LAYERS) {
      ctx.save();
      ctx.fillStyle = col;
      if (shadow) { ctx.shadowBlur = .35 * maxW * dpr; ctx.shadowColor = "rgba(0,0,0,.35)"; }
      ctx.beginPath();
      const A = [], B = [];
      for (let i = 0; i < P.length; i++) {
        const o1 = Wd[i] / 2 * sc + sh * Wd[i], o2 = -Wd[i] / 2 * sc + sh * Wd[i];
        A.push([P[i][0] + N[i][0] * o1, P[i][1] + N[i][1] * o1]);
        B.push([P[i][0] + N[i][0] * o2, P[i][1] + N[i][1] * o2]);
      }
      if (closed) {
        A.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
        B.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
        ctx.fill("evenodd");
      } else {
        A.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        for (let i = B.length - 1; i >= 0; i--) ctx.lineTo(B[i][0], B[i][1]);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  function draw(t) {
    dpr = Math.min(dprOf(), 1.5);
    const W = innerWidth, H = innerHeight;
    const bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const cx = W / 2, cy = H / 2, diag = Math.hypot(W, H) / 2, m = Math.min(W, H);
    const Rd = Math.min(Math.max(W * .06, m * .09), m * .11);
    const R = t < 1.16 ? 1.5 * Rd : Math.max(1.5 * Rd, knots(RK, t) * diag);
    const ringW = t < 1.16 ? 0 : lerp(.5 * Rd, diag * lerp(.12, .19, seg(t, 1.24, 1.9)), seg(t, 1.16, 1.24));
    const Sc = R / (1.5 * Rd);

    // Dark screen, with the page showing through the ring
    const bgA = 1 - smooth(seg(t, 1.22, 1.55));
    ctx.save();
    ctx.fillStyle = "#1C130E"; ctx.fillRect(0, 0, W, H);
    const vg = ctx.createRadialGradient(cx, cy, .3 * diag, cx, cy, diag);
    vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.35)");
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "destination-out";
    if (t >= 1.16) { ctx.fillStyle = "#000"; ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, R - ringW * .3), 0, TAU); ctx.fill(); }
    if (bgA < 1) { ctx.fillStyle = `rgba(0,0,0,${1 - bgA})`; ctx.fillRect(0, 0, W, H); }
    ctx.restore();

    // The drop
    const dA = smooth(seg(t, 0, .25)) * (1 - smooth(seg(t, 1.16, 1.26)));
    if (dA > 0) {
      ctx.save();
      ctx.globalAlpha = dA;
      if (t < .25) ctx.filter = `blur(${(1 - t / .25) * 10}px)`;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, cy, Rd, 0, TAU); ctx.clip();
      ctx.fillStyle = "#D98A3E"; ctx.fillRect(cx - Rd, cy - Rd, 2 * Rd, 2 * Rd);
      if (pour) {
        const h = 2.5 * Rd, w = h * pour.naturalWidth / pour.naturalHeight;
        ctx.globalAlpha = dA * .7; ctx.drawImage(pour, cx - .25 * w, cy - .5 * h, w, h); ctx.globalAlpha = dA;
      }
      const sh = ctx.createRadialGradient(cx - .3 * Rd, cy - .35 * Rd, .1 * Rd, cx, cy, Rd);
      sh.addColorStop(0, "rgba(255,205,140,.25)"); sh.addColorStop(.75, "rgba(214,138,62,.35)"); sh.addColorStop(1, "rgba(150,80,30,.75)");
      ctx.fillStyle = sh; ctx.fillRect(cx - Rd, cy - Rd, 2 * Rd, 2 * Rd);
      ctx.restore();
      ctx.globalAlpha = dA * .8;
      ctx.strokeStyle = "rgba(255,226,180,.7)"; ctx.lineWidth = Math.max(1, .04 * Rd);
      ctx.beginPath(); ctx.arc(cx, cy, Rd * .97, .95 * Math.PI, 1.6 * Math.PI); ctx.stroke();
      ctx.restore();
    }

    // The stream (spiral band)
    const spR = (u) => Rd * (1.45 + 3.4 * Math.exp(-u / 1.5)) * Sc;
    const spW = (u) => Rd * (.16 + .4 * smooth((u - .8 * Math.PI - .4) / (1.6 * Math.PI)));
    const thick = (1 + .55 * seg(t, 1.0, 1.2)) * Sc ** .55;
    let head;
    if (t < .42) head = -1.2;
    else if (t < .52) head = lerp(-1.2, 0, seg(t, .42, .52));
    else head = UEND * seg(t, .52, 1.18) ** 1.1;
    const tailU = lerp(-1.2, 1.1 * Math.PI + .4, smooth(seg(t, .95, 1.35)));
    const sA = 1 - smooth(seg(t, 1.24, 1.5));
    const at = (u) => { const ph = PHI0 - u, r = spR(u); return [cx + r * Math.cos(ph), cy + r * Math.sin(ph)]; };

    if (sA > 0 && head > tailU + .02) {
      const n = Math.max(10, Math.ceil((head - tailU) / .03));
      const P = [], Wd = [], U = [];
      for (let i = 0; i <= n; i++) {
        const u = lerp(tailU, head, i / n);
        U.push(u); P.push(at(u));
        let tp = (t > .95 ? smooth((u - tailU) / .5) : 1) * (.75 + .25 * smooth((head - u) / .25));
        Wd.push(spW(u) * thick * Math.max(.35, tp));
      }
      const N = P.map((_, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        return [-dy / l, dx / l];
      });
      ctx.save(); ctx.globalAlpha = sA;
      liquid(P, N, Wd, false);
      const hp = P[P.length - 1], hb = P[P.length - 2];
      blob(hp[0], hp[1], .55 * Wd[Wd.length - 1], Math.atan2(hp[1] - hb[1], hp[0] - hb[0]));
      ctx.restore();
    }

    // Tail drops: the thin start lets go and breaks into drops
    const k1 = seg(t, .95, 1.5);
    if (k1 > 0 && k1 < 1) {
      for (const d of tailDrops) {
        const ang = PHI0 - d.u + .3 * d.j, r = spR(d.u) + Rd * d.v * 2.5 * k1;
        blob(cx + r * Math.cos(ang), cy + r * Math.sin(ang) + 1.6 * Rd * k1 * k1, Rd * d.s * (1 - .6 * k1), ang);
      }
    }

    // The ring
    if (t >= 1.12) {
      ctx.save(); ctx.globalAlpha = seg(t, 1.12, 1.16);
      const P = [], N = [], Wd = [];
      for (let i = 0; i < 140; i++) {
        const ph = i / 140 * TAU;
        const r = R * (1 + .05 * Math.sin(3 * ph + 5 * t) + .025 * Math.sin(5 * ph - 3.2 * t));
        P.push([cx + r * Math.cos(ph), cy + r * Math.sin(ph)]);
        N.push([Math.cos(ph), Math.sin(ph)]);
        Wd.push(Math.max(.5 * Rd, ringW) * (1 + .22 * Math.sin(2 * ph + 1.3 + 2 * t)));
      }
      liquid(P, N, Wd, true);
      ctx.restore();
      for (const d of ringDrops) {
        const k = clamp((t - 1.2 - .5 * d.s * 0 - .5 * d.d) / .7);
        if (k <= 0 || k >= 1) continue;
        const r = R + ringW / 2 + diag * d.v * k * .6;
        blob(cx + r * Math.cos(d.a), cy + r * Math.sin(d.a), Rd * d.s * (1 - .5 * k) * Sc ** .3, d.a);
      }
    }
  }

  let t0 = null, first = true;
  function step(now) {
    if (t0 === null) t0 = now;
    const t = (now - t0) / 1000;
    if (first) { cv.style.background = "transparent"; first = false; }
    if (t > 1.16) entrance();
    if (t >= 2.05) { cv.remove(); document.documentElement.style.overflow = ""; splashDone(); request(); return; }
    draw(t);
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// =====================================================================
// 2. Section 1: chroma-keyed scroll film
// =====================================================================
const film = (() => {
  const fc = $("filmCanvas");
  const streamCv = $("streamCanvas");
  const sctx = streamCv.getContext("2d");
  const headline = $("headline"), outline = $("outline");
  const N = 130, FPS = 25;
  const FILMK = [[3.94, .84], [4.50, 1.10], [5.30, 2.10], [5.60, 2.55], [5.80, 2.95], [6.05, 3.25], [6.94, 5.16]];
  const blobs = new Array(N);
  const bmp = new Map(); // LRU of ImageBitmaps
  const decoding = new Set();
  let still = null, lastSrc = null, streamWasOn = false;

  // ---- WebGL key ----
  const gl = fc.getContext("webgl", { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false, antialias: false, powerPreference: "high-performance" });
  let uvLoc, gradeLoc, tex;
  if (gl) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `
      attribute vec2 p; uniform vec4 uvr; varying vec2 v;
      void main(){ v = vec2(mix(uvr.x, uvr.z, p.x*.5+.5), mix(uvr.w, uvr.y, p.y*.5+.5)); gl_Position = vec4(p, 0., 1.); }`));
    // Chroma key + the dive's grade (brightness, saturation) in one pass, so no CSS filter is needed.
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `
      precision mediump float; uniform sampler2D tex; uniform vec2 grade; varying vec2 v;
      void main(){
        vec3 c = texture2D(tex, v).rgb;
        float m = max(c.r, c.b);
        float a = 1. - smoothstep(.06, .32, c.g - m);
        c.g = min(c.g, min(m * .96, (c.r + c.b) * .5 + .05));
        float l = dot(c, vec3(.299, .587, .114));
        c = mix(vec3(l), c, grade.y) * grade.x;
        gl_FragColor = vec4(c * a, a);
      }`));
    gl.linkProgram(prog); gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pl = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(pl); gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    uvLoc = gl.getUniformLocation(prog, "uvr");
    gradeLoc = gl.getUniformLocation(prog, "grade");
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  let drawn = "";   // what is on the canvas now; skip GL work when nothing changed
  function resize() {
    const d = pr(1.5);
    fc.width = Math.round(fc.clientWidth * d); fc.height = Math.round(fc.clientHeight * d);
    const h = nav.offsetHeight + 6;
    streamCv.style.height = h + "px";
    const sd = Math.min(dprOf(), 1.5);
    streamCv.width = Math.round(innerWidth * sd); streamCv.height = Math.round(h * sd);
    lastSrc = null; drawn = "";
  }

  // ---- frames ----
  loadImg(wrapImg(START_URL, 1920)).then((i) => { still = i; drawn = ""; request(); }).catch(() => {});

  // The film is cached once as small JPEGs. Grabbing a frame is a cheap async ImageBitmap;
  // the JPEG encode happens in a worker, so scrolling is never blocked by it.
  function cache() {
    if (reduced) return;
    const v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.crossOrigin = "anonymous"; v.preload = "auto";
    v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
    v.className = "film-src"; v.src = FILM_URL; document.body.append(v);

    let worker = null;
    try { if ("OffscreenCanvas" in window) worker = new Worker("frame-worker.js"); } catch { worker = null; }
    const pending = new Map();
    if (worker) {
      worker.onmessage = (e) => {
        const { i, blob } = e.data; const done = pending.get(i); pending.delete(i);
        if (blob && !blobs[i]) { blobs[i] = blob; if (i <= 24 || Math.abs(i - Math.round(S.ft * FPS)) < 4) request(); }
        done?.();
      };
      worker.onerror = () => { worker = null; };
    }
    const size = () => {
      const w = Math.min(LOW_TIER ? 1024 : 1280, v.videoWidth);
      return [w, Math.round(w * v.videoHeight / v.videoWidth)];
    };
    const cc = document.createElement("canvas"); let cctx = null;
    const grab = (idx) => new Promise((res) => {
      if (blobs[idx] || pending.has(idx) || !v.videoWidth) { res(); return; }
      const [w, h] = size();
      if (worker) {
        pending.set(idx, res);
        createImageBitmap(v, { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" })
          .then((bmp) => worker ? worker.postMessage({ i: idx, bmp, w, h }, [bmp]) : (pending.delete(idx), res()))
          .catch(() => { pending.delete(idx); res(); });
        return;
      }
      // Fallback without OffscreenCanvas: main thread, but small and only when idle
      idle(() => {
        if (cc.width !== w) { cc.width = w; cc.height = h; }
        cctx ??= cc.getContext("2d");
        try { cctx.drawImage(v, 0, 0, w, h); } catch { res(); return; }
        cc.toBlob((b) => { if (b && !blobs[idx]) { blobs[idx] = b; request(); } res(); }, "image/jpeg", .82);
      }, 300);
    });
    const seekTo = (i) => new Promise((res) => {
      const to = setTimeout(res, 1500);
      v.addEventListener("seeked", () => { clearTimeout(to); res(); }, { once: true });
      v.currentTime = Math.min((v.duration || 5.2) - .001, (i + .5) / FPS);
    });
    let filling = false;
    async function fillMissing() {
      if (filling) return; filling = true;
      if (!v.videoWidth) await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
      v.pause();
      for (let i = 0; i < N; i++) { if (!blobs[i]) { await seekTo(i); await grab(i); } }
      await Promise.all([...pending.values()].map((f) => new Promise((r) => setTimeout(r, 0))));
      v.removeAttribute("src"); v.load(); v.remove();
      setTimeout(() => worker?.terminate(), 3000);
    }
    if ("requestVideoFrameCallback" in HTMLVideoElement.prototype) {
      const onF = (now, meta) => {
        grab(Math.min(N - 1, Math.floor(meta.mediaTime * FPS + 1e-3)));
        if (!v.ended) v.requestVideoFrameCallback(onF);
      };
      v.requestVideoFrameCallback(onF);
      v.addEventListener("ended", fillMissing, { once: true });
      v.play().catch(fillMissing);
    } else {
      fillMissing();
    }
  }

  function nearestBlob(i) {
    for (let d = 0; d < N; d++) {
      if (blobs[i - d]) return i - d;
      if (blobs[i + d]) return i + d;
    }
    return -1;
  }
  function decode(j) {
    if (j < 0 || j >= N || !blobs[j] || bmp.has(j) || decoding.has(j) || decoding.size > 3) return;
    decoding.add(j);
    createImageBitmap(blobs[j]).then((b) => {
      decoding.delete(j); bmp.set(j, b);
      while (bmp.size > 18) { const k = bmp.keys().next().value; const old = bmp.get(k); bmp.delete(k); if (old !== lastSrc) old.close?.(); }
      request();
    }).catch(() => decoding.delete(j));
  }
  let lastIdx = 0;
  function frameSource(i) {
    const j = nearestBlob(i);
    if (j < 0) return null;
    // Decode ahead in the direction of travel, so the next frames are ready before they're needed
    const dir = i >= lastIdx ? 1 : -1; lastIdx = i;
    decode(j); decode(j + dir); decode(j + 2 * dir); decode(j + 3 * dir);
    if (bmp.has(j)) { const b = bmp.get(j); bmp.delete(j); bmp.set(j, b); return b; }
    let best = null, bd = 1e9;
    for (const [k, b] of bmp) { const d = Math.abs(k - j); if (d < bd) { bd = d; best = b; } }
    return best;
  }

  function startIntro() {
    if (reduced) { S.introFt = .84; request(); return; }
    const t0 = performance.now();
    const wait = () => {
      if (blobs[21] || performance.now() - t0 > 4000) { S.introStart = performance.now(); S.introPlaying = true; request(); }
      else setTimeout(wait, 50);
    };
    wait();
  }

  function draw() {
    // Scroll-driven film time
    FILMK[0][1] = S.introFt;
    S.ft = S.reel <= 3.94 ? S.introFt : knots(FILMK, S.reel);
    const t = S.reel;

    // Headline, outline word
    const hO = r3(1 - smooth(seg(t, 4.55, 4.90)));
    setS(headline, "opacity", hO);
    setS(headline, "pointerEvents", hO > .3 ? "" : "none");
    setS(headline, "translate", `0 ${(-30 * (1 - hO)).toFixed(1)}px`);
    setS(outline, "opacity", r3(smooth(seg(t, 4.57, 4.90)) * (1 - smooth(seg(t, 5.80, 6.00)))));
    setS(outline, "transform", `scale(${r3(1 + .07 * seg(t, 4.57, 5.38))})`);

    // Dive (once section 2 is coming in): a compositor scale + a grade in the shader
    const dv = S.q > 0 ? r3(smooth(seg(S.tr, 6.94, 8.30))) : 0;
    setS(fc, "transform", dv ? `scale(${r3(1 + .22 * dv)})` : "");

    // Hidden behind section 2, or scrolled away: no GL work at all
    if (!gl || S.sc > 4.2 * S.vh || S.q >= .995) {
      if (streamWasOn) { sctx.clearRect(0, 0, streamCv.width, streamCv.height); streamWasOn = false; }
      return;
    }
    let src = reduced ? null : frameSource(clamp(Math.round(S.ft * FPS), 0, N - 1));
    if (!src) src = still;
    const W = fc.width, H = fc.height;
    const streamA = S.q > 0 || reduced ? 0 : r3(1 - smooth(seg(S.ft, 1.60, 1.85)));
    let fx = .5, fy = .5;
    if (W < H * .9) { fx = r3(lerp(.345, .5, smooth(seg(S.ft, 1.1, 2.1)))); fy = .62; }

    const key = `${src ? (src.__id ??= Math.random()) : 0}|${W}|${H}|${fx}|${dv}|${streamA}`;
    if (key === drawn) return;
    drawn = key;

    if (!src) { gl.clearColor(.949, .925, .894, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    const sw = src.naturalWidth || src.width, shh = src.naturalHeight || src.height;
    const sc = Math.max(W / sw, H / shh), dw = sw * sc, dh = shh * sc;
    const ox = clamp(W / 2 - fx * dw, W - dw, 0), oy = clamp(H / 2 - fy * dh, H - dh, 0);
    S.vortexShift = (ox + dw / 2 - W / 2) / W;
    gl.viewport(0, 0, W, H);
    gl.uniform4f(uvLoc, -ox / dw, -oy / dh, (W - ox) / dw, (H - oy) / dh);
    if (src !== lastSrc) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      lastSrc = src;
    }

    // Pass 1 (only while the stream shows): transparent, just the top band, copied above the nav
    if (streamA > 0) {
      const band = Math.min(H, Math.round(streamCv.height * W / streamCv.width));
      gl.uniform2f(gradeLoc, 1, 1);
      gl.enable(gl.SCISSOR_TEST); gl.scissor(0, H - band, W, band);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.SCISSOR_TEST);
      sctx.clearRect(0, 0, streamCv.width, streamCv.height);
      sctx.globalAlpha = streamA;
      sctx.drawImage(fc, 0, 0, W, band, 0, 0, streamCv.width, streamCv.height);
      streamWasOn = true;
    } else if (streamWasOn) {
      sctx.clearRect(0, 0, streamCv.width, streamCv.height); streamWasOn = false;
    }
    // Pass 2: on linen, what the page shows
    gl.uniform2f(gradeLoc, 1 - .38 * dv, 1 + .25 * dv);
    gl.clearColor(.949, .925, .894, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  resize();
  return { resize, draw, cache, startIntro, busy: () => decoding.size > 0, dirty: () => (drawn = "") };
})();

// =====================================================================
// Scroll → reel time
// =====================================================================
function updateScroll() {
  // S.vh (CSS 100vh, which can differ from innerHeight on phones) and filmTop are measured on resize only
  S.vw = innerWidth;
  S.sc = scrollY - filmTop;
  S.p = clamp(S.sc / (3 * S.vh));
  S.reel = 3.94 + 3.0 * S.p;
  S.q = clamp((S.sc - 3 * S.vh) / S.vh);
  S.tr = S.q < .3 ? 6.94 + 1.36 * S.q / .3 : 8.30 + .70 * (S.q - .3) / .7;
}

// =====================================================================
// 3. Three.js parts (loaded lazily so the film never waits for them)
// =====================================================================
let ribs = null, ring = null;

async function initThree() {
  const THREE = await import("three");
  const [{ GLTFLoader }, { MeshoptDecoder }, { RoomEnvironment }, { DecalGeometry }] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"),
    import("three/addons/libs/meshopt_decoder.module.js"),
    import("three/addons/environments/RoomEnvironment.js"),
    import("three/addons/geometries/DecalGeometry.js"),
  ]);
  // Downloads start right away; the heavy scene setup waits until the splash is over and the page is idle,
  // so it never competes with the intro animation.
  await splashDonePromise;
  await new Promise((r) => idle(r, 800));
  await document.fonts.load("400 40px Anton").catch(() => {});
  ribs = makeRibs(THREE); request();
  await new Promise((r) => idle(r, 800));
  ring = await makeRing(THREE, GLTFLoader, MeshoptDecoder, RoomEnvironment, DecalGeometry);
  request();
}

// ---------------------------------------------------------------------
// 3D tags: straight spokes flying out of the vortex
// ---------------------------------------------------------------------
function makeRibs(THREE) {
  const cv = $("ribCanvas");
  const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: dprOf() < 1.5, powerPreference: "high-performance" });
  r.setPixelRatio(pr(1.5));
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 1, 20000);
  const BARS = [
    ["TIGER-STRIPE CREMA", 17.7, 113, 226, -400, 42],
    ["SINGLE ORIGIN", 4.0, 239, 370, -350, 36],
    ["NATURAL PROCESS", -170.4, 198, 351, -380, 40],
    ["FRESH 48H", -27.0, 171, 346, -360, 40],
    ["", 154, 199, 370, -250, 9],
    ["", -10, 60, 120, -250, 8],
    ["", 75, 70, 150, -250, 7],
  ];
  const bars = BARS.map(([text, a, rf, rn, dn, w]) => {
    const len = Math.hypot(rn - rf, dn);
    const W = 2048, H = Math.max(24, Math.round(2048 * w / len));
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, "rgba(62,43,31,0)"); g.addColorStop(.03, "rgba(62,43,31,.96)");
    g.addColorStop(.97, "rgba(58,40,29,.96)"); g.addColorStop(1, "rgba(58,40,29,0)");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = "rgba(255,240,220,.10)"; x.fillRect(0, 0, W, Math.max(2, .04 * H));
    if (text) {
      x.font = `400 ${Math.round(.72 * H)}px Anton`;
      if ("letterSpacing" in x) x.letterSpacing = `${Math.round(.03 * H)}px`;
      x.fillStyle = "#EEDFCB"; x.textAlign = "center"; x.textBaseline = "middle";
      const tw = x.measureText(text).width, k = Math.min(1, .9 * W / tw);
      x.save(); x.translate(W / 2, .54 * H); x.scale(k, 1); x.fillText(text, 0, 0); x.restore();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 1, 1, 0]), 2));
    geo.setIndex([0, 1, 2, 1, 3, 2]);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; scene.add(mesh);
    return { a, rf, rn, dn, w, tex, geo };
  });

  const V = THREE.Vector3;
  const A = new V(), B = new V(), D = new V(), Nn = new V(), Wv = new V(), P1 = new V(), P2 = new V(), P3 = new V(), P4 = new V();
  let w0 = 0, h0 = 0, cw = 0, ch = 0, lastKey = "";
  const measure = () => { cw = cv.clientWidth; ch = cv.clientHeight; r.setPixelRatio(pr(1.5)); w0 = 0; lastKey = ""; };
  measure();

  function update() {
    const t = S.q > 0 ? S.tr : S.reel;
    if (!(t > 6.30 && t < 7.30)) { setS(cv, "opacity", 0); return false; }
    const w = cw, h = ch;
    const key = `${r3(t)}|${w}|${h}|${r3(S.vortexShift)}`;
    if (key === lastKey) return false;
    lastKey = key;
    if (w !== w0 || h !== h0) { r.setSize(w, h, false); w0 = w; h0 = h; }
    const portrait = w < .9 * h, SQ = portrait ? .62 : 1;
    cam.fov = portrait ? 50 : 34; cam.aspect = w / h;
    cam.setViewOffset(w, h, -S.vortexShift * w, 0, w, h);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    setS(cv, "opacity", r3(smooth(seg(t, 6.30, 6.42)) * (1 - smooth(seg(t, 6.94, 7.25)))));

    let Z;
    if (t < 6.62) Z = lerp(2600, 1150, eout(seg(t, 6.32, 6.62)));
    else if (t < 6.94) Z = lerp(1150, 700, seg(t, 6.62, 6.94));
    else Z = lerp(700, 380, seg(t, 6.94, 7.30));
    const spin = (t - 6.6) * .35;

    for (const b of bars) {
      const al = b.a * Math.PI / 180 + spin;
      A.set(Math.cos(al) * SQ * b.rf, Math.sin(al) * b.rf, -Z);
      B.set(Math.cos(al) * SQ * b.rn, Math.sin(al) * b.rn, -(Z + b.dn));
      D.subVectors(B, A).normalize();
      Nn.addVectors(A, B).multiplyScalar(-.5).normalize();
      Wv.crossVectors(D, Nn).normalize().multiplyScalar(b.w / 2);
      const pos = b.geo.attributes.position;
      P1.copy(A).add(Wv); P2.copy(A).sub(Wv); P3.copy(B).add(Wv); P4.copy(B).sub(Wv);
      pos.setXYZ(0, P1.x, P1.y, P1.z); pos.setXYZ(1, P2.x, P2.y, P2.z);
      pos.setXYZ(2, P3.x, P3.y, P3.z); pos.setXYZ(3, P4.x, P4.y, P4.z);
      pos.needsUpdate = true;
      // Keep the text reading left-to-right and upright
      const pa = A.clone().project(cam), pb = B.clone().project(cam);
      const pu = P1.clone().project(cam), pd = P2.clone().project(cam);
      const flipU = pb.x < pa.x, flipV = pu.y < pd.y;
      b.tex.repeat.set(flipU ? -1 : 1, flipV ? -1 : 1);
      b.tex.offset.set(flipU ? 1 : 0, flipV ? 1 : 0);
    }
    r.render(scene, cam);
    return false;
  }
  idle(() => { try { r.setSize(cw, ch, false); w0 = cw; h0 = ch; r.compile(scene, cam); r.render(scene, cam); } catch {} }, 2500);
  return { update, resize: measure };
}

// ---------------------------------------------------------------------
// Section 2: ring carousel
// ---------------------------------------------------------------------
const PRODUCTS = [
  { name: "Cerrado", notes: "Cerrado · Cocoa / Hazelnut", bag: "#4A3427", label: "#C9A27E", ink: "#F2E6D6", labelInk: "#2F2219",
    origin: "Brazil", process: "Natural", alt: "1,100 m", roast: 4, price: 16,
    desc: "Round and chocolatey. Built for milk, and for the first espresso of the morning." },
  { name: "Sidamo", notes: "Sidamo · Peach / Jasmine", bag: "#6B4A35", label: "#A8613A", ink: "#F2E4D2", labelInk: "#F6EADB",
    origin: "Ethiopia", process: "Natural", alt: "1,950 m", roast: 2, price: 19,
    desc: "Ripe stone fruit with a jasmine finish. Lovely as a slow pour-over." },
  { name: "Antioquia", notes: "Antioquia · Toffee", bag: "#EDE3D3", label: "#5C5B42", ink: "#2F2219", labelInk: "#EFE7DA",
    origin: "Colombia", process: "Washed", alt: "1,700 m", roast: 3, price: 18,
    desc: "Toffee sweetness, clean and balanced. Our everyday house coffee." },
  { name: "Huila", notes: "Huila · Caramel", bag: "#D9C6B2", label: "#9A5A35", ink: "#2F2219", labelInk: "#F3E6D6",
    origin: "Colombia", process: "Washed", alt: "1,650 m", roast: 3, price: 17,
    desc: "Soft caramel and red apple. Forgiving in any brewer you own." },
  { name: "Tarrazú", notes: "Tarrazú · Honey / Citrus", bag: "#B9946F", label: "#4F3424", ink: "#2F2219", labelInk: "#F2E4D2",
    origin: "Costa Rica", process: "Honey", alt: "1,600 m", roast: 2, price: 20,
    desc: "A honeyed body with a bright citrus lift. Sweet even as it cools." },
  { name: "Yirgacheffe", notes: "Yirgacheffe · Bergamot", bag: "#E3D3BF", label: "#7A4B30", ink: "#2F2219", labelInk: "#F3E6D6",
    origin: "Ethiopia", process: "Washed", alt: "2,000 m", roast: 1, price: 21,
    desc: "Tea-like and floral, with bergamot on the finish. Best as filter." },
];
const flavours = (p) => p.notes.split(" · ")[1].split(" / ");

async function makeRing(THREE, GLTFLoader, MeshoptDecoder, RoomEnvironment, DecalGeometry) {
  const ringEl = $("products"), cv = $("ringCanvas");
  const R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: dprOf() < 1.5 && !LOW_TIER, powerPreference: "high-performance" });
  R.setPixelRatio(pr(1.75));
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = .62;
  R.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(R);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .9;
  const key = new THREE.DirectionalLight(0xfff3e4, 1.6); key.position.set(-300, 600, 700); scene.add(key);
  const cam = new THREE.PerspectiveCamera(24, 1, 1, 30000);
  const carousel = new THREE.Group(); scene.add(carousel);

  // ---- models from the embedded base64 ----
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const buf = (id) => Uint8Array.from(atob($(id).textContent.trim()), (c) => c.charCodeAt(0)).buffer;
  const [bagG, cupG] = await Promise.all([loader.parseAsync(buf("glb-bag"), ""), loader.parseAsync(buf("glb-cup"), "")]);
  await Promise.all([document.fonts.load("800 132px Fraunces"), document.fonts.load("600 34px Manrope")]).catch(() => {});

  // A model stood on its base at the origin, scaled to a height
  function proto(g, height) {
    let mesh = null; g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.scene), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const s = height / size.y;
    const M = new THREE.Matrix4().makeTranslation(-c.x * s, -box.min.y * s, -c.z * s)
      .multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(mesh.matrixWorld);
    return { geo: mesh.geometry, mat: mesh.material, M, w: size.x * s, h: height, d: size.z * s };
  }
  const bagP = proto(bagG, 470), cupP = proto(cupG, 118);
  const placed = (p, mat) => { const m = new THREE.Mesh(p.geo, mat); m.matrixAutoUpdate = false; m.matrix.copy(p.M); return m; };

  // Decal geometry, built once on the proto bag (front face = +z)
  const tmp = placed(bagP, bagP.mat); tmp.updateMatrixWorld(true);
  const decalGeo = new DecalGeometry(tmp, new THREE.Vector3(0, .345 * bagP.h, bagP.d / 2), new THREE.Euler(0, 0, 0),
    new THREE.Vector3(.78 * bagP.w, .52 * bagP.h, 1.4 * bagP.d));

  function labelTexture(p) {
    const c = document.createElement("canvas"); c.width = 512; c.height = 600;
    const x = c.getContext("2d");
    x.fillStyle = p.ink; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = '800 132px Fraunces, Georgia, serif';
    x.fillText("OAT &", 256, 150); x.fillText("EMBER", 256, 262);
    x.fillStyle = p.label; x.beginPath(); x.roundRect(60, 372, 392, 158, 10); x.fill();
    const [l1, l2 = ""] = p.notes.split(" / ");
    x.fillStyle = p.labelInk; x.textAlign = "left"; x.textBaseline = "alphabetic"; x.font = '600 34px Manrope, sans-serif';
    const fit = (s, y) => { const k = Math.min(1, 300 / x.measureText(s).width); x.save(); x.translate(86, y); x.scale(k, 1); x.fillText(s, 0, 0); x.restore(); };
    fit(l1, 372 + 64); if (l2) fit(l2, 372 + 110);
    x.strokeStyle = p.labelInk; x.lineWidth = 3;
    x.beginPath(); x.arc(394, 451, 32, 0, TAU); x.stroke();
    x.beginPath(); x.arc(394, 451, 15, .4, 1.7 * Math.PI); x.stroke();
    p.labelURL = c.toDataURL("image/png");
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  const fade = (m) => { m.transparent = true; return m; };
  const items = PRODUCTS.map((p) => {
    const g = new THREE.Group();
    const bagMat = fade(bagP.mat.clone());
    bagMat.color = new THREE.Color(p.bag).multiplyScalar(1.12); bagMat.roughness = .78;
    const decalMat = fade(new THREE.MeshStandardMaterial({ map: labelTexture(p), roughness: .8, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false }));
    g.add(placed(bagP, bagMat));
    const decal = new THREE.Mesh(decalGeo, decalMat); decal.renderOrder = 1; g.add(decal);
    const cups = (list) => {
      const grp = new THREE.Group(); const mats = [];
      for (const [x, z, s, ry] of list) {
        const holder = new THREE.Group(); holder.position.set(x, 0, z); holder.scale.setScalar(s); holder.rotation.y = ry;
        const m = fade(cupP.mat.clone()); mats.push(m); holder.add(placed(cupP, m)); grp.add(holder);
      }
      g.add(grp); return { grp, mats };
    };
    const pair = cups([[60, 330, 1.0, .3], [225, 270, 1.04, -.15]]);
    const single = cups([[30, 250, 1.06, -.5]]);
    carousel.add(g);
    return { g, mats: [bagMat, decalMat], pair, single };
  });

  // ---- glowing orbit line ----
  const pts = [[-1000, 72, -600], [-720, 64, -320], [-440, 42, -100], [-235, 56, 10]].map((a) => new THREE.Vector3(...a));
  const eM = new THREE.Matrix4().compose(new THREE.Vector3(-30, -112, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(.98, 0, -.20)), new THREE.Vector3(1, 1, 1));
  for (let a = -.62 * Math.PI; a >= -2.56 * Math.PI - 1e-6; a -= .1) pts.push(new THREE.Vector3(285 * Math.cos(a), 0, 200 * Math.sin(a)).applyMatrix4(eM));
  [[250, 34, -30], [430, -22, -130], [660, -120, -390], [960, -200, -640]].forEach((a) => pts.push(new THREE.Vector3(...a)));
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const lineU = { lo: { value: 0 }, hi: { value: 0 }, uTime: { value: 0 } };
  const lines = [[2.4, "#FFF7EC", 1], [6, "#F4BE86", .45], [13, "#E9A867", .16]].map(([rad, col, op]) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...lineU, col: { value: new THREE.Color(col) }, op: { value: op } },
      transparent: true, depthWrite: false, toneMapped: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        uniform float lo, hi, uTime, op; uniform vec3 col; varying vec2 vUv;
        void main(){
          float u = vUv.x;
          float vis = smoothstep(lo, lo + .02, u) * (1. - smoothstep(hi - .004, hi, u));
          float ends = smoothstep(0., .07, u) * (1. - smoothstep(.9, 1., u));
          float flow = .62 + .38 * pow(.5 + .5 * sin((3. * u - .32 * uTime) * 6.2831853), 5.);
          float head = hi < .999 ? exp(-pow((hi - u) * 70., 2.)) * step(lo, u) : 0.;
          float a = op * (vis * ends * flow + 1.6 * head);
          gl_FragColor = vec4(col + .4 * head, clamp(a, 0., 1.));
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, LOW_TIER ? 320 : 480, rad, rad > 5 ? 6 : 8, false), mat);
    m.renderOrder = 3; scene.add(m);
    return { mat, op };
  });

  // ---- labels, pager, CTA, beans ----
  const arcs = $("arcs"), arcL = $("arcL"), arcR = $("arcR");
  const tL1 = $("tL1"), tL2 = $("tL2"), tR1 = $("tR1"), tR2 = $("tR2");
  const pager = $("pager"), cta = $("cta"), pinfo = $("pinfo");
  cta.addEventListener("click", (e) => { e.preventDefault(); UI.openProduct(active, cta); });
  PRODUCTS.forEach((p, i) => {
    const b = document.createElement("button"); b.type = "button"; b.setAttribute("aria-label", p.name);
    b.append(document.createElement("i"));
    b.addEventListener("click", () => goTo(i));
    pager.append(b);
  });
  const beans = [
    [".b1", 310, 122, 76, [71, 120, 186, 168], 0],
    [".b2", 962, 170, 64, [2333, 898, 246, 184], 0],
    [".b3", 900, 612, 138, [71, 120, 186, 168], 5],
  ].map(([sel, x, y, w, crop, blur]) => ({ el: ringEl.querySelector(sel), x, y, w, crop, blur }));
  const beanURL = `url("${wrapImg(POUR_URL, 2688)}")`;

  let active = 2, RU = 1, OX = 0, OY = 0, small = false, rx = 720;
  const base = -266, rz = 1190;

  let cw = 1, ch = 1, needs = true, lastRender = 0, stateKey = "";
  function layout() {
    const w = ringEl.clientWidth, h = ringEl.clientHeight;
    cw = w; ch = h; needs = true;
    R.setPixelRatio(pr(1.75));
    small = smallMQ.matches;
    if (!small) { RU = Math.min(w / 1440, h / 728); OX = (w - 1440 * RU) / 2; OY = (h - 728 * RU) / 2; }
    else {
      RU = Math.min(w / 620, h / 960); OX = (w - 1440 * RU) / 2;
      const lb = nav.querySelector(".links").getBoundingClientRect().bottom;
      OY = Math.max(h / 2 - 440 * RU, lb + 14 - 52 * RU);
    }
    rx = small ? 520 : 720;
    R.setSize(w, h, false);
    const d = (h / RU / 2) / Math.tan(12 * Math.PI / 180);
    const fcx = (w / 2 - OX) / RU - 720, fcy = 364 - (h / 2 - OY) / RU;
    cam.aspect = w / h; cam.position.set(fcx, fcy + 40, d); cam.lookAt(fcx, fcy, 0); cam.updateProjectionMatrix();
    ringEl.style.setProperty("--r", RU + "px"); ringEl.style.setProperty("--ox", OX + "px"); ringEl.style.setProperty("--oy", OY + "px");
    arcs.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const P = (x, y) => `${x * RU + OX},${y * RU + OY}`;
    if (!small) {
      arcL.setAttribute("d", `M${P(394, 352)} Q${P(484, 288)} ${P(612, 278)}`);
      arcR.setAttribute("d", `M${P(892, 306)} Q${P(1012, 310)} ${P(1106, 398)}`);
    } else {
      arcL.setAttribute("d", `M${P(440, 150)} Q${P(530, 92)} ${P(700, 84)}`);
      arcR.setAttribute("d", `M${P(745, 84)} Q${P(905, 92)} ${P(1010, 150)}`);
    }
    const fs = small ? 25 * RU : Math.max(12, 23 * RU);
    arcs.style.fontSize = fs + "px";
    tL1.setAttribute("dy", -12 * RU); tL2.setAttribute("dy", 14 * RU); tL2.firstChild.setAttribute("startOffset", 46 * RU);
    tR1.setAttribute("dy", -10 * RU); tR2.setAttribute("dy", 16 * RU); tR2.firstChild.setAttribute("startOffset", 40 * RU);
    for (const b of beans) {
      const k = b.w / b.crop[2] * RU;
      Object.assign(b.el.style, {
        left: OX + b.x * RU + "px", top: OY + b.y * RU + "px",
        width: b.w * RU + "px", height: b.crop[3] * k + "px",
        backgroundImage: beanURL, backgroundSize: `${2688 * k}px auto`,
        backgroundPosition: `${-b.crop[0] * k}px ${-b.crop[1] * k}px`,
        filter: b.blur ? `blur(${b.blur * RU}px)` : "",
      });
    }
  }

  function setLabels() {
    const prev = PRODUCTS[(active + 5) % 6].notes.split(" / "), next = PRODUCTS[(active + 1) % 6].notes.split(" / ");
    tL1.firstChild.textContent = prev[0]; tL2.firstChild.textContent = prev[1] || "";
    tR1.firstChild.textContent = next[0]; tR2.firstChild.textContent = next[1] || "";
    [...pager.children].forEach((b, i) => b.setAttribute("aria-current", i === active));
    const p = PRODUCTS[active];
    $("pIdx").textContent = `No. ${String(active + 1).padStart(2, "0")} of 06`;
    $("pName").textContent = p.name;
    $("pMeta").innerHTML = `${p.origin} · ${p.process} · ${flavours(p).join(", ")} · <b>from $${p.price}</b>`;
  }
  layout(); setLabels();

  // ---- landing + switching state ----
  let L = 0, lineTime = 0, sw = null, queued = null;
  const LEND = 1.53;
  const norm = (deg) => ((deg % 360) + 540) % 360 - 180;

  function go(step) {
    if (sw) { queued = step; return; }
    const to = (active + step + 6) % 6;
    if (reduced) { active = to; setLabels(); request(); return; }
    sw = { from: -active * 60, to: -(active + step) * 60, t0: performance.now(), dur: 600 * Math.abs(step) ** .5, next: to, swapped: false, dir: Math.sign(step) };
    request();
  }
  function goTo(i) { let d = i - active; if (d > 3) d -= 6; if (d < -3) d += 6; if (d) go(d); }

  // Drag / click / keys (the wheel always scrolls the page)
  let drag = null;
  cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, used: false, moved: false }; });
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 8) drag.moved = true;
    if (!drag.used && Math.abs(dx) > 60) { drag.used = true; go(dx < 0 ? 1 : -1); }
  });
  addEventListener("pointerup", (e) => {
    if (drag && !drag.moved && e.target === cv) {
      const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (x < 1 / 3) go(-1); else if (x > 2 / 3) go(1);
      else if (L >= LEND * .8) UI.openProduct(active, cta);
    }
    drag = null;
  });
  addEventListener("keydown", (e) => {
    if (S.q < .995 || S.sc > 4.5 * S.vh || UI.isOpen() || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1);
  });

  const STAGE0 = new THREE.Color("#D9CEC1"), STAGE1 = new THREE.Color("#F2ECE4"), stageC = new THREE.Color();
  const V = new THREE.Vector3();

  function update(dt, now) {
    const q = S.q, tr = S.tr;
    if (S.sc > 5 * S.vh + 20) return 0; // scrolled fully past
    const near = q > .28;
    if (!near && L === 0) { ringEl.classList.remove("live"); setS(ringEl, "clipPath", "circle(0px at 50% 50%)"); return 0; }
    let more = false;

    // Landing time
    if (reduced) L = q > .5 ? LEND : 0;
    else {
      const dir = q >= .995 ? 1 : -4.12;
      const L2 = clamp(L + dt * dir, 0, LEND);
      if (L2 !== L) more = true;
      L = L2;
    }
    const spin = eio(seg(L, 0, .60));
    const labels = smooth(seg(L, .40, .70));
    const navV = smooth(seg(L, .60, .80));
    const ctaLine = smooth(seg(L, .70, .83));
    const warm = eio(seg(L, 1.17, 1.53));
    S.landNav = navV;

    // Switch animation
    let offset = -active * 60 - 60 * (1 - spin), swK = -1, extraYaw = Math.sin(Math.PI * spin) * Math.PI / 2;
    let lo = 0, hi = L > 0 ? lerp(.3, 1, eio(seg(L, 0, .55))) : .3 * smooth(seg(tr, 8.70, 9.0));
    let labelFade = 1;
    if (sw) {
      const k = clamp((now - sw.t0) / sw.dur);
      swK = k;
      offset = lerp(sw.from, sw.to, eio(k));
      if (k >= .45 && !sw.swapped) { sw.swapped = true; active = sw.next; setLabels(); }
      labelFade = k < .45 ? 1 - smooth(k / .3) : smooth((k - .55) / .3);
      if (k < .45) { lo = eio(k / .45); hi = 1; } else { lo = 0; hi = eio((k - .45) / .55); }
      extraYaw = Math.sin(Math.PI * k) * Math.PI / 2 * sw.dir;
      more = true;
      if (k >= 1) {
        sw = null;
        if (queued !== null) { const s = queued; queued = null; go(s); }
      }
    }
    if (reduced) { lo = 0; hi = 1; }

    // Bags around the ring
    carousel.position.y = -560 * (1 - eout(seg(tr, 8.30, 8.66)));
    items.forEach((it, k) => {
      const th = norm(k * 60 + offset) * Math.PI / 180;
      it.g.position.set(rx * Math.sin(th), base, rz * (Math.cos(th) - 1));
      const centre = 1 - smooth((Math.abs(th) - .35) / .5), side = 1 - centre;
      it.g.rotation.y = -th * .22 + extraYaw * centre * (swK >= 0 ? 1 : Math.sign(th || 1));
      const vis = smooth((Math.cos(th) + .35) / .55);
      it.g.visible = vis > .002;
      for (const m of it.mats) m.opacity = vis;
      const pairO = vis * side * (th < 0 ? 1 : 0), singleO = vis * side * (th > 0 ? 1 : 0);
      it.pair.grp.visible = pairO > .01; it.pair.mats.forEach((m) => (m.opacity = pairO));
      it.single.grp.visible = singleO > .01; it.single.mats.forEach((m) => (m.opacity = singleO));
    });

    // Line
    lineU.lo.value = lo; lineU.hi.value = hi;
    for (const l of lines) l.mat.uniforms.op.value = l.op * lerp(.7, 1, warm);

    // Stage warm-up, labels, pager, CTA, beans
    stageC.copy(STAGE0).lerp(STAGE1, warm);
    setS(ringEl, "background", "#" + stageC.getHexString());
    R.toneMappingExposure = lerp(.62, 1, warm);
    const lab = r3(labels * labelFade);
    setS(arcs, "opacity", lab);
    setS(pinfo, "opacity", lab);
    setS(pinfo, "translate", `-50% ${((1 - labels) * 14 + (1 - labelFade) * 8).toFixed(1)}px`);
    setS(pager, "opacity", r3(labels));
    setS(pager, "visibility", labels > .01 ? "visible" : "hidden");
    setS(cta, "opacity", r3(ctaLine));
    setS(cta, "visibility", ctaLine > .01 ? "visible" : "hidden");
    setS(ringEl, "--fill", warm.toFixed(3));
    const bo = r3(lerp(.55, 1, warm));
    for (const b of beans) setS(b.el, "opacity", bo);

    // Circle reveal centred on the centre bag
    const w = cw, h = ch;
    V.set(0, base + 235 + carousel.position.y, 0).project(cam);
    const ccx = (V.x * .5 + .5) * w, ccy = (-V.y * .5 + .5) * h;
    const full = Math.hypot(w, h) / 2 + 40;
    const rad = Math.max(0, knots([[8.30, 0], [8.38, .09 * w], [8.50, .12 * w], [8.62, .20 * w], [8.74, .32 * w], [8.86, .45 * w], [9.00, full]], tr));
    let clip;
    if (reduced) clip = q > .5 ? "none" : "circle(0px at 50% 50%)";
    else clip = q >= .995 ? "none" : `circle(${rad.toFixed(1)}px at ${ccx.toFixed(1)}px ${ccy.toFixed(1)}px)`;
    setS(ringEl, "clipPath", clip);
    const live = clip === "none" || rad > 10;
    if (live !== ringEl.__live) { ringEl.__live = live; ringEl.classList.toggle("live", live); }

    // Render only when something changed; the idle line pulse runs at ~30 fps,
    // and pauses while a drawer/modal covers the page or the tab is hidden.
    const key = `${r3(q)}|${r3(tr)}|${r3(L)}|${r3(swK)}|${active}`;
    const changed = needs || key !== stateKey;
    stateKey = key; needs = false;
    const visible = clip === "none" || rad > 0;
    const pulse = !reduced && visible && !UI.isOpen() && !document.hidden;
    if (changed || (pulse && now - lastRender >= 33)) {
      lineTime += Math.min(.1, (now - (lastRender || now)) / 1000);
      lineU.uTime.value = lineTime;
      R.render(scene, cam);
      lastRender = now;
    }
    if (more) return 1;
    return pulse ? 2 : 0;
  }

  // Compile shaders and upload textures while the visitor is still reading the hero,
  // so the dive into this section doesn't hitch. The section is clipped to nothing, so it's invisible.
  idle(() => { try { R.compile(scene, cam); R.render(scene, cam); needs = true; } catch {} }, 2500);

  return { update, layout, goTo, get active() { return active; } };
}

// =====================================================================
// 4. Chapter scrolling: one wheel notch / swipe / key = one chapter,
//    with an eased glide that plays the film in between.
// =====================================================================
const roastEl = $("roastery"), aboutEl = $("about");
const CHAPTERS = ["Pour", "Crema", "Spiral", "Collection", "Roastery", "About"];
const NAV_OF_CHAPTER = [0, 1, 1, 2, 3, 4];

// Measured once and on resize, never per frame (reading layout every frame forces reflows).
let stopsCache = null;
function stops() {
  if (!stopsCache) {
    const vh = stageEl.offsetHeight || innerHeight, max = document.documentElement.scrollHeight - innerHeight;
    stopsCache = [0, 1.06 * vh, 2.76 * vh, 4 * vh, Math.min(roastEl.offsetTop, max), Math.min(aboutEl.offsetTop, max)];
  }
  return stopsCache;
}
new ResizeObserver(() => { stopsCache = null; S.vh = stageEl.offsetHeight || innerHeight; filmTop = filmEl.offsetTop; request(); }).observe(document.body);
let glide = null, lockUntil = 0;
function glideTo(y) {
  y = Math.max(0, Math.round(y));
  const y0 = scrollY, dist = Math.abs(y - y0);
  if (dist < 2) return;
  if (reduced) { scrollTo(0, y); return; }
  const dur = clamp(650 + 430 * Math.sqrt(dist / innerHeight), 800, 1900);
  glide = { y0, y, t0: performance.now(), dur };
  const step = (now) => {
    if (!glide) return;
    const k = clamp((now - glide.t0) / glide.dur);
    scrollTo(0, glide.y0 + (glide.y - glide.y0) * eio(k));
    if (k < 1) requestAnimationFrame(step);
    else { glide = null; lockUntil = performance.now() + 420; }
  };
  requestAnimationFrame(step);
}
const goChapter = (i) => glideTo(stops()[clamp(i, 0, 5)]);
function chapterNow() {
  const s = stops(), y = scrollY + innerHeight * .35;
  let i = 0; s.forEach((v, k) => { if (y >= v) i = k; });
  return i;
}
// Above the roastery the page moves in chapters; below it, scrolling is normal.
const snapZone = (dir) => { const rt = stops()[4]; return dir > 0 ? scrollY < rt - 8 : scrollY <= rt + 8; };
function stepChapter(dir) {
  const s = stops(), y = scrollY;
  let target = null;
  if (dir > 0) target = s.find((v) => v > y + 8);
  else for (let k = s.length - 1; k >= 0; k--) if (s[k] < y - 8) { target = s[k]; break; }
  if (target != null) glideTo(target);
}

let wheelAcc = 0, wheelT = 0;
addEventListener("wheel", (e) => {
  if (e.ctrlKey) return;
  if ($("splash")) { e.preventDefault(); return; }
  if (UI.isOpen()) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  const dir = Math.sign(e.deltaY);
  if (!dir) return;
  if (!glide && !snapZone(dir)) return;
  e.preventDefault();
  const now = performance.now();
  if (glide || now < lockUntil) return;
  if (now - wheelT > 250) wheelAcc = 0;
  wheelT = now;
  wheelAcc += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
  if (Math.abs(wheelAcc) < 22) return;
  wheelAcc = 0;
  stepChapter(dir);
}, { passive: false });

// If scrolling ever stops between chapters (scrollbar drag, a missed event), settle on the nearest one.
addEventListener("scrollend", () => {
  if (glide || touch || UI.isOpen() || $("splash")) return;
  const s = stops(), y = scrollY;
  if (y >= s[4] - 8) return;
  let best = s[0]; for (const v of s) if (Math.abs(v - y) < Math.abs(best - y)) best = v;
  if (Math.abs(best - y) > 4) glideTo(best);
});

let touch = null;
addEventListener("touchstart", (e) => {
  touch = e.touches.length === 1 && !UI.isOpen() ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dir: 0 } : null;
}, { passive: true });
addEventListener("touchmove", (e) => {
  if (!touch) return;
  const dx = e.touches[0].clientX - touch.x, dy = e.touches[0].clientY - touch.y;
  if (!touch.dir) {
    if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) { touch = null; return; }
    if (Math.abs(dy) > 2) touch.dir = dy < 0 ? 1 : -1;
  }
  const inZone = touch.dir ? snapZone(touch.dir) : scrollY < stops()[4] - 8;
  if (glide || inZone) e.preventDefault();
}, { passive: false });
addEventListener("touchend", (e) => {
  if (!touch) return;
  const t = touch; touch = null;
  const dy = e.changedTouches[0].clientY - t.y;
  if (!t.dir || Math.abs(dy) < 34 || glide || performance.now() < lockUntil) return;
  if (snapZone(t.dir)) stepChapter(t.dir);
});

addEventListener("keydown", (e) => {
  if (UI.isOpen() || e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = document.activeElement?.tagName;
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  let dir = 0;
  if (e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey && tag !== "BUTTON" && tag !== "A")) dir = 1;
  else if (e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) dir = -1;
  else if (e.key === "Home") { e.preventDefault(); goChapter(0); return; }
  if (!dir || !snapZone(dir)) return;
  e.preventDefault();
  if (glide || performance.now() < lockUntil) return;
  stepChapter(dir);
});

// Rail + every [data-go] link
const rail = $("rail");
CHAPTERS.forEach((name, i) => {
  const b = document.createElement("button");
  b.type = "button"; b.dataset.go = i; b.setAttribute("aria-label", name);
  b.innerHTML = `<i></i><span>${name}</span>`;
  rail.append(b);
});
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-go]");
  if (a) { e.preventDefault(); UI.close(true); goChapter(+a.dataset.go); return; }
  const o = e.target.closest("[data-open]");
  if (o) { e.preventDefault(); UI.openNamed(o.dataset.open, o); }
});
const navLinks = [...document.querySelectorAll(".links a")];
const hintEl = $("hint");
let lastChapter = -1, lastY = 0;
function updateChrome() {
  const ch = chapterNow();
  if (ch !== lastChapter) {
    lastChapter = ch;
    [...rail.children].forEach((b, i) => b.setAttribute("aria-current", i === ch));
    navLinks.forEach((a, i) => { const on = i === NAV_OF_CHAPTER[ch]; a.classList.toggle("active", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
  }
  const past = S.sc > 4 * S.vh + 60;
  let hide = nav.__hide || false;
  if (past && !glide) {
    if (scrollY > lastY + 3) hide = true;
    else if (scrollY < lastY - 3) hide = false;
  } else if (!past) hide = false;
  if (past !== nav.__solid) { nav.__solid = past; nav.classList.toggle("solid", past); }
  if (hide !== nav.__hide) { nav.__hide = hide; nav.classList.toggle("hide", hide); }
  lastY = scrollY;
  const ho = r3(1 - smooth(seg(S.sc, 0, 80)));
  setS(hintEl, "opacity", S.entered ? ho : 0);
  setS(hintEl, "pointerEvents", ho > .5 ? "" : "none");
}

// =====================================================================
// 5. UI: layers (drawers, modal, search, popover), cart, toast
// =====================================================================
const toast = (() => {
  const el = $("toast"), txt = el.querySelector("span");
  let t = 0;
  return (msg) => {
    txt.textContent = msg; el.classList.add("on");
    clearTimeout(t); t = setTimeout(() => el.classList.remove("on"), 3000);
  };
})();
const money = (n) => "$" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "");
const SIZES = [["250 g", 1], ["1 kg", 3.4]];
const GRINDS = ["Whole bean", "Espresso", "Filter", "French press"];
const FREE_SHIP = 50;
const ARROW = '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>';

const UI = (() => {
  const scrim = $("scrim");
  let cur = null, opener = null;
  const focusables = (el) => [...el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((x) => !x.disabled && x.getClientRects().length);

  function open(el, from, opts = {}) {
    if (cur === el) { close(); return; }
    if (cur) close(true);
    cur = el; opener = from || document.activeElement;
    el.inert = false; el.removeAttribute("aria-hidden"); el.classList.add("open");
    scrim.classList.toggle("clear", !!opts.clear); scrim.classList.add("on");
    if (!opts.clear) document.documentElement.classList.add("locked");
    if (from?.hasAttribute?.("aria-expanded")) from.setAttribute("aria-expanded", "true");
    if (!reduced) {
      el.querySelectorAll("[data-stagger] > *").forEach((c, i) => c.animate(
        [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }],
        { duration: 700, delay: 140 + i * 45, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }));
    }
    setTimeout(() => (el.querySelector("[autofocus]") || focusables(el)[0])?.focus({ preventScroll: true }), 80);
  }
  function close(quick) {
    if (!cur) return;
    const el = cur; cur = null;
    el.classList.remove("open"); el.inert = true; el.setAttribute("aria-hidden", "true");
    scrim.classList.remove("on");
    document.documentElement.classList.remove("locked");
    if (opener?.hasAttribute?.("aria-expanded")) opener.setAttribute("aria-expanded", "false");
    if (!quick) opener?.focus?.({ preventScroll: true });
  }
  scrim.addEventListener("click", () => close());
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => close()));
  addEventListener("keydown", (e) => {
    if (!cur) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") {
      const f = focusables(cur); if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });

  // ---- cart state ----
  const KEY = "oat-ember-cart-v1";
  let items = [];
  try { items = JSON.parse(localStorage.getItem(KEY) || "[]").filter((it) => PRODUCTS[it.i]); } catch { items = []; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {} };
  const unit = (it) => Math.round(PRODUCTS[it.i].price * SIZES[it.size][1]);
  const count = () => items.reduce((a, b) => a + b.qty, 0);
  const total = () => items.reduce((a, b) => a + unit(b) * b.qty, 0);
  function badge(bump) {
    const b = $("cartBadge"), n = count();
    b.textContent = n; b.classList.toggle("on", n > 0);
    $("cartBtn").setAttribute("aria-label", n ? `Your bag, ${n} item${n > 1 ? "s" : ""}` : "Your bag");
    if (bump && !reduced) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
  }
  const bagArt = (p, cls) => `<div class="${cls}" style="background:${p.bag}">${p.labelURL ? `<img src="${p.labelURL}" alt="">` : ""}</div>`;
  function renderCart() {
    const body = $("cartBody"), foot = $("cartFoot");
    if (!items.length) {
      body.innerHTML = `<div class="empty"><p class="eyebrow">Nothing here yet</p><h3 class="h2">Your bag is empty</h3>
        <p>Six single origins are waiting in the collection.</p>
        <button class="btn btn-dark" type="button" data-go="3">Browse coffees ${ARROW}</button></div>`;
      foot.hidden = true; return;
    }
    foot.hidden = false;
    const t = total(), left = Math.max(0, FREE_SHIP - t);
    body.innerHTML = `
      <div class="ship">${left ? `Add <b>${money(left)}</b> more for free shipping` : "<b>Free shipping</b> unlocked"}
        <div class="bar"><i style="width:${Math.min(100, t / FREE_SHIP * 100)}%"></i></div></div>
      <ul class="cart-list">${items.map((it, k) => { const p = PRODUCTS[it.i]; return `
        <li>${bagArt(p, "sw")}
          <div><h3>${p.name}</h3><p>${SIZES[it.size][0]} · ${GRINDS[it.grind]}</p>
            <div class="qty sm" role="group" aria-label="Quantity of ${p.name}">
              <button type="button" data-q="${k}" data-d="-1" aria-label="Fewer">−</button><output>${it.qty}</output><button type="button" data-q="${k}" data-d="1" aria-label="More">+</button></div></div>
          <div class="right">${money(unit(it) * it.qty)}<button class="linkbtn" type="button" data-rm="${k}">Remove</button></div>
        </li>`; }).join("")}</ul>
      <div class="sum"><span>Subtotal</span><b>${money(t)}</b></div>`;
  }
  $("cartBody").addEventListener("click", (e) => {
    const q = e.target.closest("[data-q]"), rm = e.target.closest("[data-rm]");
    if (q) { const it = items[+q.dataset.q]; it.qty = clamp(it.qty + +q.dataset.d, 0, 20); if (!it.qty) items.splice(+q.dataset.q, 1); }
    else if (rm) items.splice(+rm.dataset.rm, 1);
    else return;
    save(); renderCart(); badge();
    focusables($("cartDrawer"))[0]?.focus({ preventScroll: true });
  });
  $("checkoutBtn").addEventListener("click", () => toast("Demo store: checkout isn't connected yet."));

  // ---- product drawer ----
  let pd = { i: 0, size: 0, grind: 0, qty: 1 };
  const addBtn = $("addBtn");
  const priceNow = () => Math.round(PRODUCTS[pd.i].price * SIZES[pd.size][1]) * pd.qty;
  const setAddLabel = () => { addBtn.classList.remove("added"); addBtn.innerHTML = `Add to bag · ${money(priceNow())}`; };
  function segControl(el, list, key) {
    el.innerHTML = "";
    list.forEach((label, k) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = Array.isArray(label) ? label[0] : label;
      b.setAttribute("aria-pressed", k === pd[key]);
      b.addEventListener("click", () => {
        pd[key] = k; [...el.children].forEach((x, j) => x.setAttribute("aria-pressed", j === k)); setAddLabel();
      });
      el.append(b);
    });
  }
  function openProduct(i, from) {
    const p = PRODUCTS[i];
    pd = { i, size: 0, grind: 0, qty: 1 };
    $("pdEyebrow").textContent = `No. ${String(i + 1).padStart(2, "0")} · ${p.origin}`;
    $("pdName").textContent = p.name;
    $("pdDesc").textContent = p.desc;
    $("pdVisual").style.background = `radial-gradient(120% 90% at 50% 100%, ${p.label}55, transparent 70%), rgba(47,34,25,.06)`;
    $("pdBag").style.background = p.bag;
    const img = $("pdLabel");
    if (p.labelURL) { img.src = p.labelURL; img.hidden = false; } else img.hidden = true;
    $("pdNotes").innerHTML = flavours(p).map((f) => `<li>${f}</li>`).join("");
    $("pdSpecs").innerHTML = `
      <div><dt>Origin</dt><dd>${p.notes.split(" · ")[0]}, ${p.origin}</dd></div>
      <div><dt>Process</dt><dd>${p.process}</dd></div>
      <div><dt>Altitude</dt><dd>${p.alt}</dd></div>
      <div><dt>Roast</dt><dd><span class="sr">${p.roast} of 5</span><span class="roast" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => `<i class="${n <= p.roast ? "on" : ""}"></i>`).join("")}</span></dd></div>`;
    segControl($("pdSize"), SIZES, "size");
    segControl($("pdGrind"), GRINDS, "grind");
    $("qOut").textContent = 1;
    setAddLabel();
    open($("productDrawer"), from);
  }
  $("qMinus").addEventListener("click", () => { pd.qty = Math.max(1, pd.qty - 1); $("qOut").textContent = pd.qty; setAddLabel(); });
  $("qPlus").addEventListener("click", () => { pd.qty = Math.min(20, pd.qty + 1); $("qOut").textContent = pd.qty; setAddLabel(); });
  addBtn.addEventListener("click", () => {
    const same = items.find((it) => it.i === pd.i && it.size === pd.size && it.grind === pd.grind);
    if (same) same.qty = Math.min(20, same.qty + pd.qty); else items.push({ i: pd.i, size: pd.size, grind: pd.grind, qty: pd.qty });
    save(); renderCart(); badge(true);
    addBtn.classList.add("added");
    addBtn.innerHTML = `Added ${CHECK}`;
    if (!reduced) addBtn.animate([{ scale: .96 }, { scale: 1.03 }, { scale: 1 }], { duration: 450, easing: "cubic-bezier(.16,1,.3,1)" });
    toast(`${PRODUCTS[pd.i].name} · ${SIZES[pd.size][0]} added to your bag`);
    setTimeout(() => { if (addBtn.classList.contains("added")) setAddLabel(); }, 1800);
  });

  // ---- sign in (demo: nothing leaves the page) ----
  const form = $("signinForm");
  const setErr = (fieldId, msg) => {
    const f = $(fieldId); f.classList.toggle("err", !!msg); f.querySelector(".ferr").textContent = msg || "";
    if (msg && !reduced) { f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake"); }
    return !msg;
  };
  $("eyeBtn").addEventListener("click", () => {
    const inp = $("siPass"), show = inp.type === "password";
    inp.type = show ? "text" : "password";
    $("eyeBtn").setAttribute("aria-label", show ? "Hide password" : "Show password");
  });
  form.addEventListener("input", (e) => { if (e.target.id === "siEmail") setErr("fEmail"); else setErr("fPass"); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("siEmail").value.trim(), pass = $("siPass").value;
    const ok1 = setErr("fEmail", /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? "" : "Enter a valid email, like you@email.com");
    const ok2 = setErr("fPass", pass.length >= 6 ? "" : "At least 6 characters");
    if (!ok1) { $("siEmail").focus(); return; }
    if (!ok2) { $("siPass").focus(); return; }
    const btn = $("signinSubmit");
    btn.disabled = true; btn.innerHTML = '<span class="spin" aria-hidden="true"></span><span class="sr">Signing in</span>';
    setTimeout(() => {
      btn.disabled = false; btn.textContent = "Continue";
      form.reset(); close();
      toast("Demo store: accounts aren't connected yet.");
    }, 900);
  });

  // ---- search ----
  const input = $("searchInput"), results = $("results");
  let hits = [], sel = 0;
  function renderResults() {
    const q = input.value.trim().toLowerCase();
    hits = PRODUCTS.map((p, i) => ({ p, i }))
      .filter(({ p }) => !q || `${p.name} ${p.notes} ${p.origin} ${p.process}`.toLowerCase().includes(q));
    sel = clamp(sel, 0, Math.max(0, hits.length - 1));
    results.innerHTML = hits.length ? hits.map(({ p, i }, k) => `
      <li><button type="button" role="option" data-i="${i}" class="${k === sel ? "sel" : ""}" aria-selected="${k === sel}">
        <span class="sw" style="background:${p.bag}"></span>
        <span><b>${p.name}</b><small>${p.origin} · ${flavours(p).join(", ")}</small></span>
        <em>$${p.price}</em></button></li>`).join("")
      : `<li class="noresult">No coffees match “${input.value.replace(/[<>&]/g, "")}”. Try “Ethiopia” or “caramel”.</li>`;
  }
  function pick(i) { close(true); goChapter(3); setTimeout(() => ring?.goTo(i), 300); }
  input.addEventListener("input", () => { sel = 0; renderResults(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); sel = clamp(sel + (e.key === "ArrowDown" ? 1 : -1), 0, hits.length - 1); renderResults();
      results.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && hits[sel]) { e.preventDefault(); pick(hits[sel].i); }
  });
  results.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b) pick(+b.dataset.i); });

  // ---- notifications ----
  const pop = $("bellPop"), bell = $("bellBtn");
  function openBell() {
    const r = bell.getBoundingClientRect();
    pop.style.top = r.bottom + 10 + "px";
    pop.style.right = Math.max(12, innerWidth - r.right - 8) + "px";
    open(pop, bell, { clear: true });
  }
  $("readAll").addEventListener("click", () => {
    pop.querySelectorAll("li").forEach((li) => li.classList.add("read"));
    $("bellDot").classList.add("off");
    toast("All caught up");
  });

  // ---- newsletter (demo) ----
  $("newsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("newsEmail").value.trim(), err = $("newsErr");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { err.textContent = "Enter a valid email, like you@email.com"; $("newsEmail").focus(); return; }
    err.textContent = ""; e.target.reset();
    toast("Thanks! (Demo: nothing was sent.)");
  });
  $("newsEmail").addEventListener("input", () => ($("newsErr").textContent = ""));

  // ---- openers ----
  const named = {
    cart: (from) => { renderCart(); open($("cartDrawer"), from); },
    search: (from) => { input.value = ""; sel = 0; renderResults(); open($("searchSheet"), from); },
    signin: (from) => open($("signinModal"), from),
    bell: (from) => openBell(from),
  };
  $("cartBtn").addEventListener("click", (e) => named.cart(e.currentTarget));
  $("searchBtn").addEventListener("click", (e) => named.search(e.currentTarget));
  $("signinBtn").addEventListener("click", (e) => named.signin(e.currentTarget));
  bell.addEventListener("click", () => (cur === pop ? close() : openBell()));
  addEventListener("keydown", (e) => {
    if (!cur && e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); named.search($("searchBtn")); }
  });
  addEventListener("resize", () => { if (cur === pop) close(true); });

  badge();
  return { open, close, isOpen: () => !!cur, openProduct, openNamed: (k, from) => named[k]?.(from) };
})();

// Roastery image + reveal on view
$("roastImg").src = wrapImg(POUR_URL, 1400);
const io = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } }), { threshold: .2 });
document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

// =====================================================================
// Main frame
// =====================================================================
function frame(now) {
  raf = 0;
  const dt = Math.min(.25, (now - lastNow) / 1000); lastNow = now; // wall-clock, so slow frames don't stretch the landing
  let more = false;

  if (S.introPlaying) {
    S.introFt = Math.min(.84, (now - S.introStart) / 1000);
    if (S.introFt >= .84) S.introPlaying = false; else more = true;
  }
  updateScroll();
  film.draw();
  if (film.busy()) more = true;

  // Nav: hides as the swirl begins, then follows the landing
  const navO = r3(S.tr >= 8.30 && S.q > 0 ? (S.landNav ?? 0) : 1 - smooth(seg(S.reel, 5.85, 6.15)));
  setS(nav, "opacity", navO);
  const off = navO <= .5;
  if (off !== nav.__off) { nav.__off = off; nav.classList.toggle("off", off); }
  const railO = S.entered ? r3(navO * smooth(seg(S.sc, .15 * S.vh, .6 * S.vh))) : 0;
  setS(railEl, "opacity", railO);
  setS(railEl, "pointerEvents", railO > .5 ? "" : "none");
  updateChrome();

  if (ribs) ribs.update();
  const rs = ring ? ring.update(dt, now) : 0;
  if (rs === 1) more = true;

  if (more) { governor(now); request(); }
  else if (rs === 2 && !pulseTimer) pulseTimer = setTimeout(() => { pulseTimer = 0; request(); }, 33);
}
let pulseTimer = 0;
const railEl = $("rail");

// Quality governor: if animated frames keep running long, lower the render scale a step.
// Frames over 200 ms (tab in background, one-off hitches) are ignored.
let gSum = 0, gN = 0, gPrev = 0;
function governor(now) {
  const d = now - gPrev; gPrev = now;
  if (d <= 0 || d > 200) return;
  gSum += d; gN++;
  if (gN < 45) return;
  const avg = gSum / gN; gSum = 0; gN = 0;
  // 40 ms: a browser capped at 30 fps (power saving) must not blur the page
  if (avg > 40 && quality > .7) {
    quality = Math.max(.7, quality - .15);
    film.resize(); ribs?.resize(); ring?.layout();
  }
}

addEventListener("scroll", request, { passive: true });
addEventListener("resize", () => { stopsCache = null; film.resize(); ribs?.resize(); ring?.layout(); request(); });
smallMQ.addEventListener?.("change", () => { ring?.layout(); request(); });

// Go
film.cache();
splash();
request();
initThree().catch((e) => console.error("3D failed to load", e));
