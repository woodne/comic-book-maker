'use strict';
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

  const COLORS = [
    '#151515', '#ffffff', '#9e9e9e', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#00bcd4',
    '#1e88e5', '#3949ab', '#8e24aa', '#ec407a', '#8d6e63', '#ffcc99', '#c68642', '#a5d6a7',
  ];
  const SIZES = [{ label: 'Thin', v: 5 }, { label: 'Medium', v: 12 }, { label: 'Thick', v: 26 }];
  const SFX_WORDS = ['POW!', 'BOOM!', 'ZAP!', 'BAM!', 'WOW!', 'CRASH!', 'WHOOSH!', 'KAPOW!', 'SPLAT!',
    'ZOOM!', 'BONK!', 'ROAR!', 'HA HA!', 'OOPS!', 'YUM!', 'ZZZ...', 'THE END'];
  const STICKERS = ['😀', '😂', '😎', '😱', '😡', '😢', '🥳', '😴', '🤖', '👽', '👻', '💀', '🦖', '🐉',
    '🐶', '🐱', '🦄', '🦈', '🐙', '🦁', '🚀', '🛸', '⭐', '⚡', '🔥', '💧', '❤️', '💩', '🍕', '🍦',
    '⚽', '🏆', '💎', '🌈', '☀️', '🌙', '🏰', '🌋', '🚗', '🚂', '🦸', '🦹', '🧙', '🥷', '🎁', '💡',
    '❓', '❗', '💤', '💨', '💦', '🎈', '🗡️', '🛡️'];
  const ITEM_SIZES = {
    speech: [320, 190], thought: [320, 200], shout: [340, 220],
    caption: [420, 110], text: [560, 150], sfx: [380, 170], sticker: [170, 170],
  };
  const TEXT_TITLES = {
    speech: '💬 What do they say?', thought: '💭 What are they thinking?', shout: '🗯️ What do they shout?',
    caption: '📜 What happens in the story?', text: '🔤 What words?', sfx: '💥 What sound is it?',
  };

  // ---------- state ----------
  const state = {
    comic: null,
    pageIndex: 0,
    tool: 'move',
    color: '#151515',
    size: 12,
    selection: null, // {kind:'item', id} | {kind:'panel', index}
    focus: null, // index of the box shown full screen, or null for the whole page
    undo: [],
    redo: [],
  };
  // The part of the page on screen (in page units) and how big it is drawn.
  const view = { scale: 0.5, dpr: 1, ox: 0, oy: 0, w: PAGE_W, h: PAGE_H };
  const FOCUS_MARGIN = 30;
  let drag = null;
  let lastTap = { id: null, t: 0 };
  let pendingPanel = -1;

  const canvas = $('#pageCanvas');
  const ctx = canvas.getContext('2d');
  const canvasWrap = $('#canvasWrap');
  const contextBar = $('#contextBar');

  const curPage = () => state.comic.pages[state.pageIndex];
  const findItem = (id) => curPage().items.find((i) => i.id === id);
  const selItem = () => (state.selection && state.selection.kind === 'item' ? findItem(state.selection.id) : null);

  // ---------- small UI helpers ----------
  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }

  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }
  $$('.modal-close').forEach((b) => b.addEventListener('click', () => (b.closest('.modal').hidden = true)));
  $$('.modal').forEach((m) => m.addEventListener('pointerdown', (e) => {
    if (e.target === m && m.id !== 'cameraModal' && m.id !== 'readModal') m.hidden = true;
  }));

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function safeName(s) {
    return (s || 'comic').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'comic';
  }

  // ---------- model ----------
  function newPage(layoutId) {
    return {
      id: uid(),
      layout: layoutId,
      bg: '#ffffff',
      panels: layoutRects(layoutId).map((r) => ({ ...r, bg: '#ffffff', img: null })),
      items: [],
      drawing: null,
    };
  }

  function newComic() {
    const cover = newPage('cover');
    cover.items.push({ id: uid(), type: 'sfx', x: 70, y: 40, w: 860, h: 190, text: 'MY COMIC', color: '#ffeb3b', rot: -3 });
    return { id: uid(), title: 'My Comic', created: Date.now(), updated: Date.now(), pages: [cover] };
  }

  function makeItem(type, cx, cy, extra) {
    const [w, h] = ITEM_SIZES[type];
    const it = { id: uid(), type, x: cx - w / 2, y: cy - h / 2, w, h, text: '', color: null, rot: 0 };
    if (hasTail(it)) { it.tx = cx - w * 0.2; it.ty = cy + h / 2 + 110; }
    if (type === 'sfx') { it.color = '#ffeb3b'; it.rot = -8; }
    if (type === 'caption') it.color = '#fff59d';
    if (type === 'text') it.color = '#ffeb3b';
    Object.assign(it, extra || {});
    // keep it on the page
    it.x = Math.max(10, Math.min(PAGE_W - it.w - 10, it.x));
    it.y = Math.max(10, Math.min(PAGE_H - it.h - 10, it.y));
    if (hasTail(it)) it.ty = Math.min(PAGE_H - 10, it.ty);
    return it;
  }

  function clonePage(p) {
    return {
      ...p,
      panels: p.panels.map((x) => ({ ...x, img: x.img ? { ...x.img } : null })),
      items: p.items.map((i) => ({ ...i })),
    };
  }

  // ---------- undo / redo ----------
  function snapshot() {
    return { pages: state.comic.pages.map(clonePage), pageIndex: state.pageIndex };
  }

  function pushUndo() {
    state.undo.push(snapshot());
    if (state.undo.length > 40) state.undo.shift();
    state.redo = [];
    updateUndoButtons();
  }

  function restore(s) {
    state.comic.pages = s.pages;
    state.pageIndex = Math.min(s.pageIndex, s.pages.length - 1);
    state.selection = null;
    if (state.focus != null && !curPage().panels[state.focus]) state.focus = null;
    layoutCanvas();
    renderPageStrip();
    updateContextBar();
    markDirty();
  }

  function undo() {
    if (!state.undo.length) { toast('Nothing to undo!'); return; }
    state.redo.push(snapshot());
    restore(state.undo.pop());
  }

  function redo() {
    if (!state.redo.length) return;
    state.undo.push(snapshot());
    restore(state.redo.pop());
  }

  function updateUndoButtons() {
    $('#btnUndo').disabled = !state.undo.length;
    $('#btnRedo').disabled = !state.redo.length;
  }

  // ---------- saving ----------
  let saveTimer = null;
  let thumbTimer = null;

  function markDirty() {
    requestRender();
    scheduleSave();
    scheduleThumbs();
    updateUndoButtons();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 800);
  }

  function makeThumb(page, w = 240) {
    const c = document.createElement('canvas');
    const s = w / PAGE_W;
    c.width = w;
    c.height = Math.round(PAGE_H * s);
    const g = c.getContext('2d');
    g.setTransform(s, 0, 0, s, 0, 0);
    renderPage(g, page, {});
    return c.toDataURL('image/jpeg', 0.75);
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    const c = state.comic;
    if (!c) return;
    c.updated = Date.now();
    try {
      await Store.saveComic(c, { id: c.id, title: c.title, updated: c.updated, pages: c.pages.length, thumb: makeThumb(c.pages[0]) });
    } catch (err) {
      console.error(err);
      toast('😬 Uh oh, the comic could not be saved. Try making a backup file!');
    }
  }

  function flushSave() {
    return saveTimer ? saveNow() : Promise.resolve();
  }

  window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) saveNow(); });

  // ---------- main canvas ----------
  let renderQueued = false;
  function requestRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => { renderQueued = false; renderMain(); });
  }

  function renderMain() {
    if (!state.comic || $('#editor').hidden) return;
    const k = view.scale * view.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(k, 0, 0, k, -view.ox * k, -view.oy * k);
    const showSel = state.tool === 'move' ? state.selection : null;
    const page = curPage();
    renderPage(ctx, page, { selection: showSel, px: 1 / view.scale, editing: true });
    const fp = focusPanel();
    if (fp) {
      // fade everything outside the box being worked on
      ctx.save();
      roundRectPath(ctx, fp.x - 4, fp.y - 4, fp.w + 8, fp.h + 8, 10);
      ctx.rect(view.ox, view.oy, view.w, view.h);
      ctx.fillStyle = 'rgba(251, 233, 198, 0.75)';
      ctx.fill('evenodd');
      ctx.restore();
    }
  }

  function focusPanel() {
    if (state.focus == null || !state.comic) return null;
    return curPage().panels[state.focus] || null;
  }

  function layoutCanvas() {
    const fp = focusPanel();
    // the focus bar takes 58px at the top of the canvas area
    const w = canvasWrap.clientWidth - 24, h = canvasWrap.clientHeight - 24 - (fp ? 58 : 0);
    if (w <= 0 || h <= 0) return;
    if (fp) {
      view.ox = Math.max(0, fp.x - FOCUS_MARGIN);
      view.oy = Math.max(0, fp.y - FOCUS_MARGIN);
      view.w = Math.min(PAGE_W, fp.x + fp.w + FOCUS_MARGIN) - view.ox;
      view.h = Math.min(PAGE_H, fp.y + fp.h + FOCUS_MARGIN) - view.oy;
    } else {
      view.ox = 0; view.oy = 0; view.w = PAGE_W; view.h = PAGE_H;
    }
    const s = Math.max(0.05, Math.min(w / view.w, h / view.h));
    view.scale = s;
    // keep the drawing buffer a sensible size when a small box is blown up
    view.dpr = Math.min(window.devicePixelRatio || 1, 3, 4096 / (Math.max(view.w, view.h) * s));
    canvas.style.width = Math.round(view.w * s) + 'px';
    canvas.style.height = Math.round(view.h * s) + 'px';
    canvas.width = Math.round(view.w * s * view.dpr);
    canvas.height = Math.round(view.h * s * view.dpr);
    canvasWrap.classList.toggle('focused', !!fp);
    $('#focusBar').hidden = !fp;
    if (fp) {
      const n = curPage().panels.length;
      $('#focusPrev').disabled = state.focus <= 0;
      $('#focusNext').disabled = state.focus >= n - 1;
      $('#focusLabel').textContent = `Box ${state.focus + 1} / ${n}`;
    }
    renderMain();
  }
  new ResizeObserver(layoutCanvas).observe(canvasWrap);

  onAssetLoaded = () => { requestRender(); scheduleThumbs(); };

  // ---------- hit testing ----------
  function toPage(e) {
    const r = canvas.getBoundingClientRect();
    return { x: view.ox + ((e.clientX - r.left) / r.width) * view.w, y: view.oy + ((e.clientY - r.top) / r.height) * view.h };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function itemAt(p) {
    const items = curPage().items;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (p.x >= it.x - 6 && p.x <= it.x + it.w + 6 && p.y >= it.y - 6 && p.y <= it.y + it.h + 6) return it;
    }
    return null;
  }

  function panelAt(p) {
    return curPage().panels.findIndex((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
  }

  // ---------- pointer input ----------
  canvas.addEventListener('pointerdown', (e) => {
    if (drag) return; // ignore a second finger
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    const p = toPage(e);
    const page = curPage();

    if (state.tool === 'draw' || state.tool === 'erase') { startStroke(e, p); return; }
    if (state.tool === 'fill') { fillAt(p); return; }

    // Move tool
    const sel = selItem();
    const R = (HANDLE_PX / view.scale) * 1.5;
    if (sel) {
      if (hasTail(sel) && dist(p, { x: sel.tx, y: sel.ty }) < R) {
        drag = { kind: 'tail', id: sel.id, pid: e.pointerId, start: p };
        return;
      }
      if (dist(p, { x: sel.x + sel.w + SEL_PAD, y: sel.y + sel.h + SEL_PAD }) < R) {
        drag = { kind: 'resize', id: sel.id, pid: e.pointerId, start: p, orig: { w: sel.w, h: sel.h } };
        return;
      }
    }

    const it = itemAt(p);
    if (it) {
      const now = performance.now();
      const isDouble = lastTap.id === it.id && now - lastTap.t < 450;
      lastTap = { id: it.id, t: now };
      select({ kind: 'item', id: it.id });
      if (isDouble && it.type !== 'sticker') { openTextEditor(it); return; }
      drag = { kind: 'item', id: it.id, pid: e.pointerId, start: p, orig: { x: it.x, y: it.y, tx: it.tx, ty: it.ty } };
      return;
    }
    const pi = panelAt(p);
    const tapId = pi >= 0 ? 'panel-' + pi : null;
    const nowT = performance.now();
    const panelDouble = tapId && lastTap.id === tapId && nowT - lastTap.t < 450;
    lastTap = { id: tapId, t: nowT };
    if (panelDouble && state.focus !== pi) { enterFocus(pi); return; }

    if (pi >= 0) {
      select({ kind: 'panel', index: pi });
      const img = page.panels[pi].img;
      if (img) drag = { kind: 'pan', index: pi, pid: e.pointerId, start: p, orig: { ox: img.ox || 0, oy: img.oy || 0 } };
      return;
    }
    select(null);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (drag.kind === 'stroke') { continueStroke(e); return; }
    const p = toPage(e);
    const dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) * view.scale < 4) return;
      drag.moved = true;
      pushUndo();
    }
    const page = curPage();
    if (drag.kind === 'pan') {
      const img = page.panels[drag.index].img;
      img.ox = drag.orig.ox + dx;
      img.oy = drag.orig.oy + dy;
    } else {
      const it = findItem(drag.id);
      if (!it) return;
      if (drag.kind === 'item') {
        it.x = drag.orig.x + dx;
        it.y = drag.orig.y + dy;
        if (hasTail(it)) { it.tx = drag.orig.tx + dx; it.ty = drag.orig.ty + dy; }
      } else if (drag.kind === 'tail') {
        it.tx = Math.max(0, Math.min(PAGE_W, p.x));
        it.ty = Math.max(0, Math.min(PAGE_H, p.y));
      } else if (drag.kind === 'resize') {
        if (it.type === 'sticker') {
          const s = Math.max(60, drag.orig.w + (dx + dy) / 2);
          it.w = it.h = s;
        } else {
          it.w = Math.max(80, drag.orig.w + dx);
          it.h = Math.max(50, drag.orig.h + dy);
        }
      }
    }
    requestRender();
  });

  function endPointer(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    if (drag.kind === 'stroke') endStroke();
    else if (drag.moved) markDirty();
    drag = null;
  }
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  canvas.addEventListener('wheel', (e) => {
    if (state.tool !== 'move') return;
    const pi = panelAt(toPage(e));
    if (pi < 0 || !curPage().panels[pi].img) return;
    e.preventDefault();
    select({ kind: 'panel', index: pi });
    zoomPhoto(pi, e.deltaY < 0 ? 1.08 : 1 / 1.08, true);
  }, { passive: false });

  // ---------- drawing ----------
  function startStroke(e, p) {
    const page = curPage();
    pushUndo();
    const dc = getDrawingCanvas(page, true);
    const pi = panelAt(p);
    const erase = state.tool === 'erase';
    drag = {
      kind: 'stroke', pid: e.pointerId, page,
      g: dc.getContext('2d'),
      clip: pi >= 0 ? page.panels[pi] : null,
      erase,
      color: state.color,
      size: erase ? state.size * 2.5 : state.size,
      last: p, lastMid: p,
    };
    withStrokeStyle(drag, (g) => {
      g.beginPath();
      g.arc(p.x, p.y, drag.size / 2, 0, Math.PI * 2);
      g.fill();
    });
    requestRender();
  }

  function withStrokeStyle(d, fn) {
    const g = d.g;
    g.save();
    if (d.clip) { g.beginPath(); g.rect(d.clip.x, d.clip.y, d.clip.w, d.clip.h); g.clip(); }
    g.globalCompositeOperation = d.erase ? 'destination-out' : 'source-over';
    g.strokeStyle = g.fillStyle = d.erase ? '#000' : d.color;
    g.lineWidth = d.size;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    fn(g);
    g.restore();
  }

  function continueStroke(e) {
    let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
    if (!evs.length) evs = [e];
    withStrokeStyle(drag, (g) => {
      for (const ev of evs) {
        const p = toPage(ev);
        const mid = { x: (drag.last.x + p.x) / 2, y: (drag.last.y + p.y) / 2 };
        g.beginPath();
        g.moveTo(drag.lastMid.x, drag.lastMid.y);
        g.quadraticCurveTo(drag.last.x, drag.last.y, mid.x, mid.y);
        g.stroke();
        drag.last = p;
        drag.lastMid = mid;
      }
    });
    requestRender();
  }

  function endStroke() {
    const d = drag;
    withStrokeStyle(d, (g) => {
      g.beginPath();
      g.moveTo(d.lastMid.x, d.lastMid.y);
      g.lineTo(d.last.x, d.last.y);
      g.stroke();
    });
    d.page.drawing = d.g.canvas.toDataURL('image/png');
    markDrawingCurrent(d.page);
    markDirty();
  }

  function fillAt(p) {
    const page = curPage();
    const pi = panelAt(p);
    pushUndo();
    if (pi >= 0) page.panels[pi].bg = state.color;
    else page.bg = state.color;
    markDirty();
  }

  // ---------- full-screen box ----------
  function enterFocus(i) {
    if (!curPage().panels[i]) return;
    state.focus = i;
    if (state.tool === 'move') state.selection = { kind: 'panel', index: i };
    updateContextBar();
    layoutCanvas();
  }

  function exitFocus() {
    if (state.focus == null) return;
    state.focus = null;
    updateContextBar();
    layoutCanvas();
  }

  $('#focusExit').addEventListener('click', exitFocus);
  $('#focusPrev').addEventListener('click', () => enterFocus(state.focus - 1));
  $('#focusNext').addEventListener('click', () => enterFocus(state.focus + 1));

  // ---------- tools & selection ----------
  function setTool(t) {
    state.tool = t;
    if (t !== 'move') state.selection = null;
    $$('#toolbox [data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
    canvas.dataset.tool = t;
    updateContextBar();
    requestRender();
  }

  function select(sel) {
    state.selection = sel;
    updateContextBar();
    requestRender();
  }

  $$('#toolbox [data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $$('#toolbox [data-add]').forEach((b) => b.addEventListener('click', () => onAddClicked(b.dataset.add)));

  function placementCenter() {
    const page = curPage();
    const sel = state.selection;
    const fp = focusPanel();
    if (fp) return { x: fp.x + fp.w / 2, y: fp.y + fp.h * 0.35 };
    if (sel && sel.kind === 'panel' && page.panels[sel.index]) {
      const p = page.panels[sel.index];
      return { x: p.x + p.w / 2, y: p.y + p.h * 0.35 };
    }
    const n = page.items.length % 4;
    return { x: 500 + (n % 2 ? 80 : -80), y: 450 + n * 120 };
  }

  function addItem(type, extra) {
    const page = curPage();
    const c = placementCenter();
    pushUndo();
    const it = makeItem(type, c.x, c.y, extra);
    page.items.push(it);
    setTool('move');
    select({ kind: 'item', id: it.id });
    markDirty();
    return it;
  }

  function onAddClicked(type) {
    if (type === 'sfx') { openModal('#sfxModal'); return; }
    if (type === 'sticker') { openModal('#stickerModal'); return; }
    const it = addItem(type);
    openTextEditor(it);
  }

  // ---------- context bar (options for the current tool / selection) ----------
  function ctxButton(html, onClick, cls = 'btn small') {
    const b = el('button', cls, html);
    b.addEventListener('click', onClick);
    contextBar.appendChild(b);
    return b;
  }

  function ctxPalette(current, onPick) {
    const wrap = el('div', 'palette');
    COLORS.forEach((c) => {
      const b = el('button', 'swatch' + (c === current ? ' active' : ''));
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => onPick(c));
      wrap.appendChild(b);
    });
    contextBar.appendChild(wrap);
  }

  function ctxLabel(text) {
    contextBar.appendChild(el('span', 'hint', text));
  }

  function updateContextBar() {
    contextBar.innerHTML = '';
    if (!state.comic) return;
    const t = state.tool;
    const page = curPage();

    if (t === 'draw' || t === 'erase' || t === 'fill') {
      if (t !== 'fill') {
        const sizes = el('div', 'sizes');
        SIZES.forEach((s) => {
          const shown = t === 'erase' ? s.v * 2.5 : s.v;
          const b = el('button', 'size-btn' + (state.size === s.v ? ' active' : ''), `<i style="width:${Math.min(40, shown * 1.2)}px;height:${Math.min(40, shown * 1.2)}px;background:${t === 'erase' ? '#bbb' : state.color}"></i>`);
          b.title = s.label;
          b.addEventListener('click', () => { state.size = s.v; updateContextBar(); });
          sizes.appendChild(b);
        });
        contextBar.appendChild(sizes);
      }
      if (t !== 'erase') ctxPalette(state.color, (c) => { state.color = c; updateContextBar(); });
      if (t !== 'fill') {
        if (page.drawing) {
          ctxButton('🧹 Clear all drawing', () => {
            if (!confirm('Rub out ALL the drawing on this page?')) return;
            pushUndo();
            page.drawing = null;
            markDirty();
            updateContextBar();
          });
        }
      } else {
        ctxLabel('Tap a box to paint it!');
      }
      return;
    }

    const sel = state.selection;
    if (!sel) {
      ctxLabel('👆 Tap a box or a bubble to pick it. Use ✏️ to draw!');
      return;
    }

    if (sel.kind === 'panel') {
      const panel = page.panels[sel.index];
      if (!panel) return;
      if (state.focus !== sel.index) ctxButton('⛶ Make it big', () => enterFocus(sel.index), 'btn small focus-btn');
      ctxButton('📷 Take photo', () => startCamera(sel.index));
      ctxButton('🖼️ Add picture', () => startPicture(sel.index));
      if (panel.img) {
        ctxButton('🔍 Bigger', () => zoomPhoto(sel.index, 1.15));
        ctxButton('🔎 Smaller', () => zoomPhoto(sel.index, 1 / 1.15));
        ctxButton('❌ Remove picture', () => {
          pushUndo();
          panel.img = null;
          markDirty();
          updateContextBar();
        });
        ctxLabel('Drag the picture to move it');
      }
      return;
    }

    const it = selItem();
    if (!it) return;
    if (it.type !== 'sticker') ctxButton('✏️ Change words', () => openTextEditor(it));
    ctxButton('🗑️ Delete', deleteSelected, 'btn small danger');
    if (it.type === 'sticker') ctxButton('🔁 Swap sticker', () => { swapStickerId = it.id; openModal('#stickerModal'); });
    if (it.type !== 'sticker') {
      ctxPalette(it.color || (it.type === 'caption' ? '#fff59d' : '#ffffff'), (c) => {
        pushUndo();
        it.color = c;
        markDirty();
        updateContextBar();
      });
    }
    if (it.type === 'sfx' || it.type === 'text' || it.type === 'sticker') {
      ctxButton('↺ Tilt', () => { pushUndo(); it.rot = (it.rot || 0) - 10; markDirty(); });
      ctxButton('↻ Tilt', () => { pushUndo(); it.rot = (it.rot || 0) + 10; markDirty(); });
    }
    ctxButton('⬆️ To front', () => {
      pushUndo();
      page.items = page.items.filter((i) => i !== it).concat([it]);
      markDirty();
    });
    ctxButton('📄 Copy', () => {
      pushUndo();
      const copy = { ...it, id: uid(), x: it.x + 40, y: it.y + 40 };
      if (hasTail(copy)) { copy.tx += 40; copy.ty += 40; }
      page.items.push(copy);
      select({ kind: 'item', id: copy.id });
      markDirty();
    });
  }

  function deleteSelected() {
    const it = selItem();
    if (!it) return;
    pushUndo();
    curPage().items = curPage().items.filter((i) => i !== it);
    select(null);
    markDirty();
  }

  // ---------- text editing ----------
  let textTargetId = null;
  const textInput = $('#textInput');

  function openTextEditor(it) {
    textTargetId = it.id;
    textInput.value = it.text || '';
    $('#textModalTitle').textContent = TEXT_TITLES[it.type] || 'Type the words';
    openModal('#textModal');
    setTimeout(() => { textInput.focus(); textInput.select(); }, 60);
  }

  function commitText() {
    const it = findItem(textTargetId);
    const value = textInput.value.trim();
    if (it && it.text !== value) {
      pushUndo();
      it.text = value;
      markDirty();
    }
    stopListening();
    closeModal('#textModal');
  }
  $('#btnTextOk').addEventListener('click', commitText);
  textInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commitText(); }
  });

  // Speech-to-text, so a young writer can just say the words.
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  const micBtn = $('#btnMic');
  if (!SR) micBtn.hidden = true;
  function stopListening() {
    if (recognizer) { try { recognizer.stop(); } catch (_) { /* ignore */ } }
  }
  micBtn.addEventListener('click', () => {
    if (recognizer) { stopListening(); return; }
    recognizer = new SR();
    recognizer.lang = navigator.language || 'en-US';
    recognizer.interimResults = false;
    recognizer.onresult = (e) => {
      const said = e.results[0][0].transcript;
      textInput.value = (textInput.value ? textInput.value.trimEnd() + ' ' : '') + said;
    };
    recognizer.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast('🎤 I could not hear that. Try again!'); };
    recognizer.onend = () => {
      recognizer = null;
      micBtn.classList.remove('listening');
      micBtn.querySelector('span').textContent = 'Say it';
    };
    micBtn.classList.add('listening');
    micBtn.querySelector('span').textContent = 'Listening...';
    try { recognizer.start(); } catch (_) { recognizer = null; }
  });

  // ---------- sound effects & stickers ----------
  const sfxGrid = $('#sfxGrid');
  SFX_WORDS.forEach((w, i) => {
    const b = el('button', 'word-btn', w);
    b.style.background = COLORS[3 + (i % 9)];
    b.addEventListener('click', () => {
      closeModal('#sfxModal');
      addItem('sfx', { text: w, color: ['#ffeb3b', '#ff5252', '#40c4ff', '#69f0ae', '#ffab40'][i % 5] });
    });
    sfxGrid.appendChild(b);
  });
  function addCustomSfx() {
    const v = $('#sfxCustom').value.trim();
    if (!v) { $('#sfxCustom').focus(); return; }
    closeModal('#sfxModal');
    $('#sfxCustom').value = '';
    addItem('sfx', { text: v.toUpperCase() });
  }
  $('#btnSfxCustom').addEventListener('click', addCustomSfx);
  $('#sfxCustom').addEventListener('keydown', (e) => { if (e.key === 'Enter') addCustomSfx(); });

  let swapStickerId = null;
  const stickerGrid = $('#stickerGrid');
  STICKERS.forEach((s) => {
    const b = el('button', 'sticker-btn', s);
    b.addEventListener('click', () => {
      closeModal('#stickerModal');
      const existing = swapStickerId && findItem(swapStickerId);
      swapStickerId = null;
      if (existing) {
        pushUndo();
        existing.text = s;
        markDirty();
      } else {
        addItem('sticker', { text: s });
      }
    });
    stickerGrid.appendChild(b);
  });
  $('#stickerModal .modal-close').addEventListener('click', () => (swapStickerId = null));

  // ---------- photos ----------
  function targetPanel() {
    const page = curPage();
    const sel = state.selection;
    if (focusPanel()) return state.focus;
    if (sel && sel.kind === 'panel' && page.panels[sel.index]) return sel.index;
    if (!page.panels.length) {
      toast('This page has no boxes! Tap 🔲 Boxes to add some.');
      return -1;
    }
    const empty = page.panels.findIndex((p) => !p.img);
    if (empty >= 0) return empty;
    setTool('move');
    toast('👆 Tap a box first, then add your picture!');
    return -1;
  }

  function putImage(pi, src) {
    const page = curPage();
    const panel = page.panels[pi];
    if (!panel) return;
    pushUndo();
    panel.img = { src, ox: 0, oy: 0, zoom: 1 };
    setTool('move');
    select({ kind: 'panel', index: pi });
    markDirty();
  }

  function zoomPhoto(pi, factor, quiet) {
    const img = curPage().panels[pi].img;
    if (!img) return;
    if (!quiet || !drag) pushUndo();
    img.zoom = Math.max(1, Math.min(6, (img.zoom || 1) * factor));
    markDirty();
  }

  function startCamera(pi) {
    if (pi == null) pi = targetPanel();
    if (pi < 0) return;
    pendingPanel = pi;
    Camera.open((src) => putImage(pendingPanel, src), () => $('#cameraInput').click());
  }

  function startPicture(pi) {
    if (pi == null) pi = targetPanel();
    if (pi < 0) return;
    pendingPanel = pi;
    $('#pictureInput').click();
  }

  async function onFilePicked(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      putImage(pendingPanel, await fileToImageSrc(file));
    } catch (err) {
      toast("Hmm, that doesn't look like a picture.");
    }
  }
  $('#pictureInput').addEventListener('change', onFilePicked);
  $('#cameraInput').addEventListener('change', onFilePicked);
  $('#btnCamera').addEventListener('click', () => startCamera());
  $('#btnPicture').addEventListener('click', () => startPicture());

  // ---------- layouts ----------
  function buildLayoutGrid() {
    const grid = $('#layoutGrid');
    grid.innerHTML = '';
    LAYOUTS.forEach((L) => {
      const b = el('button', 'layout-btn' + (curPage().layout === L.id ? ' active' : ''));
      const c = document.createElement('canvas');
      c.width = 100;
      c.height = 140;
      const g = c.getContext('2d');
      g.scale(0.1, 0.1);
      g.fillStyle = '#fff';
      g.fillRect(0, 0, PAGE_W, PAGE_H);
      g.lineWidth = 24;
      g.strokeStyle = INK;
      g.fillStyle = '#e3f2fd';
      layoutRects(L.id).forEach((r) => { g.fillRect(r.x, r.y, r.w, r.h); g.strokeRect(r.x, r.y, r.w, r.h); });
      b.appendChild(c);
      b.appendChild(el('span', '', L.name));
      b.addEventListener('click', () => { applyLayout(L.id); closeModal('#layoutModal'); });
      grid.appendChild(b);
    });
  }

  function applyLayout(id) {
    const page = curPage();
    const old = page.panels;
    const lost = old.slice(layoutRects(id).length).some((p) => p.img);
    pushUndo();
    page.panels = layoutRects(id).map((r, i) => ({
      ...r,
      bg: old[i] ? old[i].bg : '#ffffff',
      img: old[i] && old[i].img ? { ...old[i].img } : null,
    }));
    page.layout = id;
    state.selection = null;
    if (state.focus != null) { state.focus = null; layoutCanvas(); }
    updateContextBar();
    markDirty();
    if (lost) toast('Some pictures did not fit. Tap ↩️ Undo to get them back!');
  }

  $('#btnLayout').addEventListener('click', () => { buildLayoutGrid(); openModal('#layoutModal'); });

  // ---------- pages ----------
  const strip = $('#pageStrip');

  function renderPageStrip() {
    strip.innerHTML = '';
    state.comic.pages.forEach((pg, i) => {
      const active = i === state.pageIndex;
      const t = el('div', 'thumb' + (active ? ' active' : ''));
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 168;
      c.dataset.page = i;
      t.appendChild(c);
      t.appendChild(el('div', 'thumb-num', String(i + 1)));
      c.addEventListener('click', () => goToPage(i));
      if (active) {
        const tools = el('div', 'thumb-tools');
        const mk = (html, title, fn) => {
          const b = el('button', '', html);
          b.title = title;
          b.addEventListener('click', fn);
          tools.appendChild(b);
        };
        if (i > 0) mk('◀', 'Move page earlier', () => movePage(-1));
        mk('🗑️', 'Delete page', deletePage);
        if (i < state.comic.pages.length - 1) mk('▶', 'Move page later', () => movePage(1));
        t.appendChild(tools);
      }
      strip.appendChild(t);
    });
    const add = el('button', 'add-page', '➕<span>New page</span>');
    add.addEventListener('click', addPage);
    strip.appendChild(add);
    renderThumbs();
    const activeThumb = $('.thumb.active', strip);
    if (activeThumb) activeThumb.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function scheduleThumbs() {
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(renderThumbs, 250);
  }

  function renderThumbs() {
    if (!state.comic) return;
    $$('canvas', strip).forEach((c) => {
      const page = state.comic.pages[+c.dataset.page];
      if (!page) return;
      const g = c.getContext('2d');
      const s = c.width / PAGE_W;
      g.setTransform(s, 0, 0, s, 0, 0);
      renderPage(g, page, {});
    });
  }

  function goToPage(i) {
    state.pageIndex = Math.max(0, Math.min(state.comic.pages.length - 1, i));
    state.selection = null;
    if (state.focus != null) { state.focus = null; layoutCanvas(); }
    renderPageStrip();
    updateContextBar();
    requestRender();
  }

  function addPage() {
    pushUndo();
    state.comic.pages.splice(state.pageIndex + 1, 0, newPage('four'));
    goToPage(state.pageIndex + 1);
    markDirty();
    buildLayoutGrid();
    openModal('#layoutModal');
  }

  function deletePage() {
    if (state.comic.pages.length === 1) { toast('A comic needs at least one page!'); return; }
    if (!confirm(`Delete page ${state.pageIndex + 1}?`)) return;
    pushUndo();
    state.comic.pages.splice(state.pageIndex, 1);
    goToPage(Math.min(state.pageIndex, state.comic.pages.length - 1));
    markDirty();
  }

  function movePage(dir) {
    const pages = state.comic.pages;
    const j = state.pageIndex + dir;
    if (j < 0 || j >= pages.length) return;
    pushUndo();
    [pages[state.pageIndex], pages[j]] = [pages[j], pages[state.pageIndex]];
    goToPage(j);
    markDirty();
  }

  // ---------- saving, printing, backups ----------
  async function exportPageCanvas(page, scale = 2) {
    const c = document.createElement('canvas');
    c.width = PAGE_W * scale;
    c.height = PAGE_H * scale;
    const g = c.getContext('2d');
    g.setTransform(scale, 0, 0, scale, 0, 0);
    renderPage(g, page, {}); // starts loading anything missing
    await waitForAssets();
    renderPage(g, page, {});
    return c;
  }

  $('#btnShare').addEventListener('click', () => openModal('#saveModal'));

  $('#btnSavePng').addEventListener('click', async () => {
    const c = await exportPageCanvas(curPage());
    c.toBlob((blob) => download(blob, `${safeName(state.comic.title)}-page-${state.pageIndex + 1}.png`), 'image/png');
    closeModal('#saveModal');
  });

  $('#btnPrint').addEventListener('click', async () => {
    toast('🖨️ Getting your comic ready...');
    const area = $('#printArea');
    area.innerHTML = '';
    for (const page of state.comic.pages) {
      const c = await exportPageCanvas(page);
      const img = new Image();
      img.src = c.toDataURL('image/jpeg', 0.92);
      area.appendChild(img);
    }
    await Promise.all($$('img', area).map((im) => (im.decode ? im.decode().catch(() => {}) : null)));
    closeModal('#saveModal');
    window.print();
  });

  $('#btnBackup').addEventListener('click', async () => {
    await flushSave();
    const data = JSON.stringify({ app: 'comic-book-maker', version: 1, comic: state.comic });
    download(new Blob([data], { type: 'application/json' }), `${safeName(state.comic.title)}.comic.json`);
    closeModal('#saveModal');
  });

  // ---------- reading mode ----------
  let readIndex = 0;
  const readCanvas = $('#readCanvas');

  function renderRead() {
    const page = state.comic.pages[readIndex];
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const s = Math.min((window.innerWidth - 40) / PAGE_W, (window.innerHeight - 40) / PAGE_H);
    readCanvas.style.width = PAGE_W * s + 'px';
    readCanvas.style.height = PAGE_H * s + 'px';
    readCanvas.width = Math.round(PAGE_W * s * dpr);
    readCanvas.height = Math.round(PAGE_H * s * dpr);
    const g = readCanvas.getContext('2d');
    g.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
    renderPage(g, page, {});
    $('#readCounter').textContent = `${readIndex + 1} / ${state.comic.pages.length}`;
    $('#readPrev').hidden = readIndex === 0;
    $('#readNext').hidden = readIndex === state.comic.pages.length - 1;
  }

  function readGo(d) {
    readIndex = Math.max(0, Math.min(state.comic.pages.length - 1, readIndex + d));
    renderRead();
  }

  $('#btnRead').addEventListener('click', () => {
    readIndex = 0;
    openModal('#readModal');
    renderRead();
    waitForAssets().then(() => { if (!$('#readModal').hidden) renderRead(); });
  });
  $('#readPrev').addEventListener('click', () => readGo(-1));
  $('#readNext').addEventListener('click', () => readGo(1));
  readCanvas.addEventListener('click', (e) => {
    const r = readCanvas.getBoundingClientRect();
    readGo(e.clientX - r.left < r.width / 2 ? -1 : 1);
  });
  $('#readClose').addEventListener('click', () => closeModal('#readModal'));
  window.addEventListener('resize', () => { if (!$('#readModal').hidden) renderRead(); });

  // ---------- keyboard ----------
  document.addEventListener('keydown', (e) => {
    if ($('#library').hidden === false) return;
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName);
    if (!$('#readModal').hidden) {
      if (e.key === 'ArrowRight' || e.key === ' ') readGo(1);
      if (e.key === 'ArrowLeft') readGo(-1);
      if (e.key === 'Escape') closeModal('#readModal');
      return;
    }
    if (e.key === 'Escape' && state.focus != null && $$('.modal').every((m) => m.hidden)) { exitFocus(); return; }
    if (e.key === 'Escape') { $$('.modal').forEach((m) => { if (m.id !== 'cameraModal') m.hidden = true; }); return; }
    if (typing || $$('.modal').some((m) => !m.hidden)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selItem()) { e.preventDefault(); deleteSelected(); }
  });

  $('#btnUndo').addEventListener('click', undo);
  $('#btnRedo').addEventListener('click', redo);

  // ---------- title ----------
  const titleInput = $('#titleInput');
  titleInput.addEventListener('input', () => {
    state.comic.title = titleInput.value;
    scheduleSave();
  });
  titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') titleInput.blur(); });

  // ---------- library ----------
  async function showLibrary() {
    await flushSave();
    state.comic = null;
    $('#editor').hidden = true;
    $('#library').hidden = false;
    const list = $('#comicList');
    list.innerHTML = '';
    let metas = [];
    try {
      metas = await Store.listMeta();
    } catch (err) {
      list.appendChild(el('p', 'note', '😬 This browser will not let me save comics. Try a different browser.'));
      return;
    }
    metas.sort((a, b) => b.updated - a.updated);
    if (!metas.length) {
      list.appendChild(el('p', 'note empty', 'No comics yet. Tap <b>Make a new comic!</b> to start. 🚀'));
    }
    metas.forEach((m) => {
      const card = el('div', 'comic-card');
      const img = el('img');
      img.src = m.thumb;
      img.alt = m.title;
      card.appendChild(img);
      card.appendChild(el('div', 'comic-title', '')).textContent = m.title || 'My Comic';
      card.appendChild(el('div', 'comic-pages', `${m.pages} page${m.pages === 1 ? '' : 's'}`));
      const del = el('button', 'comic-del', '🗑️');
      del.title = 'Delete this comic';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!confirm(`Delete "${m.title}" forever?`)) return;
        await Store.deleteComic(m.id);
        showLibrary();
      });
      card.appendChild(del);
      card.addEventListener('click', () => openComic(m.id));
      list.appendChild(card);
    });
  }

  function normalizeComic(c) {
    c.title = c.title || 'My Comic';
    c.pages = (c.pages || []).map((p) => ({
      id: p.id || uid(),
      layout: p.layout || 'four',
      bg: p.bg || '#ffffff',
      panels: (p.panels || []).map((x) => ({ ...x, img: x.img || null })),
      items: (p.items || []).map((i) => ({ ...i, id: i.id || uid() })),
      drawing: p.drawing || null,
    }));
    if (!c.pages.length) c.pages.push(newPage('four'));
    return c;
  }

  function openEditor(comic) {
    state.comic = normalizeComic(comic);
    state.pageIndex = 0;
    state.selection = null;
    state.focus = null;
    state.undo = [];
    state.redo = [];
    $('#library').hidden = true;
    $('#editor').hidden = false;
    titleInput.value = comic.title;
    setTool('move');
    renderPageStrip();
    updateUndoButtons();
    layoutCanvas();
  }

  async function openComic(id) {
    const c = await Store.getComic(id);
    if (!c) { toast('Could not find that comic.'); showLibrary(); return; }
    openEditor(c);
  }

  $('#btnNewComic').addEventListener('click', async () => {
    const c = newComic();
    openEditor(c);
    await saveNow();
  });

  $('#btnHome').addEventListener('click', showLibrary);

  $('#btnImport').addEventListener('click', () => $('#importInput').click());
  $('#importInput').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const comic = data && data.comic;
      if (!comic || !Array.isArray(comic.pages)) throw new Error('bad file');
      comic.id = uid(); // always import as a new copy
      openEditor(comic);
      await saveNow();
      toast('📂 Comic opened!');
    } catch (err) {
      toast("Hmm, that file isn't a comic backup.");
    }
  });

  // ---------- start ----------
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // Canvas text needs the comic fonts loaded before it can use them.
  if (document.fonts && document.fonts.load) {
    Promise.all([document.fonts.load('bold 20px "Comic Neue"'), document.fonts.load('20px Bangers')])
      .catch(() => {})
      .then(() => { requestRender(); renderThumbs(); });
  }
  showLibrary();
})();
