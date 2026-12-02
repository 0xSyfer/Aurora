/* Aurora — background service worker.
   Owns: start/stop control (`ctl`), Claude API calls, stats & per-account memory. */
importScripts('shared.js', 'syfer-pro.js');
const A = self.Aurora;
const P = self.SyferPro; // free plan and Pro (store builds only: unpacked builds have everything)
P.listen();

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const X_URL = /^https:\/\/(x|twitter)\.com\//;

// Serialize every read-modify-write on stats/memory so concurrent tabs never clobber each other.
let chain = Promise.resolve();
function serial(fn) {
  const p = chain.then(fn);
  chain = p.catch(() => {});
  return p;
}

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: A.merge(A.DEFAULTS, settings || {}), ctl: { running: false, tabId: null, runId: 0 } });
  if (reason === 'install') chrome.runtime.openOptionsPage();
});

chrome.runtime.onStartup.addListener(() => chrome.storage.local.set({ ctl: { running: false, tabId: null, runId: 0 } }));

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const { ctl } = await chrome.storage.local.get('ctl');
  if (ctl?.running && ctl.tabId === tabId) await setCtl({ running: false });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.ctl) paintBadge(changes.ctl.newValue);
});

function paintBadge(ctl) {
  chrome.action.setBadgeBackgroundColor({ color: '#3DF5B5' });
  chrome.action.setBadgeText({ text: ctl?.running ? 'ON' : '' });
}

async function setCtl(patch) {
  const { ctl } = await chrome.storage.local.get('ctl');
  const next = { running: false, tabId: null, runId: 0, ...ctl, ...patch };
  await chrome.storage.local.set({ ctl: next });
  return next;
}

// ---------- messages
const HANDLERS = {
  ping: () => ({ pong: true }),
  whoami: (m, sender) => ({ tabId: sender.tab?.id ?? null }),
  'agent:start': async (m, sender) => {
    const tabId = m.tabId ?? sender.tab?.id;
    if (!tabId) throw new Error('No X tab found.');
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    if (!tab || (tab.url && !X_URL.test(tab.url))) throw new Error('Aurora only works on x.com.');
    return { ctl: await setCtl({ running: true, tabId, runId: Date.now() }) };
  },
  'agent:stop': async () => ({ ctl: await setCtl({ running: false }) }),
  generate: (m) => generate(m.tweet, { test: !!m.test }),
  judge: (m) => judge(m.tweet),
  track: (m) => serial(() => track(m)),
  'open-options': () => {
    chrome.runtime.openOptionsPage();
    return {};
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = HANDLERS[msg?.type];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(msg, sender))
    .then(
      (res) => sendResponse({ ok: true, ...res }),
      (err) => sendResponse({ ok: false, error: err?.message || String(err), fatal: !!err?.fatal, pro: err?.pro || null }),
    );
  return true;
});

// ---------- Claude
// The model thinks before it writes: it works out what the post is doing, what the picture shows
// and who the author is. Without that, even a good prompt gives back the post's own words with a twist.
// Haiku needs a bit more thinking than the bigger models to get there.
const EFFORT = { 'claude-haiku-5-5': 'medium', 'claude-sonnet-5-5': 'low', 'claude-opus-5-5': 'low' };
function requestBody(model, s, tweet, recent = [], images = []) {
  return {
    model: model.id,
    max_tokens: 8000, // thinking counts toward it; replies themselves are tiny
    thinking: { type: 'adaptive' },
    output_config: { effort: EFFORT[model.id] || 'low' },
    // Same instructions on every reply: cached, so after the first reply they cost a tenth of the price.
    system: [{ type: 'text', text: A.systemPrompt(s.ai.style, s.ai), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: [...images, { type: 'text', text: A.userPrompt(tweet, recent) }] }],
  };
}

