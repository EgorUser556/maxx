'use strict';
// Ссылка на Mini App из @BotFather (см. README)
const BOT_LINK = 'https://t.me/YOUR_BOT/APP_NAME';

const tg = window.Telegram?.WebApp;
const inTg = !!tg && tg.platform !== 'unknown';
const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('flower'), ctx = canvas.getContext('2d');

/* ---------- фраза ---------- */
const clip = s => Array.from(s.trim()).slice(0, 30).join('');
const encode = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function decode(s) {
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return clip(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch { return ''; }
}
const query = new URLSearchParams(location.search);
const param = tg?.initDataUnsafe?.start_param || query.get('startapp') || query.get('tgWebAppStartParam');
const phrase = (param && decode(param)) || 'для тебя';
const WORD = Array.from(phrase + ' ');
const chars = [...new Set(WORD)];
const wordIdx = WORD.map(c => chars.indexOf(c));

/* ---------- математика ---------- */
const T = 15, TAU = Math.PI * 2, LEVELS = 24, PITCH = 0.8, D = 3.2;
const LAYERS = [[3, .30], [4, .42], [5, .55], [5, .67], [6, .80], [6, .90]];
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x * x * (3 - 2 * x);
const mix = (a, b, t) => a + (b - a) * t;
const L = (() => { const v = [-.45, -.70, .55], n = Math.hypot(...v); return v.map(x => x / n); })();
const PALETTE = Array.from({ length: LEVELS }, (_, i) => {
  const t = i / (LEVELS - 1);
  const [a, b, k] = t < .62 ? [[92, 6, 46], [255, 62, 152], t / .62] : [[255, 62, 152], [255, 238, 246], (t - .62) / .38];
  return a.map((v, j) => Math.round(mix(v, b[j], k)));
});

/* ---------- буферы и глифы ---------- */
let W, H, dpr, cw, ch, cols, rows, scale, zbuf, lvbuf, atlas, glow, small, glowData, particles;
let cellCss = 6;
const glowCtx = () => glow.getContext('2d');

function resize() {
  const r = stage.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = canvas.width = Math.max(1, Math.round(r.width * dpr));
  H = canvas.height = Math.max(1, Math.round(r.height * dpr));
  cw = Math.max(4, Math.round(cellCss * dpr)); ch = Math.round(cw * 1.5);
  cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
  scale = Math.min(W * .48, H * .52);
  zbuf = new Float32Array(cols * rows); lvbuf = new Uint8Array(cols * rows);
  glow = Object.assign(document.createElement('canvas'), { width: cols, height: rows });
  small = Object.assign(document.createElement('canvas'), { width: Math.ceil(cols / 3), height: Math.ceil(rows / 3) });
  glowData = glowCtx().createImageData(cols, rows);
  atlas = Object.assign(document.createElement('canvas'), { width: cw * chars.length, height: ch * LEVELS });
  const a = atlas.getContext('2d');
  a.font = `bold ${Math.round(cw * 1.65)}px ui-monospace,Menlo,Consolas,monospace`;
  a.textAlign = 'center'; a.textBaseline = 'middle';
  PALETTE.forEach((c, l) => {
    a.fillStyle = `rgb(${c})`;
    chars.forEach((g, i) => a.fillText(g === ' ' ? '•' : g, i * cw + cw / 2, l * ch + ch / 2, cw * 1.1));
  });
  particles = null;
}

/* ---------- цветок ---------- */
const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
function build(t) {
  zbuf.fill(-1e9); lvbuf.fill(0);
  const b = ease(clamp((t - .7) / 4.3)), yaw = t * .45;
  const size = scale * mix(.72, 1, b), cx = W / 2, cy = H * .56;
  LAYERS.forEach(([k, len], layer) => {
    const tilt = mix(.06, .30 + layer * .21, b);
    const curl = mix(-.3, mix(-.75, .55, layer / 5), b);
    const cup = mix(.6, .3, b);
    const nu = Math.ceil(len * size * 1.3 / ch * 2.2);
    const nv = Math.ceil(len * size * 1.3 / cw * 1.8);
    let r = .015 + layer * .01, h = -layer * .025;
    const profile = [];
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, a = tilt + curl * u * u, sa = Math.sin(a), ca = Math.cos(a);
      profile.push([r, h, sa, ca, len * Math.pow(Math.max(0, Math.sin(Math.PI * u)), .75) / 2]);
      r += sa * len / nu; h += ca * len / nu;
    }
    for (let p = 0; p < k; p++) {
      const phi = TAU * p / k + layer * .07 + yaw, c = Math.cos(phi), s = Math.sin(phi);
      for (const [pr, ph, sa, ca, half] of profile) {
        for (let j = 0; j <= nv; j++) {
          const v = j / nv * 2 - 1, side = v * half, lift = cup * v * v * half;
          const rad = pr - ca * lift;
          const x = c * rad - s * side, y = ph + sa * lift, z = s * rad + c * side;
          const yv = y * cp - z * sp, zv = y * sp + z * cp, q = size * D / (D - zv);
          const col = (cx + x * q) / cw | 0, row = (cy - yv * q) / ch | 0;
          if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
          const id = row * cols + col;
          if (zv <= zbuf[id]) continue;
          const slope = 2 * cup * v;
          const nx = -ca * c + slope * s, ny = sa, nz = -ca * s - slope * c;
          let vy = -(ny * cp - nz * sp), vz = ny * sp + nz * cp, vx = nx;
          const n = Math.hypot(vx, vy, vz) * (vz < 0 ? -1 : 1);
          vx /= n; vy /= n; vz /= n;
          const diff = Math.max(0, vx * L[0] + vy * L[1] + vz * L[2]);
          const rim = 1 - Math.abs(vy);
          const light = clamp(.10 + .78 * diff + .35 * rim * rim);
          zbuf[id] = zv;
          lvbuf[id] = 1 + (light * (LEVELS - 1) | 0);
        }
      }
    }
  });
  return b;
}

