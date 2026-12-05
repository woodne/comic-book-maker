'use strict';
// Live camera with a big "snap" button, a selfie timer and a flip button.
// If the browser can't open the camera, offers the device's own camera app.

function downscaleToDataURL(source, srcW, srcH, max = 1400, mirror = false) {
  const s = Math.min(1, max / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * s)), h = Math.max(1, Math.round(srcH * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; // transparent PNGs would otherwise turn black
  g.fillRect(0, 0, w, h);
  if (mirror) { g.translate(w, 0); g.scale(-1, 1); }
  g.drawImage(source, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.85);
}

function fileToImageSrc(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const src = downscaleToDataURL(im, im.naturalWidth, im.naturalHeight);
      URL.revokeObjectURL(url);
      resolve(src);
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Not a picture')); };
    im.src = url;
  });
}

const Camera = (() => {
  const $ = (s) => document.querySelector(s);
  const modal = $('#cameraModal');
  const video = $('#camVideo');
  const live = $('#camLive');
  const shotView = $('#camShot');
  const shotImg = $('#camShotImg');
  const errorView = $('#camError');
  const countEl = $('#camCount');
  const flash = $('#camFlash');
  const timerBtn = $('#camTimer');

  let stream = null;
  let facing = 'user';
  let timerOn = false;
  let counting = false;
  let shot = null;
  let onDone = null;
  let onFallback = null;

  function show(view) {
    live.hidden = view !== 'live';
    shotView.hidden = view !== 'shot';
    errorView.hidden = view !== 'error';
  }

  function stop() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  }

  async function start() {
    stop();
    show('live');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { show('error'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (modal.hidden) { stop(); return; } // closed while waiting for permission
      video.srcObject = stream;
      video.classList.toggle('mirror', facing === 'user');
      await video.play().catch(() => {});
    } catch (err) {
      console.warn('Camera failed', err);
      show('error');
    }
  }

  function capture() {
    if (!video.videoWidth) return;
    shot = downscaleToDataURL(video, video.videoWidth, video.videoHeight, 1400, facing === 'user');
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
    shotImg.src = shot;
    show('shot');
  }

  function snap() {
    if (counting) return;
    if (!timerOn) { capture(); return; }
    counting = true;
    let n = 3;
    countEl.textContent = n;
    countEl.hidden = false;
    const tick = setInterval(() => {
      n--;
      if (n > 0) { countEl.textContent = n; return; }
      clearInterval(tick);
      countEl.hidden = true;
      counting = false;
      if (!modal.hidden) capture();
    }, 1000);
  }

  function open(done, fallback) {
    onDone = done;
    onFallback = fallback;
    modal.hidden = false;
    start();
  }

  function close() {
    stop();
    modal.hidden = true;
    countEl.hidden = true;
    counting = false;
  }

  $('#camSnap').addEventListener('click', snap);
  $('#camFlip').addEventListener('click', () => { facing = facing === 'user' ? 'environment' : 'user'; start(); });
  timerBtn.addEventListener('click', () => {
    timerOn = !timerOn;
    timerBtn.classList.toggle('active', timerOn);
    timerBtn.querySelector('span').textContent = timerOn ? 'Timer on' : 'Timer off';
  });
  $('#camRetake').addEventListener('click', start);
  $('#camUse').addEventListener('click', () => { const s = shot; close(); if (onDone && s) onDone(s); });
  document.querySelectorAll('.cam-close').forEach((b) => b.addEventListener('click', close));
  $('#camFallback').addEventListener('click', () => { close(); if (onFallback) onFallback(); });

  return { open, close };
})();
