/* Aurora — settings page. Every [data-path] element is bound to the settings object and auto-saved. */
const A = self.Aurora;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

let settings = A.clone(A.DEFAULTS);

const OPTIONS = {
  speed: [[1, 'Zen'], [2, 'Calm'], [3, 'Normal'], [4, 'Fast'], [5, 'Turbo']],
  follow: [['any', 'Anyone'], ['notFollowingYou', 'Doesn’t follow you'], ['youFollow', 'You follow'], ['followsYou', 'Follows you'], ['mutual', 'Mutual']],
  age: [[15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours'], [360, '6 hours'], [720, '12 hours'], [1440, '24 hours'], [4320, '3 days'], [10080, '7 days'], [0, 'Any age']],
  judge: [['ai', 'AI reads the post'], ['keywords', 'Keywords only']],
  words: [[0, 'No limit'], [3, '3 words'], [5, '5 words'], [8, '8 words'], [10, '10 words'], [12, '12 words'], [15, '15 words'], [20, '20 words'], [30, '30 words']],
  langs: [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['pt', 'Português'], ['de', 'Deutsch'], ['it', 'Italiano'], ['nl', 'Nederlands'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['in', 'Indonesia'], ['ja', '日本語'], ['ko', '한국어'], ['zh', '中文']],
};

const getPath = (obj, path) => path.split('.').reduce((o, k) => o?.[k], obj);
function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------- static decoration
function decorate() {
  $('#ver').textContent = `Your X agent · v${A.VERSION}`;
  $('#logoMascot').innerHTML = A.mascot('idle');
  $('#bubbleMascot').innerHTML = A.mascot('happy');
  $('#showKey').innerHTML = A.icon('eye', 17);
  for (const el of $$('[data-icon]')) el.innerHTML = A.icon(el.dataset.icon, el.classList.contains('badge') ? 16 : 15) + el.innerHTML;
  const style = document.createElement('style');
  style.textContent = A.MASCOT_CSS;
  document.head.appendChild(style);

  for (const el of $$('[data-options]')) {
    const opts = OPTIONS[el.dataset.options];
    el.innerHTML = el.matches('select')
      ? opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')
      : opts.map(([v, l]) => `<button type="button" data-value="${v}">${esc(l)}</button>`).join('');
  }
  $('.models').innerHTML = A.MODELS.map((m) => `
    <button type="button" data-value="${m.id}">
      <span class="m-tag">${esc(m.tag)}</span>
      <b>${esc(m.label)}</b>
      <small>${esc(m.blurb)}</small>
      <span class="m-price">${esc(m.per1k)} <small>/ 1,000 replies</small></span>
    </button>`).join('');
  $('#presets').innerHTML = A.STYLE_PRESETS.map((p) => `<button type="button" data-preset="${p.id}">
      <b>${esc(p.label)}</b>
      <small>${esc(p.blurb)}</small>
      <q>${esc(p.sample)}</q>
    </button>`).join('');
}

// ---------- binding
function readInto(el) {
  const v = getPath(settings, el.dataset.path);
  if (el.matches('input[type="checkbox"]')) el.checked = !!v;
  else if (el.matches('input[type="number"]')) el.value = 'empty0' in el.dataset && !v ? '' : v ?? 0;
  else if ('list' in el.dataset) el.value = (v || []).join('\n');
  else if (el.matches('input, textarea, select')) el.value = v ?? '';
  else if (el.matches('.chips')) for (const b of $$('[data-value]', el)) b.classList.toggle('on', (v || []).includes(b.dataset.value));
  else for (const b of $$('[data-value]', el)) b.classList.toggle('on', String(v) === b.dataset.value);
}

function refreshDerived() {
  for (const card of $$('.card')) {
    const sw = $('.card-head .switch', card);
    if (sw) card.dataset.off = sw.checked ? '0' : '1';
  }
  for (const c of $$('[data-count]')) {
    const n = (getPath(settings, c.dataset.count) || []).length;
    c.textContent = n ? String(n) : '';
  }
  const style = (settings.ai.style || '').trim();
  for (const b of $$('#presets [data-preset]')) b.classList.toggle('on', A.STYLE_PRESETS.find((p) => p.id === b.dataset.preset)?.text === style);
}

function update(path, value) {
  setPath(settings, path, value);
  refreshDerived();
  scheduleSave();
}

function bind() {
  for (const el of $$('[data-path]')) {
    readInto(el);
    const path = el.dataset.path;
    if (el.matches('input[type="checkbox"]')) el.addEventListener('change', () => update(path, el.checked));
    else if (el.matches('input[type="number"]')) el.addEventListener('input', () => update(path, Math.max(0, Math.round(Number(el.value) || 0))));
    else if ('list' in el.dataset) el.addEventListener('input', () => update(path, A.parseList(el.value)));
    else if (el.matches('select')) el.addEventListener('change', () => update(path, 'num' in el.dataset ? Number(el.value) : el.value));
    else if (el.matches('input, textarea')) el.addEventListener('input', () => update(path, el.value));
    else if (el.matches('.chips')) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-value]');
        if (!b) return;
        const cur = new Set(getPath(settings, path) || []);
        if (cur.has(b.dataset.value)) cur.delete(b.dataset.value); else cur.add(b.dataset.value);
        update(path, [...cur]);
        readInto(el);
      });
    } else {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-value]');
        if (!b) return;
        update(path, 'num' in el.dataset ? Number(b.dataset.value) : b.dataset.value);
        readInto(el);
      });
    }
  }
  refreshDerived();
}