const charAt = (x, y) => wordIdx[(x + y * 3) % WORD.length];
const glyph = (ci, lv, x, y) => ctx.drawImage(atlas, ci * cw, (lv - 1) * ch, cw, ch, x, y, cw, ch);

function makeGlow() {
  const d = glowData.data;
  for (let i = 0; i < lvbuf.length; i++) {
    const lv = lvbuf[i];
    if (lv) d.set(PALETTE[lv - 1], i * 4);
    d[i * 4 + 3] = lv ? 255 : 0;
  }
  glowCtx().putImageData(glowData, 0, 0);
  const s = small.getContext('2d');
  s.clearRect(0, 0, small.width, small.height);
  s.drawImage(glow, 0, 0, small.width, small.height);
}
function drawGlow(alpha) {
  ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  ctx.drawImage(small, 0, 0, cols * cw, rows * ch);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

const spark = document.createElement('canvas');
spark.width = spark.height = 64;
{
  const s = spark.getContext('2d'), g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#fffbe0'); g.addColorStop(.2, '#ffd23fdd'); g.addColorStop(1, '#ffb00000');
  s.fillStyle = g; s.fillRect(0, 0, 64, 64);
}
function drawSparks(t, alpha) {
  if (alpha <= 0) return;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const a = i * TAU / 6 + t * .45, r = i === 6 ? 0 : .075;
    const x = Math.cos(a) * r, y = .22 + (i % 2) * .03, z = Math.sin(a) * r;
    const zv = y * sp + z * cp, q = scale * D / (D - zv);
    const px = W / 2 + x * q, py = H * .56 - (y * cp - z * sp) * q;
    const d = scale * (.09 + .015 * Math.sin(t * 4 + i * 2));
    ctx.globalAlpha = alpha;
    ctx.drawImage(spark, px - d / 2, py - d / 2, d, d);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}

/* ---------- кадр ---------- */
function draw(t) {
  ctx.clearRect(0, 0, W, H);
  if (t < .7) { particles = null; return; }
  if (t < 10.6) {
    particles = null;
    const b = build(t);
    ctx.globalAlpha = clamp((t - .7) / .6);
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++)
        if (lvbuf[i]) glyph(charAt(x, y), lvbuf[i], x * cw, y * ch);
    ctx.globalAlpha = 1;
    makeGlow();
    drawGlow(.45);
    drawSparks(t, clamp((b - .6) / .4));
    return;
  }
  if (!particles) {
    build(10.6); makeGlow();
    particles = [];
    for (let y = 0, i = 0; y < rows; y++)
      for (let x = 0; x < cols; x++, i++)
        if (lvbuf[i]) particles.push({
          x: x * cw, y: y * ch, ci: charAt(x, y), lv: lvbuf[i],
          delay: (1 - x / cols) * 1.1 + Math.random() * .6,
          acc: W * (.08 + Math.random() * .2), phase: Math.random() * TAU
        });
  }
  const gone = t - 10.6, fade = clamp(1 - gone / 1.2);
  if (fade) { drawGlow(.45 * fade); drawSparks(t, fade); }
  for (const p of particles) {
    const d = Math.max(0, gone - p.delay);
    const alpha = 1 - d / (4.4 - p.delay);
    const x = p.x + .5 * p.acc * d * d;
    if (alpha <= 0 || x > W) continue;
    ctx.globalAlpha = Math.min(1, alpha);
    glyph(p.ci, p.lv, x, p.y + Math.sin(d * 4 + p.phase) * ch * 1.4 * d);
  }
  ctx.globalAlpha = 1;
}

