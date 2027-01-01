(function () {
  'use strict';

  // Same spiral parameters as the main page transition (index.html)
  const ARMS = 5;
  const MAX_TWIST = 4;
  const SPIN_MS = 2800;
  const SPIN_TURNS = 0.8;
  const SWAP_AT = 0.55;
  const STORAGE_KEY = 'ns-spiral-nav';
  const DURATION = SPIN_MS * (1 - SWAP_AT);
  const FADE_IN_FRAC = SWAP_AT * 0.72; // slow fade in over most of the spin-up
  const RENDER_MAX = 1920;             // offscreen render resolution (scaled up to the viewport)
  const STEPS = 96;

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = t => t * t * (3 - 2 * t);
  const easeInOut = t => 0.5 - 0.5 * Math.cos(Math.PI * t);
  const reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  let canvas = null;
  let ctx = null;
  let off = null;
  let octx = null;
  let grad = null;
  let raf = null;
  let leaving = false;

  function ensureCanvas() {
    if (canvas && ctx) return;
    canvas = document.getElementById('spiral-nav-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = 'spiral-nav-canvas';
      canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:10000;pointer-events:none;opacity:0';
      (document.body || document.documentElement).appendChild(canvas);
    }
    ctx = canvas.getContext('2d');
    off = document.createElement('canvas');
    octx = off.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }

  function resize() {
    if (!canvas || !ctx || !off) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    const scale = Math.min(1, RENDER_MAX / Math.max(canvas.width, canvas.height));
    off.width = Math.max(2, Math.round(canvas.width * scale));
    off.height = Math.max(2, Math.round(canvas.height * scale));
    const R = Math.hypot(off.width / 2, off.height / 2) * 1.05;
    // Gradient w układzie po translate(cx, cy) -> środek spirali (0, 0), nie róg ekranu
    grad = octx.createRadialGradient(0, 0, 0, 0, 0, R);
    grad.addColorStop(0, '#f5d0fe');
    grad.addColorStop(0.3, '#c084fc');
    grad.addColorStop(0.65, '#7e22ce');
    grad.addColorStop(1, '#3b0764');
  }

  function drawSpiral(twist, alpha, rotation) {
    if (!canvas || !ctx) return;
    if (alpha <= 0.002) {
      if (canvas.style.opacity !== '0') {
        canvas.style.opacity = '0';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    const ow = off.width, oh = off.height;
    const cx = ow / 2, cy = oh / 2;
    const R = Math.hypot(cx, cy) * 1.05;
    const wedge = (Math.PI / ARMS) * 1.15;

    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, ow, oh);
    octx.fillStyle = '#12042a';
    octx.fillRect(0, 0, ow, oh);
    octx.translate(cx, cy);
    octx.fillStyle = grad;

    for (let i = 0; i < ARMS; i++) {
      const base = rotation + (i * 2 * Math.PI) / ARMS;
      octx.beginPath();
      for (let s = 0; s <= STEPS; s++) {
        const k = s / STEPS, r = R * k;
        const a = base + twist * Math.pow(k, 0.8);
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (s === 0) octx.moveTo(x, y); else octx.lineTo(x, y);
      }
      for (let s = STEPS; s >= 0; s--) {
        const k = s / STEPS, r = R * k;
        const a = base + wedge + twist * Math.pow(k, 0.8);
        octx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      octx.closePath();
      octx.fill();
    }
    octx.setTransform(1, 0, 0, 1, 0, 0);

    canvas.style.opacity = String(alpha);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
  }

  function cleanup() {
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (canvas && ctx) {
      canvas.style.opacity = '0';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  // First half (0 -> SWAP_AT) on the page we leave, then navigate.
  // options.reverse = true plays the mirrored animation (used when returning to the main page).
  function leave(url, options) {
    if (leaving) return;
    if (reducedMotion()) {
      window.location.href = url;
      return;
    }
    const reverse = !!(options && options.reverse);
    const sign = reverse ? -1 : 1;
    leaving = true;
    ensureCanvas();
    if (raf) cancelAnimationFrame(raf);
    try { sessionStorage.setItem(STORAGE_KEY, reverse ? 'rev' : 'fwd'); } catch (_) {}
    const start = performance.now();

    const step = (now) => {
      const t = clamp((now - start) / SPIN_MS, 0, 1);
      const u = Math.min(t, SWAP_AT);
      const rot = sign * easeInOut(u) * Math.PI * 2 * SPIN_TURNS;
      const twist = sign * MAX_TWIST * (1 + 0.2 * Math.sin((u / SWAP_AT) * Math.PI));
      const alpha = smooth(clamp(t / FADE_IN_FRAC, 0, 1));
      drawSpiral(twist, alpha, rot);
      if (t >= SWAP_AT) {
        window.location.href = url;
        return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  // Second half (SWAP_AT -> 1) on the page we arrive at.
  function arrive() {
    let flag = null;
    try {
      flag = sessionStorage.getItem(STORAGE_KEY);
      sessionStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
    if (!flag || reducedMotion()) return;

    const sign = flag === 'rev' ? -1 : 1;
    ensureCanvas();
    const start = performance.now();
    const endRot = Math.PI * 2 * SPIN_TURNS;
    const step = (now) => {
      const t = clamp((now - start) / DURATION, 0, 1);
      const spinT = SWAP_AT + t * (1 - SWAP_AT);
      const rot = sign * easeInOut(spinT) * endRot;
      const u = smooth(t);
      drawSpiral(sign * MAX_TWIST * (1 - u), 1 - u, rot);
      if (t >= 1) { cleanup(); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function bind() {
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target && e.target.closest ? e.target.closest('a[data-spiral-nav]') : null;
      if (!link) return;
      if (link.target === '_blank' || link.hasAttribute('download')) return;
      e.preventDefault();
      leave(link.href, { reverse: link.getAttribute('data-spiral-dir') === 'reverse' });
    });

    // If the browser restores this page from bfcache, do not keep a stale overlay.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) {
        leaving = false;
        try { sessionStorage.removeItem(STORAGE_KEY); } catch (_) {}
        cleanup();
      }
    });
  }

  window.SpiralTransition = { leave: leave, arrive: arrive };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { bind(); arrive(); });
  } else {
    bind();
    arrive();
  }
})();
