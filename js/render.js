'use strict';
// Draws a comic page onto a 2D canvas context whose units are page units.
// The same function is used for the editor, thumbnails, reading and export.

const SEL_PAD = 10;
const HANDLE_PX = 18; // handle radius in screen pixels
const INK = '#151515';
const BUBBLE_FONT = "'Comic Neue', 'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', 'Trebuchet MS', cursive";
const SFX_FONT = "Bangers, Impact, Haettenschweiler, 'Arial Black', 'Franklin Gothic Heavy', sans-serif";
const EMOJI_FONT = "'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif";

// ---------- asset caches (photos and drawing layers) ----------
let onAssetLoaded = () => {};
let loadingCount = 0;
const imgCache = new Map();
const drawCache = new Map(); // page id -> { canvas, src }

function getImage(src) {
  let e = imgCache.get(src);
  if (!e) {
    const im = new Image();
    e = { im, ok: false };
    imgCache.set(src, e);
    loadingCount++;
    im.onload = () => { e.ok = true; loadingCount--; onAssetLoaded(); };
    im.onerror = () => { loadingCount--; };
    im.src = src;
  }
  return e.ok ? e.im : null;
}

// Returns the canvas holding this page's drawing (pen strokes).
function getDrawingCanvas(page, create) {
  let e = drawCache.get(page.id);
  if (!e) {
    if (!page.drawing && !create) return null;
    const c = document.createElement('canvas');
    c.width = PAGE_W;
    c.height = PAGE_H;
    e = { canvas: c, src: null };
    drawCache.set(page.id, e);
  }
  const want = page.drawing || null;
  if (e.src !== want) {
    e.src = want;
    const g = e.canvas.getContext('2d');
    g.clearRect(0, 0, PAGE_W, PAGE_H);
    if (want) {
      loadingCount++;
      const im = new Image();
      im.onload = () => {
        loadingCount--;
        if (e.src === want) {
          // draw underneath anything drawn while we were loading
          g.save();
          g.globalCompositeOperation = 'destination-over';
          g.drawImage(im, 0, 0, PAGE_W, PAGE_H);
          g.restore();
        }
        onAssetLoaded();
      };
      im.onerror = () => { loadingCount--; };
      im.src = want;
    }
  }
  return e.canvas;
}

// Tell the cache the canvas already matches page.drawing (we just drew it).
function markDrawingCurrent(page) {
  const e = drawCache.get(page.id);
  if (e) e.src = page.drawing || null;
}

function waitForAssets(timeout = 6000) {
  const start = Date.now();
  return new Promise((resolve) => {
    (function check() {
      if (loadingCount <= 0 || Date.now() - start > timeout) resolve();
      else setTimeout(check, 50);
    })();
  });
}

// ---------- helpers ----------
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isDark(hex) {
  if (!hex || hex[0] !== '#' || hex.length !== 7) return false;
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) < 110;
}

function hasTail(it) {
  return it.type === 'speech' || it.type === 'thought' || it.type === 'shout';
}

function tailOutside(it) {
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
  const dx = (it.tx - cx) / (it.w / 2), dy = (it.ty - cy) / (it.h / 2);
  return dx * dx + dy * dy > 1.05;
}

// ---------- text ----------
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    let line = '';
    for (let w of words) {
      // split words that are too long to fit on one line
      while (w.length > 1 && ctx.measureText(w).width > maxW) {
        let k = w.length - 1;
        while (k > 1 && ctx.measureText(w.slice(0, k)).width > maxW) k--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, k));
        w = w.slice(k);
      }
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width <= maxW) line = test;
      else { if (line) out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out;
}

function fitText(ctx, text, maxW, maxH, family, maxSize, weight, lineH = 1.15, minSize = 10) {
  for (let size = Math.floor(maxSize); size >= minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = wrapLines(ctx, text, maxW);
    if (lines.length * size * lineH <= maxH && lines.every((l) => ctx.measureText(l).width <= maxW)) {
      return { size, lines, lineH };
    }
  }
  ctx.font = `${weight} ${minSize}px ${family}`;
  return { size: minSize, lines: wrapLines(ctx, text, maxW), lineH };
}