/* ---------- редактор кода ---------- */
const SOURCE = `from math import sin, cos, pi
WORD = "для тебя "
LAYERS = [(3, .30), (4, .42), (5, .55),
          (5, .67), (6, .80), (6, .90)]

def petal(u, v, layer, bloom):
    # ширина и наклон лепестка
    length = LAYERS[layer][1]
    width = length * sin(pi * u) ** 0.75
    tilt = mix(0.06, 0.30 + layer * 0.21, ease(bloom))
    bend = tilt + curl(layer, bloom) * u * u
    x = length * u * sin(bend)
    y = length * u * cos(bend)
    z = v * width / 2
    return x, y, z

def shade(normal, light=(-0.45, -0.70, 0.55)):
    diffuse = max(0, dot(normal, light))
    rim = (1 - abs(normal.y)) ** 2
    return 0.10 + 0.78 * diffuse + 0.35 * rim

def render(t, bloom):
    yaw = t * 0.45
    zbuffer.clear()
    for layer, (k, length) in enumerate(LAYERS):
        for i in range(k):
            phi = 2 * pi * i / k + layer * 0.07
            for u, v in surface():
                p = petal(u, v, layer, bloom)
                p = project(rotate(p, phi + yaw))
                if zbuffer.test(p):
                    glyph = WORD[(p.x + p.y * 3) % len(WORD)]
                    draw(glyph, shade(p.normal))

def dissolve(particles, t):
    for p in particles:
        p.x += p.speed * t * t
        p.y += sin(t * 4 + p.phase) * p.amp
        p.alpha -= t / p.life
        if p.alpha > 0:
            draw(p.glyph, p.alpha)

def main():
    while True:
        t = clock() % 15
        bloom = clamp((t - 0.7) / 4.3)
        if t < 10.6:
            render(t, bloom)
        else:
            dissolve(snapshot(), t - 10.6)

main()`.split('\n');

