/**
 * textures.js — every texture the web draws itself.
 *
 * Nothing is loaded from disk. What lives here is only what the Blender
 * scene cannot provide: the machine's own screen, the printed panels, and
 * the work names that have to appear on the products.
 *
 * The scene's geometry, materials and lettering all come from the .blend —
 * the side lettering, the badges and the postbox type are real extruded text
 * in the model, not textures.
 */
import * as THREE from 'three';
import { workAt, PRICE, CATEGORIES } from './data.js';

/**
 * The face for everything the site prints itself.
 *
 * The same industrial gothic the interface uses: a geometric sans for the
 * Latin, and a Simplified Chinese gothic for the Chinese — the site's own
 * wording is 简体中文, and a Japanese gothic face renders 漢字 with Japanese
 * glyph shapes, which is exactly the kind of detail that gives the whole
 * thing away.
 */
export const FONT =
  '"Zen Kaku Gothic New","Noto Sans SC","Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans JP",system-ui,sans-serif';

/* ------------------------------------------------------------------ util */

function cvs(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.textBaseline = 'middle';
  return [c, ctx];
}

function tex(canvas, { srgb = true, wrap = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (wrap) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
  }
  t.needsUpdate = true;
  return t;
}

/** shrink the font until the string fits the given width */
function fit(ctx, str, maxW, size, weight = 700) {
  let s = size;
  for (let i = 0; i < 24; i++) {
    ctx.font = `${weight} ${s}px ${FONT}`;
    if (ctx.measureText(str).width <= maxW) break;
    s -= 1;
    if (s <= 8) break;
  }
  return s;
}