// ---------- page ----------
function renderPage(ctx, page, opts = {}) {
  ctx.save();
  ctx.fillStyle = page.bg || '#ffffff';
  ctx.fillRect(0, 0, PAGE_W, PAGE_H);

  for (const p of page.panels) {
    ctx.save();
    roundRectPath(ctx, p.x, p.y, p.w, p.h, 8);
    ctx.clip();
    ctx.fillStyle = p.bg || '#ffffff';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    if (p.img) drawPanelImage(ctx, p);
    ctx.restore();
  }

  const dc = getDrawingCanvas(page, false);
  if (dc) ctx.drawImage(dc, 0, 0, PAGE_W, PAGE_H);

  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.lineJoin = 'round';
  for (const p of page.panels) {
    roundRectPath(ctx, p.x, p.y, p.w, p.h, 8);
    ctx.stroke();
  }

  for (const it of page.items) {
    ctx.save();
    drawItem(ctx, it, opts);
    ctx.restore();
  }

  if (opts.selection) drawSelection(ctx, page, opts);
  ctx.restore();
}

function drawPanelImage(ctx, p) {
  const im = getImage(p.img.src);
  if (!im) return;
  const base = Math.max(p.w / im.naturalWidth, p.h / im.naturalHeight);
  const s = base * (p.img.zoom || 1);
  const dw = im.naturalWidth * s, dh = im.naturalHeight * s;
  const dx = p.x + p.w / 2 - dw / 2 + (p.img.ox || 0);
  const dy = p.y + p.h / 2 - dh / 2 + (p.img.oy || 0);
  ctx.drawImage(im, dx, dy, dw, dh);
}

// ---------- items: bubbles, captions, sound effects, stickers ----------
function drawItem(ctx, it, opts) {
  const fill = it.color || '#ffffff';
  switch (it.type) {
    case 'speech':
      drawSpeechShape(ctx, it, fill);
      bubbleText(ctx, it, it.w * 0.72, it.h * 0.66, opts, fill);
      break;
    case 'thought':
      drawThoughtShape(ctx, it, fill);
      bubbleText(ctx, it, it.w * 0.64, it.h * 0.58, opts, fill);
      break;
    case 'shout':
      drawShoutShape(ctx, it, fill);
      bubbleText(ctx, it, it.w * 0.58, it.h * 0.5, opts, fill);
      break;
    case 'caption': {
      const c = it.color || '#fff59d';
      roundRectPath(ctx, it.x, it.y, it.w, it.h, 6);
      ctx.fillStyle = c;
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = INK;
      ctx.stroke();
      bubbleText(ctx, it, it.w - 30, it.h - 20, opts, c);
      break;
    }
    case 'sfx':
    case 'text':
      drawSfx(ctx, it, opts);
      break;
    case 'sticker':
      drawSticker(ctx, it);
      break;
  }
}

function bubbleText(ctx, it, maxW, maxH, opts, fill) {
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2;
  let text = it.text || '';
  let color = isDark(fill) ? '#ffffff' : INK;
  if (!text.trim()) {
    if (!opts.editing) return;
    text = 'Tap twice to type';
    color = isDark(fill) ? 'rgba(255,255,255,0.6)' : '#9e9e9e';
  }
  const maxSize = Math.max(14, Math.min(64, maxH * 0.5));
  const { size, lines, lineH } = fitText(ctx, text, maxW, maxH, BUBBLE_FONT, maxSize, 'bold');
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = size * lineH;
  let y = cy - ((lines.length - 1) * lh) / 2;
  for (const l of lines) { ctx.fillText(l, cx, y); y += lh; }
}