// X serves each picture in several sizes: "small" (680 px) is enough to understand it and keeps the cost tiny.
// Only X's own image server is fetched.
function smallImage(url) {
  const m = String(url || '').match(/^(https:\/\/pbs\.twimg\.com\/[^?#]+?)(?:\.(jpe?g|png|webp))?(?:\?([^#]*))?$/i);
  if (!m) return null;
  const fmt = (m[2] || new URLSearchParams(m[3] || '').get('format') || 'jpg').toLowerCase().replace('jpeg', 'jpg');
  return `${m[1]}?format=${fmt}&name=small`;
}
function base64(buf) {
  const a = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
async function imageBlock(url) {
  const src = smallImage(url);
  if (!src) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(src, { signal: ctrl.signal, credentials: 'omit' });
    const type = (res.headers.get('content-type') || '').split(';')[0].trim();
    if (!res.ok || !/^image\/(jpeg|png|gif|webp)$/.test(type)) return null;
    const buf = await res.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > 3.5e6) return null;
    return { type: 'image', source: { type: 'base64', media_type: type, data: base64(buf) } };
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function apiError(status, data) {
  const msg = data?.error?.message || '';
  const err = new Error(
    status === 401 ? 'Invalid Claude API key. Check it in Aurora settings.'
      : status === 403 ? 'This API key has no access to this model.'
      : status === 429 ? 'API rate limit reached. Try again in a moment.'
      : status === 529 || status >= 500 ? 'The Claude API is overloaded. Try again in a moment.'
      : /credit/i.test(msg) ? 'Your API credit is used up. Top up your Claude Console account.'
      : msg || `API error (${status}).`,
  );
  err.fatal = status === 401 || status === 403 || /credit/i.test(msg);
  return err;
}

// Last replies Aurora wrote, so she doesn't repeat herself, and the last 3 under each author,
// so she talks to them like someone who has been there before (the tester in Settings doesn't count).
const RECENT_MAX = 12;
const TALK_MAX = 500;
async function generate(tweet, { test = false } = {}) {
  const s = await A.getSettings();
  if (!s.ai.apiKey) throw Object.assign(new Error('Add your Claude API key in Aurora settings.'), { fatal: true });
  const quota = await P.take(test ? 'test' : 'reply');
  if (!quota.ok) throw Object.assign(new Error(`Free plan: ${quota.limit} ${test ? 'test replies' : 'AI replies'} a day. Aurora Pro has no limit.`), { fatal: !test, pro: test ? 'test' : 'reply' });
  const { recent = [], talk = {} } = await chrome.storage.local.get(['recent', 'talk']);
  const key = String(tweet.handle || '').toLowerCase();
  const model = (P.can('models') && A.MODELS.find((m) => m.id === s.ai.model)) || A.MODELS[0]; // Sonnet and Opus come with Pro

  // Up to 2 pictures of the post and 1 of the post it quotes.
  const media = (tweet.media || []).filter((m) => m && m.url);
  const pics = [...media.filter((m) => m.from !== 'quote').slice(0, 2), ...media.filter((m) => m.from === 'quote').slice(0, 1)];
  const loaded = await Promise.all(pics.map((m) => imageBlock(m.url)));
  // shape: tiny, emoji, question… picked at random so replies don't all share one tidy rhythm
  const post = { ...tweet, media, shown: pics.filter((_, i) => loaded[i]), past: test ? [] : talk[key] || [], shape: A.pickShape(s.ai) };
  let images = loaded.filter(Boolean);

  const ask = async (p) => {
    try {
      return await callClaude(s.ai.apiKey, model, requestBody(model, s, images.length ? p : { ...p, shown: [] }, recent, images));
    } catch (e) {
      if (!images.length || e.fatal || !/image|media|base64/i.test(e.message)) throw e;
      images = []; // X sent a picture the API can't read: go on without pictures
      return callClaude(s.ai.apiKey, model, requestBody(model, s, { ...p, shown: [] }, recent, []));
    }
  };
  let data = await ask(post);
  if (data.stop_reason === 'refusal') return { skip: true, reason: 'topic declined by the model' };
  let r = A.pickReply(textOf(data), { ai: s.ai, post: tweet.text, recent });
  // Every draft failed a check (too long, sounded like AI…): one more try, told what went wrong.
  if (r.skip && r.drafts.length) {
    data = await ask({ ...post, rejected: r.drafts.map((d) => ({ text: d.text, why: d.why })) });
    if (data.stop_reason === 'refusal') return { skip: true, reason: 'topic declined by the model' };
    const second = A.pickReply(textOf(data), { ai: s.ai, post: tweet.text, recent });
    r = { ...second, drafts: [...r.drafts, ...second.drafts] };
  }
  if (r.text && !test) serial(() => remember(r.text, key, tweet.text));
  return r;
}

// Should this post be bookmarked? Always asks Haiku (the cheapest model): a yes/no needs no more.
async function judge(tweet) {
  const s = await A.getSettings();
  await P.ready();
  if (!P.can('bookmarks')) return { save: false }; // AI bookmarks come with Pro (keyword matches still save)
  if (!s.ai.apiKey) throw Object.assign(new Error('Add your Claude API key in Aurora settings.'), { fatal: true });
  const model = A.MODELS[0];
  const data = await callClaude(s.ai.apiKey, model, {
    model: model.id,
    max_tokens: 16,
    thinking: { type: 'disabled' },
    system: A.judgePrompt(s.bookmark.topics),
    messages: [{ role: 'user', content: A.judgeUser(tweet) }],
  });
  return { save: data.stop_reason !== 'refusal' && /^\W*yes\b/i.test(textOf(data)) };
}

const textOf = (data) => (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

async function callClaude(apiKey, model, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45000);
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey.trim(),
        'anthropic-version': API_VERSION,
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'The Claude API took too long to answer.' : 'Couldn’t reach the Claude API (network).');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res.status, data);
  serial(() => addUsage(model, data.usage));
  return data;
}

async function remember(text, key, post) {
  const { recent = [], talk = {} } = await chrome.storage.local.get(['recent', 'talk']);
  recent.push(text);
  const out = { recent: recent.slice(-RECENT_MAX) };
  if (key) {
    const list = (talk[key] || []).concat({ at: Date.now(), post: String(post || '').slice(0, 140), reply: text }).slice(-3);
    delete talk[key];
    talk[key] = list; // most recently talked-to last, so the oldest go first
    const keys = Object.keys(talk);
    for (const k of keys.slice(0, Math.max(0, keys.length - TALK_MAX))) delete talk[k];
    out.talk = talk;
  }
  await chrome.storage.local.set(out);
}

// ---------- stats & memory
async function addUsage(model, usage) {
  if (!usage) return;
  const { stats } = await chrome.storage.local.get('stats');
  const s = A.freshStats(stats);
  const write = usage.cache_creation_input_tokens || 0;
  const read = usage.cache_read_input_tokens || 0;
  const inTok = (usage.input_tokens || 0) + write + read;
  const outTok = usage.output_tokens || 0;
  // cache writes cost 1.25× the input price, cache reads 0.1×
  const cost = (((usage.input_tokens || 0) + write * 1.25 + read * 0.1) * model.in + outTok * model.out) / 1e6;
  s.inTok += inTok;
  s.outTok += outTok;
  s.cost += cost;
  s.total.cost = (s.total.cost || 0) + cost;
  await chrome.storage.local.set({ stats: s });
}

const ACTION = { like: ['likes', 'l'], reply: ['replies', 'r'], follow: ['follows', 'f'], retweet: ['retweets', 't'], bookmark: ['bookmarks', 'b'] };

async function track({ action, tweetId, handle }) {
  const def = ACTION[action];
  if (!def) return {};
  const { stats, memory } = await chrome.storage.local.get(['stats', 'memory']);
  const s = A.freshStats(stats);
  s[def[0]] += 1;
  s.total[def[0]] = (s.total[def[0]] || 0) + 1;

  const now = Date.now();
  const m = memory && memory.users ? memory : { users: {}, seen: [] };
  for (const h of Object.keys(m.users)) {
    m.users[h] = m.users[h].filter((e) => now - e.t < A.DAY);
    if (!m.users[h].length) delete m.users[h];
  }
  const key = String(handle || '').toLowerCase();
  if (key) {
    const list = m.users[key] || (m.users[key] = []);
    let entry = list.find((e) => e.id === tweetId);
    if (!entry) list.push((entry = { t: now, id: tweetId, a: '' }));
    if (!entry.a.includes(def[1])) entry.a += def[1];
  }
  if (tweetId && !m.seen.includes(tweetId)) {
    m.seen.push(tweetId);
    if (m.seen.length > 5000) m.seen.splice(0, m.seen.length - 5000);
  }
  await chrome.storage.local.set({ stats: s, memory: m });
  return { stats: s };
}
