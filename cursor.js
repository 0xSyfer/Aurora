/* Aurora — the virtual cursor shown on x.com while the agent works.
   Purely visual: it glides to the button Aurora is about to use, hovers it, then plays a
   click (ripple + a small icon). content.js performs the real click right after. The
   cursor never dispatches mouse events itself and never blocks the page (pointer-events: none). */
(function (root) {
  'use strict';
  const A = root.Aurora;

  const CSS = `
:host{all:initial}
.layer{position:fixed;inset:0;pointer-events:none;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.cur{position:absolute;left:0;top:0;will-change:transform;opacity:0;transition:opacity .35s}
.layer.on .cur{opacity:1}
.layer.rest .cur{opacity:.6}
.arrow{display:block;transform-origin:4px 3px;transition:transform .12s ease;filter:drop-shadow(0 2px 5px rgba(0,0,0,.5)) drop-shadow(0 0 9px rgba(122,168,255,.55))}
.cur.down .arrow{transform:scale(.78)}
.tag{position:absolute;left:17px;top:22px;display:flex;align-items:center;gap:5px;height:24px;padding:0 10px 0 3px;border-radius:999px;background:#0B0B0C;border:1px solid #2E2E33;color:#EDEDEF;font-size:11.5px;font-weight:600;white-space:nowrap;box-shadow:0 6px 18px rgba(0,0,0,.4)}
.tag .aurora-mascot{width:20px;height:20px;display:block}
.tag i{font-style:normal;color:#A1A1AA;font-weight:500}
.tag i:empty{display:none}
.dot{position:absolute;left:0;top:0;border-radius:50%;will-change:transform;opacity:0;transition:opacity .25s}
.layer.on.moving .dot{opacity:var(--o)}
.ring{position:absolute;left:0;top:0;border-radius:999px;border:1.5px solid rgba(122,168,255,.95);box-shadow:0 0 0 4px rgba(122,168,255,.14),0 0 18px rgba(139,123,255,.4);opacity:0;transition:opacity .18s}
.ring.on{opacity:1}
.ripple{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:2px solid #7AA8FF;box-shadow:0 0 16px rgba(139,123,255,.6),inset 0 0 10px rgba(127,251,217,.35);animation:rip .65s ease-out forwards}
@keyframes rip{from{transform:scale(.2);opacity:1}to{transform:scale(1.3);opacity:0}}
.burst{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;animation:pop 1s ease-out forwards}
.burst svg{width:22px;height:22px;display:block}
@keyframes pop{0%{transform:translate(0,0) scale(.4);opacity:0}20%{transform:translate(6px,-12px) scale(1.2);opacity:1}100%{transform:translate(14px,-40px) scale(1);opacity:0}}
@media (prefers-reduced-motion:reduce){.ripple,.burst{animation-duration:.01s}}`;

  const TRAIL = [
    ['#7FFBD9', 9, 0.55], ['#5EE0F0', 8, 0.46], ['#7AA8FF', 7, 0.38],
    ['#9B8CFF', 6, 0.3], ['#C48BFF', 5, 0.22], ['#E59BFF', 4, 0.15],
  ];
  const BURST = {
    like: ['heart', '#FF5FA2', true],
    reply: ['message', '#5EC8FF', false],
    retweet: ['repeat', '#3DDC97', false],
    follow: ['userPlus', '#7FFBD9', false],
    refresh: ['refresh', '#7AA8FF', false],
    bookmark: ['bookmark', '#7AA8FF', true],
  };
  const ARROW = `<svg class="arrow" width="26" height="28" viewBox="0 0 26 28" aria-hidden="true">
<defs><linearGradient id="aurora-cg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7FFBD9"/><stop offset=".5" stop-color="#7AA8FF"/><stop offset="1" stop-color="#E59BFF"/></linearGradient></defs>
<path d="M4 2.6v18.6c0 .8.9 1.1 1.4.6l4.4-4.4 3.1 7.1c.2.5.8.8 1.4.5l2.3-1c.5-.2.8-.8.5-1.4l-3.1-7h6.2c.8 0 1.1-.9.6-1.4L5.4 2C4.8 1.5 4 1.8 4 2.6z" fill="url(#aurora-cg)" stroke="#0B0B0C" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const rand = (a, b) => a + Math.random() * (b - a);

  function create(opts = {}) {
    const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    let host = null;
    let layer, cur, tagText, mascotSvg, ringEl;
    let dots = [];
    const trail = [];
    let x = 0, y = 0;
    let enabled = true, visible = false, moving = false, loopOn = false, lastActive = 0;
    let animId = 0, gen = 0, ringTarget = null;

    function mount() {
      if (host || !document.body) return;
      host = document.createElement('aurora-cursor');
      host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147482990;';
      const sr = host.attachShadow({ mode: 'open' });
      sr.innerHTML = `<style>${A.MASCOT_CSS}${CSS}</style><div class="layer"><div class="ring"></div>${
        TRAIL.map(([c, s, o]) => `<i class="dot" style="width:${s}px;height:${s}px;background:${c};--o:${o};box-shadow:0 0 ${s}px ${c}"></i>`).join('')
      }<div class="cur">${ARROW}<div class="tag">${A.mascot('working')}<span>Aurora</span><i></i></div></div></div>`;
      document.body.appendChild(host);
      layer = sr.querySelector('.layer');
      cur = sr.querySelector('.cur');
      tagText = sr.querySelector('.tag i');
      mascotSvg = sr.querySelector('.tag .aurora-mascot');
      ringEl = sr.querySelector('.ring');
      dots = [...sr.querySelectorAll('.dot')].map((el, i) => ({ el, r: TRAIL[i][1] / 2 }));
      x = innerWidth * 0.62;
      y = innerHeight * 0.45;
      for (let i = 0; i < dots.length; i++) trail.push({ x, y });
      render();
    }

    function pointOf(target, ox = 0.5, oy = 0.55) {
      if (target && typeof target.getBoundingClientRect === 'function') {
        if (!target.isConnected) return { x, y };
        const r = target.getBoundingClientRect();
        return { x: r.left + r.width * ox, y: r.top + r.height * oy };
      }
      return target || { x, y };
    }

    function render() {
      if (!cur) return;
      cur.style.transform = `translate3d(${x - 4}px,${y - 3}px,0)`;
      dots.forEach((d, i) => { d.el.style.transform = `translate3d(${trail[i].x - d.r}px,${trail[i].y - d.r}px,0)`; });
      if (ringTarget) {
        if (!ringTarget.isConnected) return unring();
        const r = ringTarget.getBoundingClientRect();
        const pad = 5;
        ringEl.style.transform = `translate3d(${r.left - pad}px,${r.top - pad}px,0)`;
        ringEl.style.width = `${r.width + pad * 2}px`;
        ringEl.style.height = `${r.height + pad * 2}px`;
      }
    }

    // One rAF loop while something moves: the trail eases after the tip like a little aurora comet.
    function tick() {
      let px = x, py = y;
      for (const p of trail) {
        p.x += (px - p.x) * 0.38;
        p.y += (py - p.y) * 0.38;
        px = p.x;
        py = p.y;
      }
      const last = trail[trail.length - 1];
      const spread = last ? Math.hypot(last.x - x, last.y - y) : 0;
      layer.classList.toggle('moving', spread > 3);
      render();
      if (visible && (spread > 0.5 || moving || ringTarget || performance.now() - lastActive < 400)) requestAnimationFrame(tick);
      else loopOn = false;
    }
    function kick() {
      lastActive = performance.now();
      if (!loopOn && layer) {
        loopOn = true;
        requestAnimationFrame(tick);
      }
      render();
    }

    function show() {
      if (!enabled) return;
      mount();
      if (!layer) return;
      visible = true;
      layer.classList.add('on');
      layer.classList.remove('rest');
      kick();
    }
    function hide() {
      visible = false;
      cancel();
      unring();
      if (layer) layer.classList.remove('on', 'rest', 'moving');
    }
    function cancel() {
      animId++;
      gen++;
    }
    function say(text, mood = 'working') {
      if (!layer) return;
      tagText.textContent = text ? `· ${text}` : '';
      A.setMood(mascotSvg, mood);
    }
    function rest(text) {
      show();
      if (!layer) return;
      layer.classList.add('rest');
      say(text, 'sleep');
    }
    function setEnabled(v) {
      enabled = !!v;
      if (!enabled) hide();
    }

    function moveTo(target, { ox, oy, speed = 1 } = {}) {
      if (!enabled || !target) return Promise.resolve();
      show();
      if (!layer) return Promise.resolve();
      layer.classList.remove('rest');
      const id = ++animId;
      const sx = x, sy = y;
      let end = pointOf(target, ox, oy);
      const dist = Math.hypot(end.x - sx, end.y - sy);
      if (dist < 2) return Promise.resolve();
      const dur = Math.min(1100, Math.max(260, 240 + dist * 0.6)) * speed;
      const nx = -(end.y - sy) / dist, ny = (end.x - sx) / dist;
      const bend = (Math.random() < 0.5 ? -1 : 1) * Math.min(90, dist * rand(0.12, 0.26));
      const t0 = performance.now();
      moving = true;
      kick();
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (id === animId) {
            const p = pointOf(target, ox, oy);
            x = p.x;
            y = p.y;
            moving = false;
            kick();
          }
          resolve();
        };
        const step = (now) => {
          if (done || id !== animId) return finish();
          const t = Math.min(1, (now - t0) / dur);
          const e = ease(t);
          end = pointOf(target, ox, oy);
          const cx = (sx + end.x) / 2 + nx * bend, cy = (sy + end.y) / 2 + ny * bend;
          const u = 1 - e;
          x = u * u * sx + 2 * u * e * cx + e * e * end.x;
          y = u * u * sy + 2 * u * e * cy + e * e * end.y;
          kick();
          if (t >= 1) finish();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        setTimeout(finish, dur + 80); // rAF pauses in hidden tabs: never hang
      });
    }

    // Snap to a point without animation (used to follow the caret while typing).
    function jump(p) {
      if (!enabled || !layer || !p) return;
      animId++;
      moving = false;
      x = p.x;
      y = p.y;
      kick();
    }

    function spawn(html, cls, color) {
      const el = document.createElement('div');
      el.className = cls;
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      if (color) el.style.color = color;
      el.innerHTML = html;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 1100);
    }

    async function press(kind) {
      if (!enabled || !layer) return;
      cur.classList.add('down');
      spawn('', 'ripple');
      const b = BURST[kind];
      if (b) spawn(A.icon(b[0], 22, b[2]), 'burst', b[1]);
      await new Promise((r) => setTimeout(r, 130));
      cur.classList.remove('down');
    }

    function ring(el) {
      if (!enabled || !layer || !el) return;
      ringTarget = el;
      ringEl.classList.add('on');
      kick();
    }
    function unring() {
      ringTarget = null;
      if (ringEl) ringEl.classList.remove('on');
    }

    // "Reading": sweep along the lines of the post for about `ms`.
    async function wander(el, ms) {
      if (!enabled || !el || !el.isConnected) return sleep(ms);
      const token = ++gen;
      const t0 = performance.now();
      say('reading', 'working');
      const r = el.getBoundingClientRect();
      const lines = Math.max(1, Math.min(3, Math.round(r.height / 22)));
      for (let i = 0; i < lines; i++) {
        if (token !== gen || performance.now() - t0 > ms) break;
        const ly = r.top + 10 + (lines > 1 ? (i * (r.height - 18)) / (lines - 1) : 0);
        await moveTo({ x: r.left + rand(6, 24), y: ly }, { speed: 0.9 });
        if (token !== gen) break;
        await moveTo({ x: r.left + r.width * rand(0.55, 0.95), y: ly + rand(-2, 2) }, { speed: 1.7 });
      }
      const left = ms - (performance.now() - t0);
      if (token === gen && left > 0) await sleep(left);
    }

    const where = () => (visible && enabled ? { x, y } : null);
    return { show, hide, cancel, rest, say, moveTo, jump, press, ring, unring, wander, setEnabled, where };
  }

  root.AuroraCursor = { create };
})(typeof self !== 'undefined' ? self : globalThis);
