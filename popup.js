/* Aurora — toolbar popup: start/stop, live status, today's numbers. */
const A = self.Aurora;
const $ = (id) => document.getElementById(id);
const X_URL = /^https:\/\/(x|twitter)\.com\//;

const state = { settings: A.clone(A.DEFAULTS), stats: null, ctl: {}, agent: {} };

$('ver').textContent = `v${A.VERSION}`;
$('openOptions').innerHTML = A.icon('sliders', 16);
$('mascot').innerHTML = A.mascot('idle');
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = A.icon(el.dataset.icon, 13);
const style = document.createElement('style');
style.textContent = A.MASCOT_CSS;
document.head.appendChild(style);

$('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
$('toggle').addEventListener('click', toggle);

function send(msg) {
  return chrome.runtime.sendMessage(msg).catch((e) => ({ ok: false, error: e.message }));
}

async function ping(tabId) {
  try {
    const r = await chrome.tabs.sendMessage(tabId, { type: 'ping' });
    return !!r?.ok;
  } catch (_) {
    return false;
  }
}

async function toggle() {
  if (state.ctl.running) {
    await send({ type: 'agent:stop' });
    return;
  }
  const s = state.settings;
  if (s.reply.enabled && !s.ai.apiKey) {
    notice('API key missing', 'Add your Claude key so Aurora can write.', 'Settings', () => chrome.runtime.openOptionsPage());
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && X_URL.test(tab.url || '')) {
    const ready = await ping(tab.id);
    const r = await send({ type: 'agent:start', tabId: tab.id });
    if (!r?.ok) return notice('Couldn’t start', r?.error || 'Unknown error.');
    if (!ready) await chrome.tabs.reload(tab.id); // tab opened before Aurora was installed
  } else {
    const t = await chrome.tabs.create({ url: 'https://x.com/home', active: true });
    const r = await send({ type: 'agent:start', tabId: t.id });
    if (!r?.ok) return notice('Couldn’t start', r?.error || 'Unknown error.');
  }
  window.close();
}

function notice(title, text, btnLabel, onClick) {
  $('notice').hidden = false;
  $('noticeTitle').textContent = title;
  $('noticeText').textContent = text;
  document.querySelector('.n-ic').innerHTML = A.icon('alert', 16);
  const btn = $('noticeBtn');
  btn.hidden = !btnLabel;
  btn.textContent = btnLabel || '';
  btn.onclick = onClick || null;
}

function viewState() {
  const { ctl, agent } = state;
  if (ctl.running) return agent.phase === 'waiting' ? 'wait' : 'run';
  if (agent.phase === 'error') return 'err';
  if (agent.phase === 'done') return 'done';
  return 'idle';
}

const TITLE = { run: 'Working your feed', wait: 'On a break', idle: 'Let’s grow your X', done: 'All done', err: 'Aurora stopped' };
const IDLE_TEXT = 'I like, reply and follow on your feed. You just watch.';

function render() {
  const { settings: s, ctl, agent } = state;
  const st = A.freshStats(state.stats);
  const view = viewState();
  document.body.dataset.state = view;
  document.body.dataset.running = ctl.running ? '1' : '0';

  const busy = { thinking: 'thinking', typing: 'talk' }[agent.phase] || 'working';
  const mood = { run: busy, wait: 'sleep', idle: 'idle', done: 'happy', err: 'error' }[view];
  A.setMood(document.querySelector('#mascot .aurora-mascot'), mood);

  $('headline').textContent = TITLE[view];
  $('activity').textContent = view !== 'idle' && agent.activity ? agent.activity : IDLE_TEXT;

  $('toggle').innerHTML = ctl.running
    ? `${A.icon('stop', 13, true)}<span>Stop Aurora</span>`
    : `${A.icon('play', 13, true)}<span>Start Aurora</span>`;

  const target = agent.sessionTarget || 0;
  $('sessionTxt').textContent = target ? `${agent.sessionDone || 0} / ${target}` : '—';
  $('sessionBar').style.width = `${view === 'wait' ? 100 : target ? Math.min(100, ((agent.sessionDone || 0) / target) * 100) : 0}%`;
  $('sessionsTotal').textContent = `${agent.session || 0} / ${s.general.maxSessions} sessions`;
  renderCountdown();

  for (const el of document.querySelectorAll('[data-k]')) el.textContent = A.fmtNum(st[el.dataset.k] || 0);
  $('cost').textContent = `AI today: ${A.fmtUSD(st.cost)}`;
  $('quota').textContent = s.general.dailyCap > 0 ? `${st.replies} / ${s.general.dailyCap} replies` : 'Unlimited replies';
  planLine();

  if (!s.ai.apiKey) notice('API key missing', 'Add your Claude key to turn on replies.', 'Settings', () => chrome.runtime.openOptionsPage());
  else if (ctl.running && agent.hidden) notice('X tab hidden', 'Keep the X tab visible (a side window is enough) so Aurora runs at full speed.');
  else $('notice').hidden = true;
}

function renderCountdown() {
  const left = (state.agent.nextAt || 0) - Date.now();
  $('countdown').textContent = state.ctl.running && left > 0 ? `resumes in ${A.fmtClock(left)}` : '';
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const [k, v] of Object.entries(changes)) {
    if (k === 'settings') state.settings = A.merge(A.DEFAULTS, v.newValue || {});
    else if (k in state) state[k] = v.newValue || {};
  }
  render();
});

(async () => {
  const got = await chrome.storage.local.get(['settings', 'stats', 'ctl', 'agent']);
  state.settings = A.merge(A.DEFAULTS, got.settings || {});
  state.stats = got.stats || null;
  state.ctl = got.ctl || {};
  state.agent = got.agent || {};
  render();
  setInterval(renderCountdown, 1000);
})();

// Aurora's eyes follow the mouse in the popup.
const face = () => document.querySelector('#mascot .aurora-mascot');
document.addEventListener('pointermove', (e) => A.gaze(face(), { x: e.clientX, y: e.clientY }), { passive: true });
document.addEventListener('pointerleave', () => A.gaze(face(), null));
$('mascot').addEventListener('click', () => A.react(face()));

// Store builds: the free plan's replies left today, and the way to Pro. Unpacked builds show nothing new.
async function planLine() {
  const P = self.SyferPro;
  if (!P) return;
  await P.ready();
  if (P.tier === 'dev') return;
  const q = $('quota');
  if (P.tier === 'pro') {
    q.textContent = P.label();
    return;
  }
  const left = await P.left('reply');
  q.innerHTML = '';
  const b = document.createElement('button');
  b.className = 'pro-link';
  b.textContent = `${left} / ${P.cap('reply')} free replies · Go Pro`;
  b.addEventListener('click', () => P.sheet());
  q.appendChild(b);
}
