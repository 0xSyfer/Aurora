/* Aurora — the agent living inside x.com.
   - Autopilot: walks the feed, decides per post (shared.js → decide), likes / replies / reposts / follows,
     with the Aurora cursor showing every move. Reloads X between sessions.
   - Manual: an "Aurora" button in reply composers writes the reply for you.
   - Live panel: the floating Aurora window with status, stop, skip break, metrics and rules. */
(() => {
  'use strict';
  if (window.__auroraAgent) return;
  window.__auroraAgent = true;

  const A = self.Aurora;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const rand = (a, b) => a + Math.random() * (b - a);
  const norm = (s) => String(s || '').replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\s+/g, ' ').trim();

  let settings = A.clone(A.DEFAULTS);
  let ctl = { running: false, tabId: null, runId: 0 };
  let status = A.clone(A.AGENT_IDLE);
  let stats = A.freshStats(null);
  let ui = { widgetOpen: false, pos: null, orbPos: null };
  let tabId = null;
  let me = '';
  let dead = false;

  const tweetData = new Map(); // tweet id → data read from X's GraphQL responses (inject.js)
  const promoted = new Set();
  const checked = new Set(); // evaluated during this page's life
  let seen = new Set(); // already acted on (persisted)

  // ---------------------------------------------------------------- plumbing
  const alive = () => {
    try { return !!chrome.runtime?.id; } catch (_) { return false; }
  };
  const RELOAD_MSG = 'Aurora was updated: reload this X tab.';
  function send(msg) {
    return new Promise((resolve) => {
      if (!alive()) {
        dead = true;
        return resolve({ ok: false, error: RELOAD_MSG });
      }
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          const err = chrome.runtime.lastError;
          resolve(err ? { ok: false, error: err.message } : res || { ok: false, error: 'No answer.' });
        });
      } catch (_) {
        dead = true;
        resolve({ ok: false, error: RELOAD_MSG });
      }
    });
  }
  const store = {
    get: (k) => (alive() ? chrome.storage.local.get(k).catch(() => ({})) : Promise.resolve({})),
    set: (o) => (alive() ? chrome.storage.local.set(o).catch(() => {}) : Promise.resolve()),
  };

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__aurora !== 'graphql') return;
    for (const t of e.data.tweets || []) tweetData.set(t.id, t);
    for (const id of e.data.promoted || []) promoted.add(id);
    if (tweetData.size > 4000) {
      let n = tweetData.size - 3000;
      for (const k of tweetData.keys()) {
        tweetData.delete(k);
        if (--n <= 0) break;
      }
    }
  });
  window.postMessage({ __aurora: 'hello' }, location.origin);

  // ---------------------------------------------------------------- timing
  const waiters = new Set();
  function wait(ms) {
    return new Promise((resolve) => {
      const w = { resolve, t: setTimeout(() => { waiters.delete(w); resolve(); }, Math.max(0, ms)) };
      waiters.add(w);
    });
  }
  function wakeAll() {
    for (const w of waiters) { clearTimeout(w.t); w.resolve(); }
    waiters.clear();
  }
  const SPEED = [2.2, 1.5, 1, 0.7, 0.45]; // Zen → Turbo
  const factor = () => SPEED[(settings.general.speed | 0) - 1] ?? 1;
  const pace = (a, b) => wait(rand(a, b) * factor());
  async function waitFor(fn, timeout = 4000, every = 120) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      if (stopping()) return null;
      await wait(every);
    }
    return fn() || null;
  }

  const cursor = self.AuroraCursor.create({ sleep: wait });
  const cursorOn = () => settings.general.cursor !== false;

  // ---------------------------------------------------------------- DOM reading
  function tweetRef(art) {
    const time = art.querySelector('time');
    const link = time && time.closest('a[href*="/status/"]');
    const m = link && link.getAttribute('href').match(/^\/([^/?#]+)\/status\/(\d+)/);
    return m ? { handle: m[1], id: m[2] } : null; // ads have no timestamp → null
  }
  const findArticle = (id) => $$('article[data-testid="tweet"]').find((a) => tweetRef(a)?.id === id) || null;
  function countFrom(art, ids) {
    for (const id of ids) {
      const b = art.querySelector(`[data-testid="${id}"]`);
      if (!b) continue;
      const m = (b.getAttribute('aria-label') || '').match(/\d[\d\s.,  ]*/);
      return m ? Number(m[0].replace(/\D/g, '')) || 0 : 0;
    }
    return null;
  }
  function myHandle() {
    const href = $('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href') || '';
    return href.replace(/^\//, '').split(/[/?#]/)[0].toLowerCase();
  }

  function extractTweet(art) {
    const ref = tweetRef(art);
    if (!ref) return null;
    me = me || myHandle();
    const d = tweetData.get(ref.id);
    const u = d?.user || {};
    const textEl = art.querySelector('[data-testid="tweetText"]');
    const nameEl = art.querySelector('[data-testid="User-Name"]');
    const replyBtn = art.querySelector('[data-testid="reply"]');
    const handle = u.handle || ref.handle;
    return {
      id: ref.id,
      handle,
      userId: u.id || null,
      name: u.name || nameEl?.querySelector('span')?.textContent?.trim() || handle,
      text: d?.text || textEl?.innerText?.trim() || '',
      lang: d?.lang || textEl?.getAttribute('lang') || '',
      createdAt: d?.createdAt || Date.parse(art.querySelector('time')?.getAttribute('datetime') || '') || 0,
      replies: d?.replies ?? countFrom(art, ['reply']),
      retweets: d?.retweets ?? countFrom(art, ['retweet', 'unretweet']),
      likes: d?.likes ?? countFrom(art, ['like', 'unlike']),
      bookmarks: d?.bookmarks ?? null,
      followers: u.followers ?? null,
      verified: u.verified ?? !!nameEl?.querySelector('[data-testid="icon-verified"]'),
      following: u.following ?? null,
      followedBy: u.followedBy ?? null,
      liked: !!art.querySelector('[data-testid="unlike"]'),
      retweeted: !!art.querySelector('[data-testid="unretweet"]'),
      bookmarked: d?.bookmarked ?? !!art.querySelector('[data-testid="removeBookmark"]'),
      promoted: promoted.has(ref.id),
      isMe: !!me && handle.toLowerCase() === me,
      canReply: !!replyBtn && replyBtn.getAttribute('aria-disabled') !== 'true',
    };
  }

  // ---------------------------------------------------------------- the post as the reply sees it
  // Everything around the post: its pictures, the post it quotes or answers, the link preview,
  // and who wrote it (bio, other recent posts), so the reply sounds like someone who knows them.
  function postsBy(handle, skipId) {
    const key = String(handle || '').toLowerCase();
    const out = [];
    for (const d of tweetData.values()) {
      if (d.id !== skipId && !d.isRT && d.text && d.user?.handle?.toLowerCase() === key) out.push(d);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
  // When X hasn't shown Aurora enough of their posts yet, she asks X for their latest ones
  // (the call X makes when you open their profile), at most every 6 hours per author.
  // After 3 failures in a row she stops asking for this tab.
  const askedAt = new Map();
  const waiting = new Map();
  let askSeq = 0;
  let askFails = 0;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__aurora !== 'posts-res') return;
    waiting.get(e.data.id)?.(e.data);
  });
  function loadAuthor(t, ms = 6000) {
    const key = String(t.handle || '').toLowerCase();
    if (!t.userId || askFails >= 3 || postsBy(key, t.id).length >= 4) return Promise.resolve();
    if (Date.now() - (askedAt.get(key) || 0) < 6 * 36e5) return Promise.resolve();
    askedAt.set(key, Date.now());
    return new Promise((resolve) => {
      const id = ++askSeq;
      let timer = 0;
      const finish = (d) => {
        clearTimeout(timer);
        waiting.delete(id);
        askFails = d.status === 200 ? 0 : askFails + 1;
        resolve();
      };
      timer = setTimeout(() => finish({ status: 0 }), ms);
      waiting.set(id, finish);
      window.postMessage({ __aurora: 'posts-of', id, userId: t.userId }, location.origin);
    });
  }
  // Pictures straight from the page, for posts X's data didn't cover.
  function domMedia(art) {
    const out = [];
    for (const img of art.querySelectorAll('[data-testid="tweetPhoto"] img')) {
      if (/^https:\/\/pbs\.twimg\.com\/media\//.test(img.src)) out.push({ kind: 'photo', url: img.src, alt: img.alt && img.alt !== 'Image' ? img.alt : '', from: 'post' });
    }
    for (const v of art.querySelectorAll('video[poster]')) {
      if (/^https:\/\/pbs\.twimg\.com\//.test(v.poster)) out.push({ kind: 'video', url: v.poster, alt: '', from: 'post' });
    }
    return out.slice(0, 2);
  }
  function postContext(t, art) {
    const d = t.id ? tweetData.get(t.id) : null;
    const q = d?.quoteId ? tweetData.get(d.quoteId) : null;
    const parent = d?.replyToId ? tweetData.get(d.replyToId) : null;
    const media = d ? (d.media || []).map((m) => ({ ...m, from: 'post' })) : art ? domMedia(art) : [];
    if (q) media.push(...(q.media || []).slice(0, 1).map((m) => ({ ...m, from: 'quote' })));
    return {
      handle: t.handle,
      name: t.name,
      text: t.text,
      lang: t.lang,
      createdAt: t.createdAt || 0,
      likes: t.likes ?? null,
      replies: t.replies ?? null,
      followers: t.followers ?? null,
      verified: !!t.verified,
      following: !!t.following,
      followedBy: !!t.followedBy,
      bio: d?.user?.bio || '',
      media,
      quote: q ? { handle: q.user?.handle || '', text: q.text } : null,
      parent: d?.replyToHandle ? { handle: parent?.user?.handle || d.replyToHandle, text: parent?.text || '' } : null,
      card: d?.card || null,
      history: postsBy(t.handle, t.id).slice(0, 6).map((p) => ({ text: p.text.slice(0, 300), at: p.createdAt })),
    };
  }

  // ---------------------------------------------------------------- DOM acting
  function point(el) {
    const r = el.getBoundingClientRect();
    return { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  }
  function click(el) {
    const o = point(el);
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', o));
    el.dispatchEvent(new PointerEvent('pointerup', { ...o, pointerType: 'mouse', isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', o));
    el.click();
  }
  function hover(el) {
    const o = point(el);
    for (const [C, type, bubbles] of [[PointerEvent, 'pointerover', true], [PointerEvent, 'pointerenter', false], [MouseEvent, 'mouseover', true], [MouseEvent, 'mouseenter', false], [MouseEvent, 'mousemove', true]]) {
      el.dispatchEvent(new C(type, { ...o, bubbles }));
    }
  }
  function unhover(el) {
    if (!el?.isConnected) return;
    const o = { ...point(el), relatedTarget: document.body };
    for (const [C, type, bubbles] of [[PointerEvent, 'pointerout', true], [PointerEvent, 'pointerleave', false], [MouseEvent, 'mouseout', true], [MouseEvent, 'mouseleave', false]]) {
      el.dispatchEvent(new C(type, { ...o, bubbles }));
    }
  }
  function pressEscape() {
    const t = document.activeElement || document.body;
    for (const type of ['keydown', 'keyup']) t.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
  }

  // Cursor glides to the element, hovers it, plays the click, then the real click happens.
  // Returns false (and clicks nothing) if Stop was pressed meanwhile.
  async function tap(el, kind = 'click') {
    if (!el) return false;
    if (cursorOn()) {
      await cursor.moveTo(el);
      cursor.ring(el);
      await pace(160, 380);
      if (stopping()) {
        cursor.unring();
        return false;
      }
      await cursor.press(kind);
      cursor.unring();
    } else if (stopping()) return false;
    click(el);
    return true;
  }

  // ---- typing into X's composer (a Draft.js editor)
  // execCommand('insertText') makes Draft.js duplicate text ("nice nice …"). A paste event is the one
  // insertion Draft.js handles cleanly, so Aurora "types" by pasting one character at a time.
  const editorOf = (target) => (target.isContentEditable ? target : target.querySelector('[contenteditable="true"]') || target);
  const graphemes = (s) => (typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter().segment(s)].map((g) => g.segment) : Array.from(s));
  function pasteText(ce, s) {
    const dt = new DataTransfer();
    dt.setData('text/plain', s);
    ce.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }
  // Select everything in a way Draft.js notices (it syncs its selection on mouseup / keyup).
  async function selectAllIn(ce) {
    ce.focus();
    const range = document.createRange();
    range.selectNodeContents(ce);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ce.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }));
    ce.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    await wait(60);
  }
  // Where the last typed letter sits (Draft.js puts the caret where the browser can't measure it).
  function caretPoint(ce) {
    const walker = document.createTreeWalker(ce, NodeFilter.SHOW_TEXT);
    let last = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.nodeValue.length) last = n;
    if (!last) return null;
    const range = document.createRange();
    range.setStart(last, last.nodeValue.length - 1);
    range.setEnd(last, last.nodeValue.length);
    const r = range.getBoundingClientRect();
    return r.height > 0 ? { x: r.right + 2, y: r.top + r.height * 0.6 } : null;
  }
  /** Writes `text` letter by letter (perChar ms ≈ delay per letter; 0 = all at once). Replaces what was there. */
  async function typeText(target, text, { perChar = 0, follow = false } = {}) {
    const ce = editorOf(target);
    ce.focus();
    await wait(60);
    if (norm(ce.innerText)) await selectAllIn(ce);
    if (!perChar) pasteText(ce, text);
    else {
      for (const ch of graphemes(text)) {
        if (stopping()) return false;
        pasteText(ce, ch);
        if (follow) {
          const p = caretPoint(ce);
          if (p) cursor.jump(p);
        }
        const pause = /[,.!?;:]/.test(ch) ? 3 : ch === ' ' ? 1.5 : 1;
        await wait(perChar * rand(0.55, 1.5) * pause);
      }
    }
    await wait(250);
    if (norm(ce.innerText) === norm(text)) return true;
    // Something interfered: replace everything in one go.
    await selectAllIn(ce);
    pasteText(ce, text);
    await wait(300);
    return norm(ce.innerText) === norm(text);
  }

  async function doLike(id) {
    const b = findArticle(id)?.querySelector('[data-testid="like"]');
    if (!b || !(await tap(b, 'like'))) return false;
    return !!(await waitFor(() => findArticle(id)?.querySelector('[data-testid="unlike"]'), 3000));
  }

  async function doRetweet(id) {
    const b = findArticle(id)?.querySelector('[data-testid="retweet"]');
    if (!b || !(await tap(b))) return false;
    const confirm = await waitFor(() => $('[data-testid="retweetConfirm"]'), 3000);
    await pace(250, 600);
    if (!confirm || !(await tap(confirm, 'retweet'))) {
      pressEscape();
      return false;
    }
    return !!(await waitFor(() => findArticle(id)?.querySelector('[data-testid="unretweet"]'), 4000));
  }

  async function doBookmark(id) {
    const b = findArticle(id)?.querySelector('[data-testid="bookmark"]');
    if (!b || !(await tap(b, 'bookmark'))) return false;
    return !!(await waitFor(() => findArticle(id)?.querySelector('[data-testid="removeBookmark"]'), 3000));
  }

  async function closeComposer(dialog) {
    const close = dialog?.isConnected && dialog.querySelector('[data-testid="app-bar-close"]');
    if (close) click(close);
    else pressEscape();
    await wait(500);
    const sheet = $('[data-testid="confirmationSheetDialog"]');
    if (sheet) {
      const discard = $$('button, [role="button"]', sheet).find((b) => /discard|supprimer|ignorer|abandonner|descartar|verwerfen/i.test(b.innerText || ''))
        || sheet.querySelector('[data-testid="confirmationSheetCancel"]');
      if (discard) click(discard);
      await wait(400);
    }
  }

  async function doReply(id, text) {
    const btn = findArticle(id)?.querySelector('[data-testid="reply"]');
    if (!btn || btn.getAttribute('aria-disabled') === 'true') return false;
    if (!(await tap(btn))) return false;
    const editor = await waitFor(() => $('[role="dialog"] [data-testid="tweetTextarea_0"]'), 6000);
    if (!editor) return false;
    const dialog = editor.closest('[role="dialog"]');
    await pace(400, 900);
    await setStatus({ phase: 'typing' });
    if (cursorOn()) {
      await cursor.moveTo(editor, { ox: 0.1, oy: 0.5 });
      cursor.say('typing…', 'talk');
    }
    const perChar = Math.min(85, 5200 / Math.max(1, text.length)) * factor(); // ~human speed, long replies stay under ~6s
    if (stopping() || !(await typeText(editor, text, { perChar, follow: cursorOn() }))) {
      await closeComposer(dialog);
      return false;
    }
    await pace(600, 1300);
    const sendBtn = await waitFor(() => {
      const b = dialog.querySelector('[data-testid="tweetButton"]');
      return b && b.getAttribute('aria-disabled') !== 'true' && !b.disabled ? b : null;
    }, 4000);
    if (!sendBtn || !(await tap(sendBtn, 'reply'))) { // Stop pressed while typing: nothing gets posted
      await closeComposer(dialog);
      return false;
    }
    const sent = await waitFor(() => (!editor.isConnected ? true : null), 12000);
    if (!sent) {
      await closeComposer(dialog);
      return false;
    }
    return true;
  }

  async function doFollow(id) {
    const avatar = findArticle(id)?.querySelector('[data-testid="Tweet-User-Avatar"]');
    const target = avatar?.querySelector('a[href^="/"]') || avatar;
    if (!target) return false;
    if (cursorOn()) {
      await cursor.moveTo(target);
      cursor.ring(target);
    }
    hover(target);
    const card = await waitFor(() => $('[data-testid="HoverCard"]'), 4500);
    cursor.unring();
    let ok = false;
    if (card && !card.querySelector('[data-testid$="-unfollow"]')) {
      const btn = card.querySelector('[data-testid$="-follow"]');
      await pace(300, 700);
      if (btn && (await tap(btn, 'follow'))) ok = !!(await waitFor(() => card.querySelector('[data-testid$="-unfollow"]'), 3500));
    }
    unhover(target);
    if (card) unhover(card);
    return ok;
  }

  // X's own warnings (rate limit, "looks automated"…): stop right away to protect the account.
  function xWarning() {
    const txt = $$('[data-testid="toast"], [role="alert"]').map((e) => e.innerText || '').join(' ');
    return /automat|unusual|inhabituel|suspicious|suspect|rate limit|daily limit|limite quotidienne|try again later|réessayez plus tard|over the limit/i.test(txt)
      ? norm(txt).slice(0, 180) : '';
  }

  // ---------------------------------------------------------------- debug badges
  const LABEL = { like: 'like', reply: 'reply', retweet: 'repost', follow: 'follow', bookmark: 'bookmark' };
  const planText = (plan) => ['reply', 'like', 'bookmark', 'retweet', 'follow'].filter((k) => plan[k]).map((k) => (plan[k] === 'ask' ? `${LABEL[k]}?` : LABEL[k])).join(' + ');
  function annotate(art, text, kind) {
    if (!settings.general.debug || !art?.isConnected) return;
    art.setAttribute('data-aurora-note', `Aurora · ${text}`);
    art.setAttribute('data-aurora-kind', kind);
  }
  function clearNotes() {
    for (const a of $$('[data-aurora-note]')) {
      a.removeAttribute('data-aurora-note');
      a.removeAttribute('data-aurora-kind');
    }
  }

  // ---------------------------------------------------------------- agent loop
  class Stopped extends Error {}
  class Fatal extends Error {}
  let loop = null;
  let loopRunId = 0;
  let stopFlag = false;
  let lastPill = 0;
  const mine = () => !!ctl.running && ctl.tabId === tabId && tabId != null;
  const stopping = () => loop !== null && (stopFlag || dead || !mine() || ctl.runId !== loopRunId);
  function guard() {
    if (stopping()) throw new Stopped();
  }

  function syncLoop() {
    if (loop) {
      if (!mine() || ctl.runId !== loopRunId || dead) {
        stopFlag = true;
        cursor.cancel();
        wakeAll();
      }
      return;
    }
    if (!mine() || dead) return;
    stopFlag = false;
    loopRunId = ctl.runId;
    loop = runAgent().finally(() => {
      loop = null;
      stopFlag = false;
      renderWidget();
      if (mine() && ctl.runId !== loopRunId) syncLoop(); // a new run was requested meanwhile
    });
  }

  async function setStatus(patch) {
    const next = { ...status, ...patch, runId: loopRunId || status.runId, tabId };
    const changed = Object.keys(next).some((k) => next[k] !== status[k]);
    status = next;
    if (changed) {
      renderWidget();
      await store.set({ agent: status });
    }
  }

  async function userCounts(handle) {
    const { memory } = await store.get('memory');
    const now = Date.now();
    const list = (memory?.users?.[String(handle).toLowerCase()] || []).filter((e) => now - e.t < A.DAY);
    return { total: list.length, replies: list.filter((e) => e.a.includes('r')).length };
  }

  const NOT_FEED = /\/status\/\d+|^\/(messages|notifications|settings|i\/(bookmarks|grok|premium|verified|account_analytics))/;
  async function ensureFeed() {
    if (!NOT_FEED.test(location.pathname)) return true;
    await setStatus({ phase: 'scanning', activity: 'Heading back to your home feed' });
    const home = $('a[data-testid="AppTabBar_Home_Link"]');
    if (home) await tap(home);
    else location.assign('/home');
    await pace(2500, 4000);
    return !NOT_FEED.test(location.pathname);
  }

  function newPostsButton() {
    const pill = $('[data-testid="pillLabel"]');
    if (pill) return pill.closest('[role="button"], button') || pill;
    return $$('[data-testid="cellInnerDiv"] [role="button"], [data-testid="cellInnerDiv"] button')
      .find((b) => /^(show|afficher|voir|mostrar|mostra|anzeigen)\s+\d/i.test(norm(b.innerText))) || null;
  }

  // Soft refresh while scrolling (nothing interesting): back to top, click Home / "Show new posts".
  async function refreshFeed(reason) {
    await setStatus({ phase: 'scanning', activity: reason });
    if (cursorOn()) cursor.say('refreshing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await pace(900, 1500);
    const target = newPostsButton() || (location.pathname === '/home' ? $('a[data-testid="AppTabBar_Home_Link"]') : null);
    if (target) await tap(target, 'refresh');
    await pace(2500, 4000);
  }

  // Hard refresh between sessions: a real page reload, then the run resumes by itself.
  async function reloadPage() {
    await setStatus({ refresh: false, nextAt: 0, phase: 'scanning', activity: 'Reloading X for a fresh feed…' });
    const home = $('a[data-testid="AppTabBar_Home_Link"]');
    if (home && cursorOn()) {
      cursor.say('refreshing');
      await cursor.moveTo(home);
      cursor.ring(home);
      await pace(250, 450);
      await cursor.press('refresh');
      cursor.unring();
    }
    await wait(400);
    guard();
    location.reload();
    await wait(30000); // the page is going away
  }

  async function clickNewPosts() {
    if (Date.now() - lastPill < 60000) return false;
    const pill = newPostsButton();
    if (!pill) return false;
    lastPill = Date.now();
    await setStatus({ phase: 'scanning', activity: 'New posts! Loading them' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await pace(600, 1200);
    await tap(pill, 'refresh');
    await pace(2000, 3500);
    return true;
  }

  async function scrollFeed() {
    await setStatus({ phase: 'scanning', activity: 'Scrolling the feed…' });
    if (cursorOn()) {
      const col = $('[data-testid="primaryColumn"]');
      const r = col ? col.getBoundingClientRect() : { left: innerWidth * 0.3, width: innerWidth * 0.4 };
      cursor.say('scrolling');
      await cursor.moveTo({ x: r.left + r.width * rand(0.55, 0.85), y: innerHeight * rand(0.45, 0.65) }, { speed: 0.8 });
    }
    window.scrollBy({ top: innerHeight * rand(0.55, 0.85), behavior: 'smooth' });
    await pace(1100, 2200);
  }

  function nextCandidate() {
    const limit = innerHeight * 1.5;
    for (const art of $$('article[data-testid="tweet"]')) {
      if (art.closest('[role="dialog"]')) continue;
      const ref = tweetRef(art);
      if (!ref || checked.has(ref.id)) continue;
      const r = art.getBoundingClientRect();
      if (r.bottom < 0) {
        checked.add(ref.id);
        continue;
      }
      return r.top > limit ? null : art;
    }
    return null;
  }

  async function handleTweet(art) {
    const t = extractTweet(art);
    if (!t) return 'skip';
    checked.add(t.id);
    if (seen.has(t.id)) {
      annotate(art, 'already handled', 'skip');
      return 'skip';
    }
    const counts = await userCounts(t.handle);
    const ctx = { userTotal24h: counts.total, userReplies24h: counts.replies, repliesToday: A.freshStats(stats).replies, canAsk: !!settings.ai.apiKey };
    let plan = A.decide(t, settings, ctx);
    if (plan.skip) {
      annotate(art, plan.skip, 'skip');
      return 'skip';
    }

    // Worth a bookmark? Haiku reads the post while the cursor does.
    const verdict = plan.bookmark === 'ask' ? send({ type: 'judge', tweet: { handle: t.handle, text: t.text } }) : null;
    // Who wrote it? Their latest posts load while the cursor reads.
    const author = plan.reply ? loadAuthor(t) : null;

    annotate(art, `planned: ${planText(plan)}`, 'plan');
    art.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await setStatus({ phase: 'scanning', activity: `Reading @${t.handle}’s post` });
    await wait(450); // let the scroll settle before the cursor moves
    const readMs = rand(1200, 2800) * factor();
    if (cursorOn()) await cursor.wander(art.querySelector('[data-testid="tweetText"]') || art, readMs);
    else await wait(readMs);
    guard();

    if (verdict) {
      const v = await verdict;
      guard();
      if (!v.ok && v.fatal) throw new Fatal(v.error);
      ctx.bookmarkVerdict = !!(v.ok && v.save);
      plan = A.decide(t, settings, ctx);
      if (plan.skip) {
        annotate(art, plan.skip, 'skip');
        return 'skip';
      }
    }

    let replyText = '';
    if (plan.reply) {
      await setStatus({ phase: 'thinking', activity: `Writing a reply to @${t.handle}…` });
      if (cursorOn()) cursor.say('thinking…', 'thinking');
      await author;
      guard();
      const r = await send({ type: 'generate', tweet: postContext(t, art) });
      guard();
      if (!r.ok && r.pro) self.SyferPro?.sheet(r.pro);
      if (!r.ok && r.fatal) throw new Fatal(r.error);
      if (r.ok && r.text) replyText = r.text;
      else {
        plan = A.decide(t, settings, { ...ctx, noReply: r.ok ? r.reason || 'nothing to say' : `AI: ${r.error}` });
        if (plan.skip) {
          annotate(art, plan.skip, 'skip');
          return 'skip';
        }
      }
    }

    const steps = [
      ['like', () => doLike(t.id), `Liking @${t.handle}’s post`, 'liking'],
      ['bookmark', () => doBookmark(t.id), `Bookmarking @${t.handle}’s post`, 'saving'],
      ['reply', () => doReply(t.id, replyText), `Replying to @${t.handle}: “${replyText}”`, 'replying'],
      ['retweet', () => doRetweet(t.id), `Reposting @${t.handle}`, 'reposting'],
      ['follow', () => doFollow(t.id), `Following @${t.handle}`, 'following'],
    ];
    const done = [];
    for (const [kind, run, label, verb] of steps) {
      if (!plan[kind]) continue;
      guard();
      const quota = self.SyferPro ? await SyferPro.take('action') : { ok: true };
      if (!quota.ok) {
        SyferPro.sheet('action');
        throw new Fatal(`Free plan: ${quota.limit} autopilot actions a day. Aurora Pro has no limit.`);
      }
      await setStatus({ phase: 'acting', activity: label });
      if (cursorOn()) cursor.say(verb, 'working');
      let ok = false;
      try {
        ok = await run();
      } catch (e) {
        console.warn('[Aurora]', kind, e);
      }
      const warning = xWarning();
      if (warning) throw new Fatal(`X is showing a warning (“${warning}”). Aurora paused to protect your account.`);
      if (ok) {
        done.push(kind);
        seen.add(t.id);
        const res = await send({ type: 'track', action: kind, tweetId: t.id, handle: t.handle });
        if (res?.stats) stats = res.stats;
        renderWidget();
        celebrate(kind);
      }
      await pace(700, 1800);
    }
    annotate(findArticle(t.id) || art, done.length ? `done: ${done.map((k) => LABEL[k]).join(' + ')}` : 'action failed', done.length ? 'act' : 'skip');
    return done.length ? 'acted' : 'failed';
  }

  async function runSession() {
    let empty = 0;
    while (status.sessionDone < status.sessionTarget) {
      guard();
      stats = A.freshStats(stats);
      const g = settings.general;
      if (g.dailyCap > 0 && stats.replies >= g.dailyCap && !settings.like.enabled && !settings.retweet.enabled) {
        throw new Fatal(`Daily limit reached: ${g.dailyCap} replies. See you tomorrow!`);
      }
      if (!(await ensureFeed())) continue;
      const art = nextCandidate();
      if (!art) {
        if (g.clickNewPosts && (await clickNewPosts())) {
          empty = 0;
          continue;
        }
        await scrollFeed();
        if (++empty >= Math.max(1, g.emptyScrolls)) {
          await refreshFeed('Nothing interesting here, refreshing the feed');
          empty = 0;
        }
        continue;
      }
      const res = await handleTweet(art);
      if (res === 'acted') {
        empty = 0;
        await setStatus({ sessionDone: status.sessionDone + 1 });
        if (status.sessionDone < status.sessionTarget) await pace(3500, 8000);
      } else if (res === 'failed') {
        empty = 0;
        await pace(1500, 3000);
      } else await wait(rand(80, 250));
    }
  }

  async function finish(msg) {
    cursor.hide();
    await setStatus({ phase: 'done', activity: msg, nextAt: 0, refresh: false });
    await send({ type: 'agent:stop' });
    toast(msg);
  }
  async function fail(msg) {
    cursor.hide();
    await setStatus({ phase: 'error', activity: msg, error: msg, nextAt: 0, refresh: false });
    await send({ type: 'agent:stop' });
    toast(msg, 'error');
  }

  async function runAgent() {
    const { agent, memory, stats: st } = await store.get(['agent', 'memory', 'stats']);
    stats = A.freshStats(st);
    seen = new Set(memory?.seen || []);
    const resumed = agent && agent.runId === loopRunId;
    if (resumed) status = { ...A.AGENT_IDLE, ...agent };
    else status = { ...A.AGENT_IDLE };
    openPanel(true);
    try {
      await setStatus({ phase: 'scanning', activity: resumed ? 'Back on the feed. Loading posts…' : 'Waking up…', hidden: document.hidden });
      if (cursorOn()) {
        cursor.show();
        cursor.say(resumed ? 'back!' : 'hi!', 'happy');
      }
      await waitFor(() => $('article[data-testid="tweet"]'), 15000);
      await pace(800, 1500);
      for (;;) {
        guard();
        const g = settings.general;
        if (status.nextAt && Date.now() < status.nextAt) {
          await setStatus({ phase: 'waiting', activity: `Break before session ${status.session + 1}` });
          if (cursorOn()) cursor.rest('on a break');
          while (Date.now() < status.nextAt) {
            guard();
            await wait(Math.min(2000, status.nextAt - Date.now()));
          }
          await setStatus({ nextAt: 0 });
        }
        if (status.refresh) {
          if (g.refreshAfterSession) return await reloadPage();
          await setStatus({ refresh: false });
        }
        if (!status.sessionTarget || status.sessionDone >= status.sessionTarget) {
          if (status.session >= g.maxSessions) return await finish(`Mission complete: ${g.maxSessions} session${g.maxSessions > 1 ? 's' : ''} done.`);
          const lo = Math.max(1, Math.min(g.sessionMin, g.sessionMax));
          const hi = Math.max(lo, g.sessionMax);
          await setStatus({ session: status.session + 1, sessionTarget: Math.round(rand(lo, hi)), sessionDone: 0, phase: 'scanning', activity: 'Scrolling the feed…' });
        }
        await runSession();
        if (status.session >= g.maxSessions) return await finish(`Mission complete: ${g.maxSessions} session${g.maxSessions > 1 ? 's' : ''} done.`);
        const lo = Math.max(0, Math.min(g.delayMin, g.delayMax));
        const mins = rand(lo, Math.max(lo, g.delayMax));
        await setStatus({ nextAt: Date.now() + mins * 60000, refresh: true, phase: 'waiting', activity: `Session ${status.session} done. ${Math.max(1, Math.round(mins))} min break.` });
      }
    } catch (e) {
      cursor.hide();
      if (e instanceof Stopped) {
        if (!['done', 'error'].includes(status.phase)) await setStatus({ phase: 'idle', activity: 'Paused', nextAt: 0, refresh: false });
      } else if (e instanceof Fatal) await fail(e.message);
      else {
        console.error('[Aurora]', e);
        await fail(`Oops, unexpected error: ${e.message}`);
      }
    }
  }

  function skipBreak() {
    if (!loop || status.phase !== 'waiting') return;
    status = { ...status, nextAt: Date.now() };
    wakeAll();
  }

  // ---------------------------------------------------------------- manual mode
  function replyContext(tb) {
    const dialog = tb.closest('[role="dialog"]');
    let scope = dialog;
    if (!scope) {
      const m = location.pathname.match(/\/status\/(\d+)/);
      scope = m && findArticle(m[1]);
    }
    if (!scope) return null;
    const art = scope.matches('article') ? scope : scope.querySelector('article') || scope;
    const textEl = art.querySelector('[data-testid="tweetText"]');
    if (!textEl) return null;
    const t = art.matches('article') ? extractTweet(art) : null;
    if (t) return { t, art };
    const link = art.querySelector('[data-testid="User-Name"] a[href^="/"]')?.getAttribute('href') || '';
    const handle = link.slice(1).split('/')[0] || 'unknown';
    return { t: { handle, name: handle, text: textEl.innerText.trim(), lang: textEl.getAttribute('lang') || '' }, art };
  }

  async function manualReply(tb, btn) {
    if (btn.classList.contains('busy')) return;
    const ctx = replyContext(tb);
    if (!ctx) return toast('Can’t find the post to reply to.', 'error');
    let box = tb;
    let editor = null;
    while (box && box !== document.body && !(editor = box.querySelector('[data-testid="tweetTextarea_0"]'))) box = box.parentElement;
    if (!editor) return toast('Reply box not found.', 'error');
    btn.classList.add('busy');
    await loadAuthor(ctx.t, 2500);
    const r = await send({ type: 'generate', tweet: postContext(ctx.t, ctx.art) });
    btn.classList.remove('busy');
    if (!r.ok && r.pro) self.SyferPro?.sheet(r.pro);
    if (!r.ok) return toast(r.error, 'error');
    if (!r.text) return toast(`No reply: ${r.reason || 'nothing to say about this post'}.`);
    if (!(await typeText(editor, r.text, { perChar: 14 }))) toast(`Couldn’t type in the box. My reply: ${r.text}`, 'error');
  }

  function scanComposers() {
    if (dead) return;
    for (const tb of $$('[data-testid="toolBar"]')) {
      if (tb.querySelector('.aurora-gen') || !replyContext(tb)) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'aurora-gen';
      b.title = 'Aurora writes the reply for you';
      b.innerHTML = `${A.mascot('idle')}<span>Aurora</span>`;
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        manualReply(tb, b);
      });
      (tb.firstElementChild || tb).appendChild(b);
    }
  }
  let scanTimer = 0;
  const observer = new MutationObserver(() => {
    if (!scanTimer) scanTimer = setTimeout(() => { scanTimer = 0; scanComposers(); }, 400);
  });

  // ---------------------------------------------------------------- live panel
  // Closed, Aurora is a round button that copies the look of X's own floating buttons (Grok, Messages)
  // and sits right above them. Open, it's a small dark panel that can be dragged anywhere.
  let W = null;
  const ACTS = [
    // [settings key, stats key, icon, label, color]
    ['like', 'likes', 'heart', 'Likes', '#FF5FA2'],
    ['reply', 'replies', 'message', 'Replies', '#5EC8FF'],
    ['follow', 'follows', 'userPlus', 'Follows', '#7FFBD9'],
    ['retweet', 'retweets', 'repeat', 'Reposts', '#3DDC97'],
    ['bookmark', 'bookmarks', 'bookmark', 'Saves', '#8FB4FF'],
  ];
  const WIDGET_CSS = `
:host{all:initial}
*{box-sizing:border-box;margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
.w{position:relative;color:#EDEDEF}
.orb{position:relative;display:grid;place-items:center;width:var(--orb,52px);height:var(--orb,52px);border-radius:var(--orb-radius,16px);background:var(--orb-bg,#fff);border:var(--orb-border,none);box-shadow:var(--orb-shadow,none);-webkit-backdrop-filter:blur(18px) saturate(1.8);backdrop-filter:blur(18px) saturate(1.8);transition:transform .15s;touch-action:none}
.w.dragging .orb{cursor:grabbing;transform:scale(1.06)}
.orb::before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--orb-hover,rgba(15,20,25,.08));opacity:0;transition:opacity .2s}
.orb:hover::before{opacity:1}
.orb:active{transform:scale(.95)}
.orb .aurora-mascot{position:relative;width:70%;height:70%;display:block}
.pr{position:absolute;inset:-5px;width:calc(100% + 10px);height:calc(100% + 10px);pointer-events:none;opacity:0;transition:opacity .3s;overflow:visible}
.pr rect{fill:none;stroke-width:3;stroke-linecap:round;stroke:#3DDC97;transition:stroke-dashoffset .6s ease,stroke .3s}
.w[data-state="run"] .pr,.w[data-state="wait"] .pr{opacity:1}
.w[data-state="wait"] .pr rect{stroke:#F5A524}
.ring{position:absolute;right:-3px;bottom:-3px;width:13px;height:13px;border-radius:50%;background:#A1A1AA;box-shadow:0 0 0 2.5px var(--orb-ring,#fff);pointer-events:none;display:none}
.ring::after{content:"";position:absolute;inset:0;border-radius:50%;background:inherit}
.w[data-state="run"] .ring{display:block;background:#3DDC97}
.w[data-state="run"] .ring::after{animation:ping 1.8s ease-out infinite}
.w[data-state="wait"] .ring{display:block;background:#F5A524}
.w[data-state="err"] .ring{display:block;background:#F87171}
@keyframes ping{from{transform:scale(1);opacity:.7}to{transform:scale(2.6);opacity:0}}
.fx{position:absolute;left:50%;top:28%;width:0;height:0;pointer-events:none;z-index:2}
.pop{position:absolute;left:-9px;top:-9px;width:18px;height:18px;opacity:0;animation:fly 1.15s cubic-bezier(.2,.7,.3,1) forwards}
.pop svg{width:18px;height:18px;display:block;filter:drop-shadow(0 2px 6px rgba(0,0,0,.35))}
@keyframes fly{0%{transform:translate(0,6px) scale(.4);opacity:0}25%{transform:translate(var(--dx),-16px) scale(1.2);opacity:1}100%{transform:translate(calc(var(--dx) * 1.7),-50px) scale(.9);opacity:0}}
.panel{display:none;width:300px;padding:14px;border-radius:16px;background:#0B0B0C;border:1px solid #232327;box-shadow:0 18px 50px rgba(0,0,0,.45),0 2px 8px rgba(0,0,0,.25)}
.w[data-open="1"] .panel{display:block;animation:open .2s cubic-bezier(.2,.8,.3,1)}
.w[data-open="1"] .orb{display:none}
@keyframes open{from{opacity:0;transform:translateY(8px) scale(.98)}}
header{display:flex;align-items:center;gap:11px;cursor:grab;user-select:none}
header:active{cursor:grabbing}
.m{position:relative;width:44px;height:44px;flex:none}
.m .aurora-mascot{width:44px;height:44px;display:block}
.id{flex:1;min-width:0}
.id b{display:block;font-size:14.5px;font-weight:600;letter-spacing:-.1px}
.st{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:12px;font-weight:500;color:#A1A1AA;white-space:nowrap}
.stt{overflow:hidden;text-overflow:ellipsis}
.dot{width:6px;height:6px;border-radius:50%;background:#71717A;flex:none}
.w[data-state="run"] .st{color:#3DDC97}.w[data-state="run"] .dot{background:#3DDC97;box-shadow:0 0 0 3px rgba(61,220,151,.16)}
.w[data-state="wait"] .st{color:#F5A524}.w[data-state="wait"] .dot{background:#F5A524}
.w[data-state="done"] .dot{background:#EDEDEF}
.w[data-state="err"] .st{color:#F87171}.w[data-state="err"] .dot{background:#F87171}
.x{color:#71717A;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;flex:none}
.x:hover{background:#1A1A1D;color:#EDEDEF}
.now{margin-top:12px;padding:10px 12px;border-radius:12px;background:#141416;border:1px solid #232327}
.act{font-size:12.5px;line-height:1.45;color:#D4D4D8;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}
.w[data-state="err"] .act{color:#FCA5A5}
.prog{display:none;align-items:center;gap:10px;margin-top:9px}
.w[data-state="run"] .prog,.w[data-state="wait"] .prog{display:flex}
.bar{flex:1;height:4px;border-radius:4px;background:#232327;overflow:hidden}
.bar i{display:block;height:100%;width:0;border-radius:inherit;background:#EDEDEF;transition:width .5s}
.w[data-state="wait"] .bar i{background:#F5A524}
.cnt{font-size:11px;color:#71717A;font-variant-numeric:tabular-nums;white-space:nowrap}
.acts{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:10px}
.tile{position:relative;display:flex;flex-direction:column;align-items:center;gap:3px;padding:9px 0 7px;border-radius:11px;background:#141416;border:1px solid #232327;transition:border-color .15s,background .15s}
.tile:hover{border-color:#3F3F46}
.tile .ti{display:grid;color:var(--c)}
.tile b{font-size:15px;font-weight:600;line-height:1.15;font-variant-numeric:tabular-nums;color:#EDEDEF}
.tile small{font-size:10.5px;font-weight:500;color:#71717A}
.tile .tg{position:absolute;top:6px;right:6px;width:5px;height:5px;border-radius:50%;background:var(--c)}
.tile[data-on="0"]{background:transparent;border-style:dashed;border-color:#2E2E33}
.tile[data-on="0"] .ti,.tile[data-on="0"] b{color:#52525B}
.tile[data-on="0"] .tg{background:#3F3F46}
.tile.bump b{animation:bump .55s ease}
@keyframes bump{40%{transform:scale(1.35);color:var(--c)}}
.hint{margin-top:8px;font-size:11px;color:#52525B;text-align:center}
.w[data-running="1"] .hint{display:none}
.row{display:flex;gap:6px;margin-top:12px}
.go{flex:1;height:38px;border-radius:10px;font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center;gap:7px;color:#0B0B0C;background:#FAFAFA;transition:background .15s}
.go:hover{background:#E4E4E7}
.w[data-running="1"] .go{background:#1A1A1D;color:#EDEDEF;box-shadow:inset 0 0 0 1px #2E2E33}
.w[data-running="1"] .go:hover{box-shadow:inset 0 0 0 1px rgba(248,113,113,.5);color:#FCA5A5}
.skip{display:none;height:38px;padding:0 12px;border-radius:10px;background:#1A1A1D;box-shadow:inset 0 0 0 1px #2E2E33;color:#F5A524;font-size:12.5px;font-weight:600;align-items:center;gap:6px;white-space:nowrap}
.skip:hover{box-shadow:inset 0 0 0 1px rgba(245,165,36,.5)}
.w[data-state="wait"][data-mine="1"] .skip{display:flex}
.cfg{width:38px;height:38px;flex:none;border-radius:10px;background:#1A1A1D;box-shadow:inset 0 0 0 1px #2E2E33;color:#A1A1AA;display:grid;place-items:center}
.cfg:hover{color:#EDEDEF}
.toast{position:absolute;right:0;bottom:calc(100% + 10px);width:max-content;max-width:300px;padding:10px 12px;border-radius:10px;background:#0B0B0C;border:1px solid #2E2E33;color:#EDEDEF;font-size:12.5px;line-height:1.45;box-shadow:0 12px 32px rgba(0,0,0,.45);opacity:0;transform:translateY(4px);pointer-events:none;transition:opacity .2s,transform .2s}
.toast.show{opacity:1;transform:none}
.toast.error{border-color:rgba(248,113,113,.45)}
@media (prefers-reduced-motion:reduce){.pop,.ring::after,.tile.bump b{animation:none!important}}`;

  function mountWidget() {
    if (W || !document.body) return;
    const host = document.createElement('aurora-widget');
    host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:80px;z-index:2147483000;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${A.MASCOT_CSS}${WIDGET_CSS}</style>
<div class="w" data-open="0" data-state="idle">
  <button class="orb" title="Open Aurora (drag to move it)">
    <svg class="pr" viewBox="0 0 100 100" aria-hidden="true"><rect x="1.5" y="1.5" width="97" height="97" rx="30" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>
    ${A.mascot('idle')}<i class="ring"></i><span class="fx"></span>
  </button>
  <section class="panel">
    <header title="Drag to move">
      <div class="m">${A.mascot('idle')}<span class="fx"></span></div>
      <div class="id"><b>Aurora</b><span class="st"><i class="dot"></i><span class="stt"></span></span></div>
      <button class="x" title="Minimize">${A.icon('minus', 16)}</button>
    </header>
    <div class="now">
      <p class="act"></p>
      <div class="prog"><div class="bar"><i></i></div><span class="cnt"></span></div>
    </div>
    <div class="acts">${ACTS.map(([key, , ic, label, c]) => `
      <button class="tile" data-act="${key}" style="--c:${c}"><i class="tg"></i><span class="ti">${A.icon(ic, 15)}</span><b data-k="${key}">0</b><small>${label}</small></button>`).join('')}
    </div>
    <p class="hint">Tap an action to turn it on or off</p>
    <div class="row">
      <button class="go"></button>
      <button class="skip" title="Skip the break and reload now">${A.icon('skip', 13)}<span>Skip break</span></button>
      <button class="cfg" title="Settings">${A.icon('sliders', 16)}</button>
    </div>
  </section>
  <div class="toast" role="status"></div>
</div>`;
    document.body.appendChild(host);
    const q = (s) => root.querySelector(s);
    W = {
      host, root, wrap: q('.w'), act: q('.act'), stt: q('.stt'), bar: q('.bar i'), cnt: q('.cnt'), go: q('.go'),
      toast: q('.toast'), pr: q('.pr rect'), panel: q('.panel'), orbSvg: q('.orb .aurora-mascot'),
      moods: [...root.querySelectorAll('.aurora-mascot')], fx: [...root.querySelectorAll('.fx')],
      tiles: [...root.querySelectorAll('.tile')], snap: { right: 20, bottom: 24 }, size: 52,
    };
    let lastHop = 0;
    q('.orb').addEventListener('mouseenter', () => {
      if (Date.now() - lastHop > 1500) A.react(W.orbSvg);
      lastHop = Date.now();
    });
    q('.x').addEventListener('click', () => openPanel(false));
    q('.cfg').addEventListener('click', () => send({ type: 'open-options' }));
    q('.skip').addEventListener('click', skipBreak);
    q('.acts').addEventListener('click', (e) => {
      const t = e.target.closest('[data-act]');
      if (t) toggleAction(t.dataset.act);
    });
    W.go.addEventListener('click', onGo);
    makeDraggable(q('header'), 'pos');
    makeDraggable(q('.orb'), 'orbPos', { onTap: () => openPanel(true) });
    snapOrb();
    applyUi();
    renderWidget();
  }

  // ---- X's floating buttons (Grok, Messages): rounded squares stacked at the bottom right.
  // Aurora finds them, copies their size, corners, colors and shadow, and sits right above them.
  function fabBox(el) {
    let best = null;
    for (let n = el, i = 0; n && n !== document.body && i < 7; n = n.parentElement, i++) {
      const r = n.getBoundingClientRect();
      if (r.width >= 36 && r.width <= 88 && Math.abs(r.width - r.height) <= 4) {
        if (parseFloat(getComputedStyle(n).borderTopLeftRadius) >= 6) best = n;
      } else if (best) break;
    }
    return best;
  }
  function isFixed(el) {
    for (let n = el, i = 0; n && n !== document.body && i < 18; n = n.parentElement, i++) if (getComputedStyle(n).position === 'fixed') return true;
    return false;
  }
  let fabCache = [];
  function xFabs() {
    // Same buttons at the same place as last time: no need to scan again.
    if (fabCache.length && fabCache.every((f) => {
      if (!f.el.isConnected) return false;
      const r = f.el.getBoundingClientRect();
      return Math.abs(r.top - f.r.top) < 1 && Math.abs(r.left - f.r.left) < 1 && Math.abs(r.width - f.r.width) < 1;
    })) return fabCache;
    const found = new Set();
    for (const dx of [16, 28, 44, 60, 76]) {
      for (let y = innerHeight - 16; y > innerHeight - 460; y -= 12) {
        const el = document.elementFromPoint(innerWidth - dx, y);
        if (!el || el === document.body || el === document.documentElement) continue;
        const b = fabBox(el);
        if (b) found.add(b);
      }
    }
    fabCache = [...found].filter(isFixed).map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
    return fabCache;
  }
  // Would the button at this spot cover something clickable of X's (a fixed button or link)?
  function blocked(right, bottom, size) {
    const m = 10; // keep a little gap around the button too
    const x0 = innerWidth - right - size - m;
    const y0 = innerHeight - bottom - size - m;
    const s = size + 2 * m;
    for (const fx of [0.5, 0.04, 0.96]) {
      for (const fy of [0.5, 0.04, 0.96]) {
        const el = document.elementFromPoint(x0 + s * fx, y0 + s * fy);
        if (el && el !== document.body && el !== document.documentElement && el.closest('a, button, [role="button"], [role="link"]') && isFixed(el)) return true;
      }
    }
    return false;
  }
  const clear = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  function themeLook() {
    const bg = getComputedStyle(document.body).backgroundColor;
    const m = (bg.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
    const lum = (0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]) / 255;
    if (clear(bg) || lum > 0.5) {
      return { radius: 16, bg: 'rgb(255, 255, 255)', border: '1px solid rgb(207, 217, 222)', shadow: 'rgba(101, 119, 134, 0.2) 0px 0px 15px, rgba(101, 119, 134, 0.15) 0px 0px 3px 1px', hover: 'rgba(15, 20, 25, 0.06)' };
    }
    const dim = m[2] > 30;
    return { radius: 16, bg: dim ? bg : 'rgb(0, 0, 0)', border: `1px solid ${dim ? 'rgb(56, 68, 77)' : 'rgb(47, 51, 54)'}`, shadow: 'rgba(255, 255, 255, 0.2) 0px 0px 15px, rgba(255, 255, 255, 0.15) 0px 0px 3px 1px', hover: 'rgba(231, 233, 234, 0.1)' };
  }
  // Corners, background, border and shadow of an X button (they can sit on a wrapper of the same size).
  function lookOf(el, look) {
    const r0 = el.getBoundingClientRect();
    const rad = getComputedStyle(el).borderTopLeftRadius;
    const radius = rad.endsWith('%') ? (r0.width * parseFloat(rad)) / 100 : parseFloat(rad);
    let bg = '', border = '', shadow = '';
    for (let n = el, i = 0; n && i < 3; n = n.parentElement, i++) {
      const r = n.getBoundingClientRect();
      if (Math.abs(r.width - r0.width) > 3 || Math.abs(r.height - r0.height) > 3) break;
      const cs = getComputedStyle(n);
      if (!bg && !clear(cs.backgroundColor)) bg = cs.backgroundColor;
      if (!border && parseFloat(cs.borderTopWidth) > 0) border = `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`;
      if (!shadow && cs.boxShadow && cs.boxShadow !== 'none') shadow = cs.boxShadow;
    }
    return { ...look, radius: Math.min(radius || look.radius, r0.width / 2), bg: bg || look.bg, border: border || 'none', shadow: shadow || look.shadow };
  }
  // The button's face, the same in every app of the family (Aurora, Flock): frosted glass with X's own
  // shadow all around it. Keep this function identical in both projects.
  function glassFace(dark, xShadow) {
    return dark
      ? { bg: 'linear-gradient(155deg, rgba(64,64,72,.62), rgba(22,22,26,.5))', border: '1px solid rgba(255,255,255,.16)', shadow: `${xShadow}, 0 6px 18px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.12)`, hover: 'rgba(255,255,255,.08)', ring: '#000' }
      : { bg: 'linear-gradient(155deg, rgba(255,255,255,.86), rgba(255,255,255,.52))', border: '1px solid rgba(255,255,255,.8)', shadow: `${xShadow}, 0 6px 18px rgba(15,20,25,.08), inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 .5px rgba(15,20,25,.08)`, hover: 'rgba(255,255,255,.35)', ring: '#fff' };
  }
  function snapOrb() {
    if (!W) return;
    W.host.style.pointerEvents = 'none'; // our own button must not hide X's from the hit test
    let look = themeLook();
    let size = 52;
    let snap = { right: 20, bottom: 24 };
    try {
      const fabs = xFabs();
      if (fabs.length) {
        const top = fabs[0];
        const gap = fabs[1] ? Math.max(6, Math.round(fabs[1].r.top - top.r.bottom)) : 12;
        size = Math.round(top.r.width);
        snap = { right: Math.max(0, Math.round(innerWidth - top.r.right)), bottom: Math.round(innerHeight - top.r.top + gap) };
        look = lookOf(top.el, look);
      }
      // Never sit on top of one of X's buttons: climb until the spot is free.
      for (let i = 0; i < 60 && blocked(snap.right, snap.bottom, size); i++) snap.bottom += 8;
    } catch (_) { /* layout not ready */ }
    W.host.style.pointerEvents = '';
    const st = W.host.style;
    st.setProperty('--orb', `${size}px`);
    st.setProperty('--orb-radius', `${look.radius}px`);
    // glass, light or dark like X, with X's own shadow around it (X's buttons also give the size and corners)
    const face = glassFace(themeLook().bg !== 'rgb(255, 255, 255)', look.shadow);
    st.setProperty('--orb-bg', face.bg);
    st.setProperty('--orb-border', face.border);
    st.setProperty('--orb-shadow', face.shadow);
    st.setProperty('--orb-hover', face.hover);
    st.setProperty('--orb-ring', face.ring);
    W.pr.setAttribute('rx', (((look.radius + 5) / (size + 10)) * 100).toFixed(1));
    W.size = size;
    W.snap = snap;
    if (!ui.widgetOpen) applyUi();
  }

  function applyUi() {
    if (!W) return;
    W.wrap.dataset.open = ui.widgetOpen ? '1' : '0';
    W.host.dataset.fab = ui.widgetOpen ? 'open' : ui.orbPos ? 'free' : 'auto'; // moved or open: it never pushes the others
    const pos = (ui.widgetOpen && ui.pos) || ui.orbPos || W.snap;
    const size = W.size || 52;
    W.host.style.right = `${Math.round(Math.max(0, Math.min(innerWidth - size, pos.right)))}px`;
    W.host.style.bottom = `${Math.round(Math.max(0, Math.min(innerHeight - size, pos.bottom)))}px`;
    if (ui.widgetOpen) {
      requestAnimationFrame(() => { // keep the whole panel on screen
        const r = W.panel.getBoundingClientRect();
        if (!r.height) return;
        if (r.top < 8) W.host.style.bottom = `${Math.max(8, parseFloat(W.host.style.bottom) - (8 - r.top))}px`;
        if (r.left < 8) W.host.style.right = `${Math.max(8, parseFloat(W.host.style.right) - (8 - r.left))}px`;
      });
    }
  }

  function openPanel(open) {
    ui.widgetOpen = !!open;
    applyUi();
    store.set({ ui });
  }

  // Drag the panel by its header (key 'pos') or the closed button anywhere (key 'orbPos').
  // Both stay exactly where they are dropped: no snapping, so nothing pulls them toward another button.
  function makeDraggable(handle, key, { onTap } = {}) {
    let start = null;
    let moved = false;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (key === 'pos' && e.target.closest('button'))) return;
      const r = W.host.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, right: innerWidth - r.right, bottom: innerHeight - r.bottom };
      moved = false;
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener('pointermove', (e) => {
      if (!start) return;
      if (!moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return;
      moved = true;
      W.wrap.classList.add('dragging');
      ui[key] = { right: start.right - (e.clientX - start.x), bottom: start.bottom - (e.clientY - start.y) };
      applyUi();
    });
    const end = () => {
      if (!start) return;
      start = null;
      W.wrap.classList.remove('dragging');
      if (!moved) return;
      applyUi();
      store.set({ ui });
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    if (onTap) {
      handle.addEventListener('click', () => {
        if (moved) moved = false; // that was a drag, not a click
        else onTap();
      });
    }
  }

  async function toggleAction(key) {
    const { settings: raw } = await store.get('settings');
    const next = A.merge(raw || {}, { [key]: { enabled: !settings[key].enabled } });
    settings = A.merge(A.DEFAULTS, next);
    renderWidget();
    await store.set({ settings: next });
  }

  // Mascot hops and the action's icon floats up from it; the tile's number bumps.
  function celebrate(kind) {
    if (!W) return;
    const a = ACTS.find((x) => x[0] === kind);
    for (const svg of W.moods) A.react(svg);
    if (a) {
      for (const fx of W.fx) {
        const el = document.createElement('i');
        el.className = 'pop';
        el.style.color = a[4];
        el.style.setProperty('--dx', `${Math.round(rand(-14, 14))}px`);
        el.innerHTML = A.icon(a[2], 18, kind === 'like' || kind === 'bookmark');
        fx.appendChild(el);
        setTimeout(() => el.remove(), 1300);
      }
    }
    const tile = W.root.querySelector(`.tile[data-act="${kind}"]`);
    if (tile) {
      tile.classList.remove('bump');
      void tile.offsetWidth;
      tile.classList.add('bump');
    }
  }

  // Eyes follow Aurora's cursor while she works, otherwise your mouse.
  let mouse = null;
  let mouseAt = 0;
  addEventListener('pointermove', (e) => {
    mouse = { x: e.clientX, y: e.clientY };
    mouseAt = Date.now();
  }, { passive: true, capture: true });
  function lookAround() {
    if (!W || document.hidden) return;
    const p = cursor.where() || (Date.now() - mouseAt < 4000 ? mouse : null);
    for (const svg of W.moods) A.gaze(svg, p);
  }

  async function onGo() {
    if (dead) return toast(RELOAD_MSG, 'error');
    if (ctl.running) {
      await send({ type: 'agent:stop' });
      return;
    }
    if (settings.reply.enabled && !settings.ai.apiKey) {
      toast('Add your Claude API key in settings first.', 'error');
      send({ type: 'open-options' });
      return;
    }
    const r = await send({ type: 'agent:start' });
    if (!r.ok) toast(r.error, 'error');
  }

  function widgetState() {
    if (dead) return 'err';
    if (ctl.running) {
      if (ctl.tabId !== tabId) return 'away';
      return status.phase === 'waiting' ? 'wait' : 'run';
    }
    if (status.phase === 'error') return 'err';
    if (status.phase === 'done') return 'done';
    return 'idle';
  }

  function renderWidget() {
    if (!W) return;
    const state = widgetState();
    const g = settings.general;
    const s = A.freshStats(stats);
    W.wrap.dataset.state = state;
    W.wrap.dataset.running = ctl.running ? '1' : '0';
    W.wrap.dataset.mine = loop ? '1' : '0';
    const busy = { thinking: 'thinking', typing: 'talk' }[status.phase] || 'working';
    const mood = { run: busy, wait: 'sleep', idle: 'idle', away: 'idle', done: 'happy', err: 'error' }[state];
    for (const svg of W.moods) A.setMood(svg, mood);

    const left = Math.max(0, status.nextAt - Date.now());
    const sess = status.session ? ` · session ${status.session}/${g.maxSessions}` : '';
    W.stt.textContent = {
      run: `${{ thinking: 'Thinking', typing: 'Typing' }[status.phase] || 'Working'}${sess}`,
      wait: 'On a break',
      idle: status.activity === 'Paused' ? 'Paused' : 'Ready',
      away: 'Working in another tab',
      done: 'All done',
      err: 'Stopped',
    }[state];
    W.act.textContent = dead ? RELOAD_MSG
      : state === 'away' ? 'I’m working in another X tab.'
      : state === 'idle' ? 'Press Start and I’ll like, reply and follow on your feed.'
      : status.activity || '…';

    const total = Math.max(1, (g.delayMax || 1) * 60000);
    const pct = state === 'wait' ? Math.max(0, Math.min(1, 1 - left / total))
      : status.sessionTarget ? Math.min(1, status.sessionDone / status.sessionTarget) : 0;
    W.bar.style.width = `${pct * 100}%`;
    W.pr.style.strokeDashoffset = `${(100 * (1 - Math.max(0.02, pct))).toFixed(1)}`;
    W.cnt.textContent = state === 'wait' ? `back in ${A.fmtClock(left)}` : status.sessionTarget ? `${status.sessionDone}/${status.sessionTarget}` : '';

    for (const tile of W.tiles) {
      const key = tile.dataset.act;
      const a = ACTS.find((x) => x[0] === key);
      const on = !!settings[key]?.enabled;
      tile.dataset.on = on ? '1' : '0';
      tile.querySelector('b').textContent = A.fmtNum(s[a[1]] || 0);
      const rule = A.rulesSummary(settings).find((r) => r.key === key);
      tile.title = `${a[3] === 'Saves' ? 'Bookmarks' : a[3]} ${on ? 'on' : 'off'}${on && rule?.detail ? `: ${rule.detail}` : ''}\nClick to turn ${on ? 'off' : 'on'}`;
    }
    W.go.innerHTML = ctl.running ? `${A.icon('stop', 12, true)}<span>Stop</span>` : `${A.icon('play', 12, true)}<span>Start Aurora</span>`;
  }

  let toastTimer = 0;
  function toast(msg, kind = '') {
    if (!W) return;
    W.toast.textContent = msg;
    W.toast.className = `toast show ${kind}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { W.toast.className = `toast ${kind}`; }, kind === 'error' ? 7000 : 4500);
  }

  // ---------------------------------------------------------------- wiring
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type === 'ping') reply({ ok: true, tabId });
    return false;
  });

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local' || dead) return;
    if (ch.settings) {
      settings = A.merge(A.DEFAULTS, ch.settings.newValue || {});
      if (!settings.general.debug) clearNotes();
      cursor.setEnabled(cursorOn());
    }
    if (ch.stats) stats = A.freshStats(ch.stats.newValue);
    if (ch.agent && !loop) status = { ...A.AGENT_IDLE, ...ch.agent.newValue };
    if (ch.ctl) {
      ctl = { ...ctl, ...ch.ctl.newValue };
      syncLoop();
    }
    renderWidget();
  });

  document.addEventListener('visibilitychange', () => {
    if (loop) setStatus({ hidden: document.hidden });
  });

  async function init() {
    const who = await send({ type: 'whoami' });
    tabId = who?.tabId ?? null;
    const got = await store.get(['settings', 'ctl', 'agent', 'stats', 'ui']);
    settings = A.merge(A.DEFAULTS, got.settings || {});
    ctl = { ...ctl, ...got.ctl };
    status = { ...A.AGENT_IDLE, ...got.agent };
    stats = A.freshStats(got.stats);
    ui = { ...ui, ...got.ui };
    me = myHandle();
    cursor.setEnabled(cursorOn());
    mountWidget();
    syncLoop();
    setInterval(() => {
      if (!alive() && !dead) {
        dead = true;
        stopFlag = true;
        cursor.hide();
        wakeAll();
      }
      if (widgetState() === 'wait' || dead) renderWidget();
    }, 1000);
    setInterval(lookAround, 120);
    setInterval(snapOrb, 4000); // X draws its buttons late and moves them when a drawer opens
    addEventListener('resize', () => snapOrb());
    scanComposers();
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) init();
  else document.addEventListener('DOMContentLoaded', init, { once: true });
})();