const TOKEN = /(#.*)|("[^"]*")|\b(from|import|def|return|for|in|if|else|while|True)\b|\b(\d+(?:\.\d+)?|\.\d+)\b|([A-Za-z_]\w*)(?=\()/g;
const CLS = ['c', 's', 'k', 'n', 'f'];
const span = (text, cls) => Object.assign(document.createElement('span'), { textContent: text, className: cls });
const lines = SOURCE.map((src, i) => {
  if (i === 1) src = `WORD = ${JSON.stringify(phrase + ' ')}`;
  const el = span('', 'line');
  el.append(span(i + 1, 'ln'));
  let last = 0;
  for (const m of src.matchAll(TOKEN)) {
    el.append(src.slice(last, m.index), span(m[0], CLS[m.slice(1).findIndex(x => x !== undefined)]));
    last = m.index + m[0].length;
  }
  el.append(src.slice(last));
  $('code').append(el);
  return el;
});
const at = name => SOURCE.findIndex(s => s.startsWith('def ' + name));
const KEYS = [[0, 0], [.7, at('petal')], [5, at('render')], [10.6, at('dissolve')], [T, SOURCE.length - 1]];
let active;
function scrollCode(t) {
  const i = KEYS.findIndex(k => k[0] > t);
  const [t0, a] = KEYS[i - 1], [t1, b] = KEYS[i];
  const pos = mix(a, b, (t - t0) / (t1 - t0));
  const offset = Math.max(0, pos * 17 - $('view').clientHeight * .45);
  $('code').style.transform = `translate3d(0,${-offset}px,0)`;
  const line = lines[Math.floor(pos)];
  if (line !== active) { active?.classList.remove('on'); (active = line).classList.add('on'); }
}

/* ---------- цикл ---------- */
let time = 0, last = 0, raf = 0, frames = 0, spent = 0;
function frame(now) {
  const dt = last ? (now - last) / 1000 : 0;
  last = now;
  time = (time + Math.min(dt, .1)) % T;
  draw(time); scrollCode(time);
  // слабое устройство: укрупняем сетку
  if (time > 2 && time < 10) { spent += dt; frames++; }
  if (frames === 90) {
    if (spent / frames > .025 && cellCss < 9) { cellCss++; resize(); }
    frames = spent = 0;
  }
  raf = requestAnimationFrame(frame);
}
function play() { if (!raf && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } }
function pause() { cancelAnimationFrame(raf); raf = 0; }
document.addEventListener('visibilitychange', () => document.hidden ? pause() : play());
canvas.addEventListener('click', () => { time = 0; particles = null; });

/* ---------- подарить ---------- */
$('gift').onclick = () => { $('sheet').hidden = false; $('hint').textContent = ''; $('phrase').focus(); };
$('cancel').onclick = () => { $('sheet').hidden = true; };
$('send').onclick = async () => {
  const text = clip($('phrase').value) || 'для тебя';
  const configured = !BOT_LINK.includes('YOUR_BOT');
  const base = configured ? BOT_LINK : location.origin + location.pathname;
  const link = `${base}?startapp=${encode(text)}`;
  if (inTg) {
    if (!configured) { $('hint').textContent = 'Укажите BOT_LINK в app.js'; return; }
    tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Тебе цветок 🌸')}`);
    $('sheet').hidden = true;
  } else {
    try { await navigator.clipboard.writeText(link); $('hint').textContent = 'Ссылка скопирована: ' + link; }
    catch { $('hint').textContent = link; }
  }
};

/* ---------- Telegram ---------- */
if (inTg) {
  tg.ready(); tg.expand();
  if (tg.isVersionAtLeast('6.1')) { tg.setHeaderColor(tg.isVersionAtLeast('6.9') ? '#000000' : 'secondary_bg_color'); tg.setBackgroundColor('#000000'); }
  if (tg.isVersionAtLeast('7.10')) tg.setBottomBarColor('#000000');
  if (tg.isVersionAtLeast('7.7')) tg.disableVerticalSwipes();
  tg.onEvent('deactivated', pause);
  tg.onEvent('activated', play);
}
new ResizeObserver(resize).observe(stage);
resize();
play();