// Draw every outline first, then every fill, so the shapes merge into one.
function strokeThenFill(ctx, paths, fill, lw) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  for (const p of paths) { p(); ctx.stroke(); }
  ctx.fillStyle = fill;
  for (const p of paths) { p(); ctx.fill(); }
}

function tailBase(it, cx, cy, rx, ry, spread) {
  const a = Math.atan2((it.ty - cy) / ry, (it.tx - cx) / rx);
  return [
    [cx + rx * Math.cos(a - spread), cy + ry * Math.sin(a - spread)],
    [cx + rx * Math.cos(a + spread), cy + ry * Math.sin(a + spread)],
  ];
}

function tailSpread(rx, ry) {
  return Math.max(0.12, Math.min(0.4, 40 / ((rx + ry) / 2)));
}

function drawSpeechShape(ctx, it, fill) {
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2, rx = it.w / 2, ry = it.h / 2;
  const paths = [() => { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); }];
  if (tailOutside(it)) {
    const [b1, b2] = tailBase(it, cx, cy, rx * 0.9, ry * 0.9, tailSpread(rx, ry));
    const mx = (b1[0] + b2[0]) / 2, my = (b1[1] + b2[1]) / 2;
    paths.push(() => {
      ctx.beginPath();
      ctx.moveTo(b1[0], b1[1]);
      ctx.quadraticCurveTo((b1[0] + mx) / 2 + (it.tx - mx) * 0.45, (b1[1] + my) / 2 + (it.ty - my) * 0.45, it.tx, it.ty);
      ctx.quadraticCurveTo((b2[0] + mx) / 2 + (it.tx - mx) * 0.55, (b2[1] + my) / 2 + (it.ty - my) * 0.55, b2[0], b2[1]);
      ctx.closePath();
    });
  }
  strokeThenFill(ctx, paths, fill, 10);
}

function drawThoughtShape(ctx, it, fill) {
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2, rx = it.w / 2, ry = it.h / 2;
  const n = Math.max(7, Math.round((rx + ry) / 26));
  const r = Math.min((Math.PI * (rx + ry) / n) * 0.55, rx * 0.6, ry * 0.6);
  const ex = Math.max(1, rx - r), ey = Math.max(1, ry - r);
  const rand = rng(hashSeed(it.id));
  const paths = [() => { ctx.beginPath(); ctx.ellipse(cx, cy, ex, ey, 0, 0, Math.PI * 2); }];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.88 + rand() * 0.22);
    const px = cx + ex * Math.cos(a), py = cy + ey * Math.sin(a);
    paths.push(() => { ctx.beginPath(); ctx.arc(px, py, rr, 0, Math.PI * 2); });
  }
  strokeThenFill(ctx, paths, fill, 8);

  if (tailOutside(it)) {
    const a = Math.atan2((it.ty - cy) / ry, (it.tx - cx) / rx);
    const sx = cx + rx * Math.cos(a), sy = cy + ry * Math.sin(a);
    const base = Math.max(9, Math.min(rx, ry) * 0.17);
    [[0.25, 1], [0.6, 0.7], [0.92, 0.45]].forEach(([t, k]) => {
      const x = sx + (it.tx - sx) * t, y = sy + (it.ty - sy) * t;
      strokeThenFill(ctx, [() => { ctx.beginPath(); ctx.arc(x, y, base * k, 0, Math.PI * 2); }], fill, 6);
    });
  }
}