/** cheap film grain */
function grain(ctx, w, h, amount = 12) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount * 2;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** scuffs and drips, so nothing looks freshly printed */
function weather(ctx, w, h, strength = 1) {
  ctx.save();
  ctx.globalAlpha = 0.10 * strength;
  ctx.strokeStyle = '#ffffff';
  for (let i = 0; i < 40 * strength; i++) {
    ctx.lineWidth = Math.random() * 1.6;
    ctx.beginPath();
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 90);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.07 * strength;
  ctx.fillStyle = '#000000';
  for (let i = 0; i < 18 * strength; i++) {
    ctx.beginPath();
    ctx.ellipse(Math.random() * w, Math.random() * h,
      Math.random() * 26 + 4, Math.random() * 10 + 2, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function vgrad(ctx, w, h, stops) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  for (const [p, c] of stops) g.addColorStop(p, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ==================================================== MACHINE: PRICE RAIL == */

const SLOT_LETTERS = ['A', 'B', 'C', 'D', 'E'];

/**
 * The price rail under one shelf row: five cells, each naming the work that
 * sits above it. Printed on the machine, so it is a lit surface, not a UI.
 */
export function priceRailTexture(row) {
  const W = 1280, H = 64;
  const [c, ctx] = cvs(W, H);
  // the .blend's rails are the machine's "Ink - blue charcoal" — keep them
  // dark, with the works and prices printed on in light type
  vgrad(ctx, W, H, [[0, '#161a28'], [0.55, '#0e1120'], [1, '#080a14']]);
  const cw = W / 5;
  for (let i = 0; i < 5; i++) {
    const w = workAt(row, i);
    const x0 = i * cw;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(200,210,255,.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0, 5);
      ctx.lineTo(x0, H - 5);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#d8a05c';
    ctx.font = `700 19px ${FONT}`;
    ctx.fillText(`${SLOT_LETTERS[row]}${i + 1}`, x0 + 12, H / 2);
    ctx.fillStyle = '#cdd4e6';
    fit(ctx, w.title, cw - 112, 23);
    ctx.fillText(w.title, x0 + 52, H / 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8e99b4';
    ctx.font = `500 18px ${FONT}`;
    ctx.fillText(PRICE[i], x0 + cw - 12, H / 2);
  }
  ctx.strokeStyle = 'rgba(200,210,255,.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, W - 4, H - 4);
  grain(ctx, W, H, 4);
  return tex(c);
}

/* ==================================================== THE 25 PRODUCT LABELS */

/**
 * The title printed on the product itself — the work's name, sitting on the
 * can / pouch / spine. The background stays transparent so the product's own
 * colour and form still read; only the type is printed on top.
 * `vertical` stacks the characters the way a book spine does.
 */
export function workLabelTexture(work, opts = {}) {
  const vertical = !!opts.vertical;
  const W = vertical ? 256 : 448;
  const H = vertical ? 448 : 256;
  const [c, ctx] = cvs(W, H);
  ctx.clearRect(0, 0, W, H);

  const cat = CATEGORIES[work.kind];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const print = (text, x, y, size, weight = 700) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(8,6,16,.88)';
    ctx.lineWidth = Math.max(3, size * 0.17);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = '#f7eed8';
    ctx.fillText(text, x, y);
  };

  if (vertical) {
    const chars = [...work.title];
    const step = Math.min(76, (H - 120) / Math.max(1, chars.length - 1 || 1));
    const start = H / 2 - ((chars.length - 1) * step) / 2;
    for (let i = 0; i < chars.length; i++) {
      print(chars[i], W / 2, start + i * step, 46);
    }
    print(cat.tag, W / 2, H - 28, 17, 500);
  } else {
    const s = fit(ctx, work.title, W - 60, 54);
    print(work.title, W / 2, H * 0.40, s);
    print(work.sub, W / 2, H * 0.63, 21, 500);
    print(`${cat.tag} · ${work.year}`, W / 2, H - 30, 20, 500);
  }
  return tex(c);
}

/* ================================================== MACHINE: THE SCREEN === */

/** Shared geometry of the on-screen grid — drawing and hit-testing read the
 *  same numbers so what you click is exactly what you see.
 *  The panel is portrait, the way the machine's LCD stands. */
export const SCREEN_GRID = { W: 280, H: 460, pad: 18, top: 64, bottom: 52, gap: 5, cols: 5, rows: 5 };

/** map a UV hit on the screen mesh to {r, c}, or null if it missed the grid */
export function screenCellFromUv(u, v) {
  const g = SCREEN_GRID;
  const x = u * g.W;
  const y = (1 - v) * g.H;           // texture V runs bottom-up, canvas runs down
  const cw = (g.W - g.pad * 2 - (g.cols - 1) * g.gap) / g.cols;
  const rh = (g.H - g.top - g.bottom - (g.rows - 1) * g.gap) / g.rows;
  const c = Math.floor((x - g.pad) / (cw + g.gap));
  const r = Math.floor((y - g.top) / (rh + g.gap));
  if (c < 0 || c >= g.cols || r < 0 || r >= g.rows) return null;
  if (x > g.pad + c * (cw + g.gap) + cw && y > g.top + r * (rh + g.gap) + rh) return null;
  return { r, c };
}

/**
 * The purchase screen. `state`:
 *   standby   — idle, machine closed for the night
 *   insert    — "insert a coin"
 *   grid      — 5x5 selection grid
 *   selected  — chosen cell
 */
export function screenTexture(state, opts = {}) {
  const W = SCREEN_GRID.W, H = SCREEN_GRID.H;
  const [c, ctx] = cvs(W, H);
  vgrad(ctx, W, H, [[0, '#08121e'], [0.5, '#0d1c2e'], [1, '#06101a']]);

  // scanline field
  ctx.fillStyle = 'rgba(120,200,255,.045)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2);

  const glow = (txt, x, y, size, color, weight = 700) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.fillText(txt, x, y);
    ctx.shadowBlur = 0;
  };

  if (state === 'standby') {
    /* The .blend's machine is asleep: a dark blue LCD panel with nothing on
     * it but the five mint row bars standing in front of it.  So the panel
     * stays empty here — the same face the .blend has. */
    const sheen = ctx.createLinearGradient(0, 0, 0, H);
    sheen.addColorStop(0, 'rgba(120,200,235,.10)');
    sheen.addColorStop(0.45, 'rgba(90,160,210,.03)');
    sheen.addColorStop(1, 'rgba(0,0,0,.35)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
  } else if (state === 'insert') {
    glow('请投入硬币', W / 2, H * 0.40, 32, '#7fe3ff');
    // coin slot icon
    ctx.strokeStyle = '#7fe3ff';
    ctx.lineWidth = 4;
    ctx.strokeRect(W / 2 - 44, H * 0.56, 88, 30);
    glow('INSERT COIN', W / 2, H * 0.80, 15, '#4fa8cc', 500);
  } else if (state === 'grid') {
    glow('请选择作品', W / 2, 28, 19, '#9fe9ff', 500);
    const g = SCREEN_GRID;
    const cw = (g.W - g.pad * 2 - (g.cols - 1) * g.gap) / g.cols;
    const rh = (g.H - g.top - g.bottom - (g.rows - 1) * g.gap) / g.rows;
    const rows = opts.rows || g.rows, cols = opts.cols || g.cols;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const x = g.pad + k * (cw + g.gap);
        const y = g.top + r * (rh + g.gap);
        const sel = opts.selected && opts.selected.r === r && opts.selected.c === k;
        roundRect(ctx, x, y, cw, rh, 4);
        ctx.fillStyle = sel ? '#7fe3ff' : 'rgba(127,227,255,.13)';
        ctx.fill();
        ctx.strokeStyle = sel ? '#ffffff' : 'rgba(127,227,255,.42)';
        ctx.lineWidth = sel ? 3 : 1.5;
        ctx.stroke();
        const label = opts.labels?.[r * cols + k];
        if (sel && label) {
          ctx.font = `700 13px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = '#04121c';
          const txt = label.length > 7 ? `${label.slice(0, 6)}…` : label;
          ctx.fillText(txt, x + cw / 2, y + rh / 2);
        } else if (label) {
          ctx.font = `500 10px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(127,227,255,.55)';
          ctx.fillText(label.length > 6 ? `${label.slice(0, 5)}…` : label, x + cw / 2, y + rh / 2);
        }
      }
    }
  } else if (state === 'selected') {
    glow(opts.title || '', W / 2, 96, 30, '#ffffff', 700);
    glow(opts.sub || '', W / 2, 134, 15, '#8fd4f0', 500);
    roundRect(ctx, 40, 170, W - 80, 108, 8);
    ctx.fillStyle = 'rgba(127,227,255,.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(127,227,255,.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    glow(opts.price || '', W / 2, 224, 40, '#ffd39a');
    glow('取货口 ▼', W / 2, 330, 16, '#8fd4f0', 500);
  }
  return tex(c);
}

/* ================================================================== PROPS */

/** the coin that gets inserted */
export function coinTexture() {
  const W = 256, H = 256;
  const [c, ctx] = cvs(W, H);
  const g = ctx.createRadialGradient(W * 0.38, H * 0.34, 6, W / 2, H / 2, W / 2);
  g.addColorStop(0, '#fff4d0');
  g.addColorStop(0.55, '#e0c276');
  g.addColorStop(1, '#9c7f3c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2, W / 2 - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,96,40,.7)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(90,72,28,.75)';
  ctx.textAlign = 'center';
  ctx.font = `700 64px ${FONT}`;
  ctx.fillText('100', W / 2, H / 2 - 8);
  ctx.font = `500 22px ${FONT}`;
  ctx.fillText('元', W / 2, H / 2 + 32);
  return tex(c);
}

/** the letter that comes out of the mailbox */
export function letterTexture() {
  const W = 512, H = 320;
  const [c, ctx] = cvs(W, H);
  ctx.fillStyle = '#f3ecdd';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(0,0,0,.10)';
  ctx.lineWidth = 2;
  // envelope flap crease
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W / 2, H * 0.44);
  ctx.lineTo(W, 0);
  ctx.stroke();
  ctx.strokeRect(14, 14, W - 28, H - 28);
  ctx.fillStyle = '#a3323f';
  ctx.textAlign = 'center';
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText('个人资料', W / 2, H * 0.63);
  ctx.font = `500 15px ${FONT}`;
  ctx.fillStyle = '#6b6076';
  ctx.fillText('PERSONAL INFORMATION', W / 2, H * 0.72);
  ctx.strokeStyle = '#b0203a';
  ctx.lineWidth = 3;
  ctx.strokeRect(W * 0.34, H * 0.78, W * 0.32, H * 0.14);
  ctx.font = `500 12px ${FONT}`;
  ctx.fillStyle = '#b0203a';
  ctx.fillText('差出人', W / 2, H * 0.87);
  weather(ctx, W, H, 1.1);
  grain(ctx, W, H, 10);
  return tex(c);
}

/* ============================================================== CRAYON UI === */

/**
 * The handwriting the whole site speaks in.
 *
 * Every prompt in the diorama is a word drawn in white chalk on the night:
 * "CLICK TO START", "点击投币口", "SELECT TO CHECK".  One renderer draws all
 * of them, in Chinese and in English, so they look like the same hand wrote
 * the lot — a hand-drawn word and a typeset one never do.
 *
 * The trick is that the letters are not drawn.  The text is drawn first as
 * clean type, and then the ink is eaten away: a grain of noise decides, pixel
 * by pixel, how much of the stroke survives, so the edges crumble the way
 * chalk crumbles and the inside of a stroke is never quite solid.
 */
export const CRAYON_FONT =
  '"Long Cang", "Zhi Mang Xing", "Caveat", "Segoe Print", "Comic Sans MS", cursive';

/** the same face, for the Latin half of a line */
export const CRAYON_FONT_LATIN = '"Caveat", "Segoe Print", "Comic Sans MS", cursive';

/** a tiny deterministic random, so a prompt looks the same every time */
function rng(seed) {
  let a = (seed * 1831565813) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** the character ranges that need the Chinese hand, not the Latin one */
const CJK = /[　-鿿豈-﫿＀-￯]/;

/** the face that can actually write this string */
function faceFor(text, cjkFont) {
  return CJK.test(text) ? (cjkFont || CRAYON_FONT) : CRAYON_FONT_LATIN;
}

/**
 * Draw one line of type and chew the edges off it.
 *
 * Returns a canvas holding the chalk version, in white on transparent.
 */
function chalkLine(text, { size, weight = 600, seed = 7, rough = 0.22, cjkFont = null }) {
  const font = `${weight} ${size}px ${faceFor(text, cjkFont)}`;
  const meas = cvs(8, 8)[1];
  meas.font = font;
  const w = Math.ceil(meas.measureText(text).width) + size;
  const h = Math.ceil(size * 1.7);
  const [c, ctx] = cvs(w, h);

  // the type itself, drawn several times with a hair of offset: a crayon
  // lays down more than one pass, and the passes make the stroke heavier
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  /* The brush faces are dry: their strokes start out as thin threads that
     break up into nothing.  A chalk line has to read at a glance from across
     the room, so every stroke is first fattened with a round-joined stroke of
     its own colour, and only then gets its edges chewed. */
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(1.4, size * 0.055);
  ctx.strokeText(text, w / 2, h / 2);
  ctx.fillStyle = '#fff';
  ctx.fillText(text, w / 2, h / 2);
  ctx.globalAlpha = 0.55;
  ctx.fillText(text, w / 2 + 1.4, h / 2 + 1.1);
  ctx.fillText(text, w / 2 - 1.2, h / 2 + 0.8);
  ctx.globalAlpha = 0.38;
  ctx.fillText(text, w / 2 + 0.5, h / 2 - 1.3);
  ctx.globalAlpha = 1;

  // now eat the ink
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const rand = rng(seed);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const n = rand();
    if (n < rough * 0.14) {
      d[i + 3] = 0;                       // a hole in the stroke
    } else {
      const keep = 0.88 + 0.12 * (1 - n / rough);
      d[i + 3] = Math.max(0, Math.min(255, d[i + 3] * keep));
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * A hand-drawn arrow: one slightly bowed shaft and an open V for the head.
 * Drawn into whatever context it is given.
 *
 * The head is the whole point.  A shaft with two strokes going *forward* from
 * the tip is not an arrow, it is a scribble — so the head is drawn backwards
 * from the tip, the way a real arrowhead sits on the shaft.
 */
function chalkArrow(ctx, x0, y0, x1, y1, { size = 26, seed = 11, turns = 0.16 }) {
  const rand = rng(seed);
  const mx = (x0 + x1) / 2 + (y1 - y0) * turns * (rand() > 0.5 ? 1 : -1);
  const my = (y0 + y1) / 2 - (x1 - x0) * turns * 0.5;
  const steps = 22;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = Math.max(2.4, size * 0.135);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // the shaft: a hand cannot draw a straight line, but it can draw a short one
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const px = mt * mt * x0 + 2 * mt * t * mx + t * t * x1;
    const py = mt * mt * y0 + 2 * mt * t * my + t * t * y1;
    const j = (rand() - 0.5) * size * 0.075;
    if (i === 0) ctx.moveTo(px + j, py + j); else ctx.lineTo(px + j, py + j);
  }
  ctx.stroke();

  // the head: two strokes leaning back from the tip
  const a = Math.atan2(y1 - my, x1 - mx);
  const back = a + Math.PI;
  const len = size * 0.58;
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + Math.cos(back + s * 0.60) * len, y1 + Math.sin(back + s * 0.60) * len);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * A prompt in the site's own handwriting.
 *
 * `text` may be an array of lines.  `arrow` adds a hand-drawn arrow that
 * points away from the words — 'left' or 'right' — which is how the site
 * points at the thing you are supposed to click.
 */
export function crayonPrompt(lines, opts = {}) {
  const {
    size = 54,
    weight = 600,
    color = '#ffffff',
    glow = 'rgba(255,255,255,.45)',
    arrow = null,
    arrowColor = null,
    seed = 3,
    rough = 0.22,
    align = 'center',
    cjkFont = null,
  } = opts;

  const arr = Array.isArray(lines) ? lines : [lines];
  const pieces = arr.map((t, i) => chalkLine(t, { size, weight, seed: seed + i * 17, rough, cjkFont }));
  const gap = Math.round(size * 0.42);
  const textW = Math.max(...pieces.map((p) => p.width));
  const textH = pieces.reduce((s, p) => s + p.height, 0) + gap * (pieces.length - 1);

  const arrowSize = Math.round(size * 0.92);
  const arrowW = arrow ? Math.round(arrowSize * 2.3) : 0;
  const W = textW + arrowW + Math.round(size * 0.5);
  const H = textH + Math.round(size * 0.7);
  const [c, ctx] = cvs(W, H);

  // the words
  let y = Math.round(size * 0.35);
  for (const p of pieces) {
    ctx.drawImage(p, arrow === 'left' ? arrowW : 0, y);
    y += p.height + gap;
  }

  // the arrow
  if (arrow) {
    ctx.fillStyle = arrowColor || color;
    ctx.strokeStyle = arrowColor || color;
    /* the head points away from the words: 'left' puts the tip on the left of
       the block, 'right' puts it on the right */
    const ax = arrow === 'left' ? arrowW * 0.74 : W - arrowW * 0.74;
    const ay = H / 2;
    const bx = arrow === 'left' ? arrowW * 0.05 : W - arrowW * 0.05;
    chalkArrow(ctx, ax, ay, bx, ay, { size: arrowSize, seed: seed + 91 });
  }

  // colour it, and let it glow a little so it reads on a dark scene
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const rgb = new THREE.Color(color);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    d[i] = rgb.r * 255;
    d[i + 1] = rgb.g * 255;
    d[i + 2] = rgb.b * 255;
  }
  ctx.putImageData(img, 0, 0);

  if (glow) {
    ctx.globalCompositeOperation = 'source-atop';
    const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.6);
    g.addColorStop(0, glow);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  void align;
  return c;
}

/** the same prompt, as a texture */
export function crayonTexture(lines, opts = {}) {
  return tex(crayonPrompt(lines, opts));
}

/**
 * A soft glow ring, drawn for the edges that mean "this one is live".
 *
 * The coin slot and the screen get one of these when the machine is awake:
 * a hand-traced rectangle of light around the thing you are meant to press.
 */
export function edgeGlowTexture(color = '#7fe3ff') {
  const W = 256, H = 256;
  const [c, ctx] = cvs(W, H);
  const rgb = new THREE.Color(color);

  ctx.strokeStyle = `rgb(${rgb.r * 255 | 0},${rgb.g * 255 | 0},${rgb.b * 255 | 0})`;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 26;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  const rand = rng(29);

  // a rectangle that was drawn by hand, so it is not quite a rectangle
  const m = 22;
  const pts = [[m, m], [W - m, m], [W - m, H - m], [m, H - m], [m, m]];
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const [px, py] = pts[i];
      const jx = px + (rand() - 0.5) * 5;
      const jy = py + (rand() - 0.5) * 5;
      if (i === 0) ctx.moveTo(jx, jy); else ctx.lineTo(jx, jy);
    }
    ctx.globalAlpha = pass ? 0.5 : 1;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return tex(c);
}