// ---------- save
let saveTimer = 0;
let savedTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 350);
}
async function save() {
  clearTimeout(saveTimer);
  await chrome.storage.local.set({ settings });
  const box = $('#saved');
  $('#savedTxt').textContent = 'Saved';
  box.classList.add('flash');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => {
    box.classList.remove('flash');
    $('#savedTxt').textContent = 'Saved automatically';
  }, 1600);
}

// ---------- extras
function wireExtras() {
  $('#showKey').addEventListener('click', () => {
    const input = $('[data-path="ai.apiKey"]');
    input.type = input.type === 'password' ? 'text' : 'password';
  });

  $('#presets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-preset]');
    if (!b) return;
    const p = A.STYLE_PRESETS.find((x) => x.id === b.dataset.preset);
    const ta = $('[data-path="ai.style"]');
    ta.value = p.text;
    update('ai.style', p.text);
    if (p.maxWords) update('ai.maxWords', p.maxWords);
    if (p.neverSay) {
      const have = new Set((settings.ai.neverSay || []).map((w) => w.toLowerCase()));
      update('ai.neverSay', [...(settings.ai.neverSay || []), ...p.neverSay.filter((w) => !have.has(w.toLowerCase()))]);
    }
    for (const el of $$('[data-path="ai.maxWords"], [data-path="ai.neverSay"]')) readInto(el);
  });

  $('#testBtn').addEventListener('click', async () => {
    const btn = $('#testBtn');
    const meta = $('#testMeta');
    const text = $('#sample').value.trim();
    if (!text) return;
    await save();
    btn.disabled = true;
    meta.className = 't-meta';
    meta.textContent = 'Aurora is thinking…';
    A.setMood($('#bubbleMascot .aurora-mascot'), 'thinking');
    const t0 = performance.now();
    const r = await chrome.runtime.sendMessage({ type: 'generate', test: true, tweet: { handle: 'someone', name: 'Someone', text } }).catch((e) => ({ ok: false, error: e.message }));
    btn.disabled = false;
    if (!r?.ok) {
      meta.className = 't-meta err';
      meta.textContent = r?.error || 'Unknown error.';
      return;
    }
    const ms = Math.round(performance.now() - t0);
    $('#testOut').hidden = false;
    A.setMood($('#bubbleMascot .aurora-mascot'), r.text ? 'happy' : 'idle');
    $('#testText').textContent = r.text || `(Aurora would skip this post: ${r.reason})`;
    meta.textContent = `Replied in ${(ms / 1000).toFixed(1)}s`;
    const drafts = r.drafts || [];
    $('#testDrafts').hidden = !drafts.length;
    $('#draftList').innerHTML = drafts.map((d) => `
      <li class="${d.picked ? 'picked' : d.why ? 'off' : ''}">
        <span class="d-ic">${A.icon(d.why ? 'minus' : 'check', 13)}</span>
        <span class="d-txt">${esc(d.text)}</span>
        <span class="d-why">${d.picked ? 'posted' : esc(d.why || 'ok')}</span>
      </li>`).join('');
  });

  $('#reset').addEventListener('click', async () => {
    if (!confirm('Reset every setting to its default? Your API key is kept.')) return;
    settings = A.merge(A.DEFAULTS, { ai: { apiKey: settings.ai.apiKey } });
    await save();
    location.reload();
  });

  // highlight the section in view
  const links = $$('#nav a').map((a) => [a, document.getElementById(a.getAttribute('href').slice(1))]);
  const markActive = () => {
    const line = innerHeight * 0.35;
    const atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let current = links[0];
    for (const pair of links) if (pair[1].getBoundingClientRect().top <= line) current = pair;
    if (atBottom) current = links[links.length - 1];
    for (const [a] of links) a.classList.toggle('on', a === current[0]);
  };
  addEventListener('scroll', markActive, { passive: true });
  markActive();
}

chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch.settings) return;
  const next = A.merge(A.DEFAULTS, ch.settings.newValue || {});
  if (JSON.stringify(next) === JSON.stringify(settings)) return; // our own save
  settings = next;
  for (const el of $$('[data-path]')) if (el !== document.activeElement) readInto(el);
  refreshDerived();
});

(async () => {
  decorate();
  settings = await A.getSettings();
  bind();
  wireExtras();
  if (!settings.ai.apiKey) $('[data-path="ai.apiKey"]').focus();
})();

// ---------- free plan (store builds only): Sonnet, Opus and AI bookmarks come with Pro
if (self.SyferPro) {
  const P = self.SyferPro;
  const locked = (el) => (el.closest('.models') ? el.dataset.value !== A.MODELS[0].id : el.dataset.value === 'ai');
  const paint = () => {
    for (const b of document.querySelectorAll('.models button[data-value], [data-path="bookmark.judge"] button[data-value="ai"]')) {
      b.classList.toggle('pro-lock', !P.can() && locked(b));
    }
  };
  P.ready().then(paint);
  P.onChange(paint);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.models button[data-value], [data-path="bookmark.judge"] button[data-value="ai"]');
    if (!b || P.can() || !locked(b)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    P.sheet(b.closest('.models') ? 'models' : 'bookmarks');
  }, true);
}