function drawShoutShape(ctx, it, fill) {
  const cx = it.x + it.w / 2, cy = it.y + it.h / 2, rx = it.w / 2, ry = it.h / 2;
  const n = Math.max(10, Math.round((rx + ry) / 22));
  const rand = rng(hashSeed(it.id));
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const k = i % 2 === 0 ? 0.92 + rand() * 0.08 : 0.68 + rand() * 0.08;
    pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
  }
  const paths = [() => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }];
  if (tailOutside(it)) {
    const [b1, b2] = tailBase(it, cx, cy, rx * 0.62, ry * 0.62, tailSpread(rx, ry) * 0.9);
    // a zig-zag lightning tail
    const mx = (b1[0] + b2[0]) / 2, my = (b1[1] + b2[1]) / 2;
    const dx = it.tx - mx, dy = it.ty - my;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const k = Math.min(30, len * 0.12);
    paths.push(() => {
      ctx.beginPath();
      ctx.moveTo(b1[0], b1[1]);
      ctx.lineTo(mx + dx * 0.55 + nx * k, my + dy * 0.55 + ny * k);
      ctx.lineTo(it.tx, it.ty);
      ctx.lineTo(mx + dx * 0.45 - nx * k * 0.2, my + dy * 0.45 - ny * k * 0.2);
      ctx.lineTo(b2[0], b2[1]);
      ctx.closePath();
    });
  }
  strokeThenFill(ctx, paths, fill, 8);
}

function drawSfx(ctx, it, opts) {
  let text = (it.text || '').trim();
  let placeholder = false;
  if (!text) {
    if (!opts.editing) return;
    text = it.type === 'text' ? 'WORDS' : 'POW!';
    placeholder = true;
  }
  ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
  ctx.rotate(((it.rot || 0) * Math.PI) / 180);
  if (placeholder) ctx.globalAlpha = 0.4;
  const { size, lines, lineH } = fitText(ctx, text, it.w * 0.86, it.h * 0.9, SFX_FONT, Math.min(300, it.h * 1.1), '', 0.95);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lh = size * lineH;
  let y = -((lines.length - 1) * lh) / 2;
  for (const l of lines) {
    ctx.lineWidth = size * 0.26;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeText(l, 0, y);
    ctx.lineWidth = size * 0.13;
    ctx.strokeStyle = INK;
    ctx.strokeText(l, 0, y);
    ctx.fillStyle = it.color || '#ffeb3b';
    ctx.fillText(l, 0, y);
    y += lh;
  }
}

function drawSticker(ctx, it) {
  ctx.translate(it.x + it.w / 2, it.y + it.h / 2);
  ctx.rotate(((it.rot || 0) * Math.PI) / 180);
  const s = Math.min(it.w, it.h) * 0.82;
  ctx.font = `${s}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.fillText(it.text || '⭐', 0, s * 0.06);
}

// ---------- selection handles (editor only) ----------
function drawHandle(ctx, x, y, r, color, label) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = r * 0.22;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  if (label) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${r * 1.2}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + r * 0.05);
  }
}

function drawSelection(ctx, page, opts) {
  const px = opts.px || 1;
  const sel = opts.selection;
  ctx.save();
  if (sel.kind === 'panel') {
    const p = page.panels[sel.index];
    if (p) {
      ctx.lineWidth = 6 * px;
      ctx.strokeStyle = '#2196f3';
      ctx.setLineDash([14 * px, 10 * px]);
      ctx.strokeRect(p.x + 8, p.y + 8, p.w - 16, p.h - 16);
    }
  } else if (sel.kind === 'item') {
    const it = page.items.find((i) => i.id === sel.id);
    if (it) {
      ctx.lineWidth = 3 * px;
      ctx.strokeStyle = '#2196f3';
      ctx.setLineDash([10 * px, 7 * px]);
      ctx.strokeRect(it.x - SEL_PAD, it.y - SEL_PAD, it.w + 2 * SEL_PAD, it.h + 2 * SEL_PAD);
      ctx.setLineDash([]);
      const r = HANDLE_PX * px;
      drawHandle(ctx, it.x + it.w + SEL_PAD, it.y + it.h + SEL_PAD, r, '#2196f3', '⤡');
      if (hasTail(it)) drawHandle(ctx, it.tx, it.ty, r, '#ff9800', '');
    }
  }
  ctx.restore();
}
