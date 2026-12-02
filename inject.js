/* Aurora — runs in x.com's own JS world at document_start.
   Reads the GraphQL responses X already downloads (timeline, search, threads)
   to get follower counts, follow status, verified badge, exact counters, pictures,
   quoted and parent posts, bios and link previews, then hands them to the content script
   with window.postMessage. It can also ask X for an author's latest posts, the call
   X's own profile page makes, so Aurora knows who she is replying to. Never writes anything. */
(() => {
  if (window.__auroraHook) return;
  window.__auroraHook = true;

  const BUFFER = [];
  const PROMOTED = [];
  const send = (tweets, promoted) => window.postMessage({ __aurora: 'graphql', tweets, promoted }, location.origin);
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

  const MEDIA_KIND = { photo: 'photo', video: 'video', animated_gif: 'gif' };
  function mediaOf(L) {
    return (L.extended_entities?.media || L.entities?.media || [])
      .map((m) => ({ kind: MEDIA_KIND[m.type] || 'photo', url: m.media_url_https || '', alt: m.ext_alt_text || '' }))
      .filter((m) => m.url)
      .slice(0, 4);
  }
  // Link preview: title, description and site of a shared link.
  function cardOf(n) {
    const vals = n.card?.legacy?.binding_values;
    if (!Array.isArray(vals)) return null;
    const get = (k) => vals.find((v) => v.key === k)?.value?.string_value || '';
    const title = get('title');
    return title ? { title, description: get('description').slice(0, 300), domain: get('vanity_url') || get('domain') } : null;
  }

  function pick(n) {
    const L = n.legacy;
    const u = n.core?.user_results?.result || {};
    const ul = u.legacy || {};
    const rp = u.relationship_perspectives || {};
    const note = n.note_tweet?.note_tweet_results?.result;
    let text = note?.text || '';
    if (!text) {
      text = L.full_text || '';
      // Start index skips the leading "@user @user" of replies (no HTML entities there, so it is safe).
      if (Array.isArray(L.display_text_range)) text = Array.from(text).slice(L.display_text_range[0]).join('');
    }
    // t.co links → where they go ("github.com/…"), so the reply knows what was shared
    for (const e of note?.entity_set?.urls || L.entities?.urls || []) {
      if (e.url && (e.display_url || e.expanded_url)) text = text.split(e.url).join(e.display_url || e.expanded_url);
    }
    text = decode(text).replace(/(\s*https:\/\/t\.co\/\w+)+\s*$/, '').trim();
    const known = !!u.rest_id;
    return {
      id: n.rest_id,
      text,
      lang: L.lang || '',
      createdAt: Date.parse(L.created_at) || 0,
      replies: L.reply_count ?? null,
      retweets: L.retweet_count ?? null,
      likes: L.favorite_count ?? null,
      bookmarks: L.bookmark_count ?? null,
      bookmarked: L.bookmarked ?? null,
      isRT: !!(L.retweeted_status_result || n.retweeted_status_result) || /^RT @\w+:/.test(L.full_text || ''),
      media: mediaOf(L),
      card: cardOf(n),
      quoteId: L.quoted_status_id_str || null,
      replyToId: L.in_reply_to_status_id_str || null,
      replyToHandle: L.in_reply_to_screen_name || null,
      user: {
        id: u.rest_id || null,
        handle: u.core?.screen_name || ul.screen_name || null,
        name: u.core?.name || ul.name || null,
        bio: ul.description ?? u.profile_bio?.description ?? '',
        followers: ul.followers_count ?? u.relationship_counts?.followers ?? null,
        verified: !!(u.is_blue_verified || ul.verified || u.verification?.verified),
        following: rp.following ?? ul.following ?? (known ? false : null),
        followedBy: rp.followed_by ?? ul.followed_by ?? (known ? false : null),
      },
    };
  }

  function walk(node, out, promo, depth) {
    if (!node || typeof node !== 'object' || depth > 60) return;
    if (Array.isArray(node)) {
      for (const v of node) walk(v, out, promo, depth + 1);
      return;
    }
    if (node.rest_id && node.legacy && typeof node.legacy.full_text === 'string') {
      try { out.push(pick(node)); } catch (_) { /* unexpected shape: ignore */ }
    }
    if (node.promotedMetadata && node.tweet_results) {
      const r = node.tweet_results.result;
      const id = r?.rest_id || r?.tweet?.rest_id;
      if (id) promo.push(id);
    }
    for (const k in node) {
      const v = node[k];
      if (v && typeof v === 'object') walk(v, out, promo, depth + 1);
    }
  }

  function handle(json) {
    const out = [];
    const promo = [];
    walk(json, out, promo, 0);
    if (!out.length && !promo.length) return;
    BUFFER.push(...out);
    if (BUFFER.length > 1500) BUFFER.splice(0, BUFFER.length - 1500);
    PROMOTED.push(...promo);
    if (PROMOTED.length > 300) PROMOTED.splice(0, PROMOTED.length - 300);
    send(out, promo);
  }

  // The content script loads later: it says hello and gets everything seen so far.
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__aurora === 'hello') send(BUFFER.slice(), PROMOTED.slice());
  });

  // ---- X's session headers, operation ids and feature flags, as seen in X's own calls
  const H = {};
  const KEEP = ['authorization', 'x-csrf-token', 'x-twitter-active-user', 'x-twitter-auth-type', 'x-twitter-client-language'];
  const take = (k, v) => {
    k = String(k).toLowerCase();
    if (v && KEEP.includes(k)) H[k] = String(v);
  };
  function readHeaders(hs) {
    if (!hs) return;
    if (typeof Headers !== 'undefined' && hs instanceof Headers) hs.forEach((v, k) => take(k, v));
    else if (Array.isArray(hs)) hs.forEach(([k, v]) => take(k, v));
    else for (const k of Object.keys(hs)) take(k, hs[k]);
  }
  const OPS = {}, OPFEAT = {}, FEAT = {};
  function noteGraphql(url) {
    const m = url.match(/\/graphql\/([\w-]+)\/(\w+)/);
    if (!m) return;
    OPS[m[2]] = m[1];
    try {
      const f = new URL(url, location.origin).searchParams.get('features');
      if (f) {
        const o = JSON.parse(f);
        OPFEAT[m[2]] = o;
        Object.assign(FEAT, o);
      }
    } catch (_) { /* ignore */ }
  }

  const isApi = (url) => typeof url === 'string' && url.includes('/i/api/');
  const isGraphQL = (url) => typeof url === 'string' && url.includes('/graphql/');

  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrHeader = XMLHttpRequest.prototype.setRequestHeader;
  const xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__auroraUrl = String(url);
    return xhrOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    try { if (isApi(this.__auroraUrl)) take(k, v); } catch (_) { /* ignore */ }
    return xhrHeader.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (isGraphQL(this.__auroraUrl)) {
      noteGraphql(this.__auroraUrl);
      this.addEventListener('load', () => {
        try {
          if (this.responseType === 'json') handle(this.response);
          else if (!this.responseType || this.responseType === 'text') handle(JSON.parse(this.responseText));
        } catch (_) { /* not JSON */ }
      });
    }
    return xhrSend.apply(this, arguments);
  };

  const nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    const p = nativeFetch.apply(this, arguments);
    try {
      const url = typeof input === 'string' ? input : input?.url;
      if (isApi(url)) {
        readHeaders(init?.headers);
        if (typeof Request !== 'undefined' && input instanceof Request) readHeaders(input.headers);
      }
      if (isGraphQL(url)) {
        noteGraphql(url);
        p.then((res) => res.clone().json().then(handle).catch(() => {})).catch(() => {});
      }
    } catch (_) { /* never break X */ }
    return p;
  };

  // ---- an author's latest posts, for the content script (read-only, one operation allowed)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function session() {
    for (let i = 0; i < 30 && !H.authorization; i++) await sleep(100);
    if (!H.authorization) return null;
    const ct0 = (document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/) || [])[1] || H['x-csrf-token'] || '';
    return {
      authorization: H.authorization,
      'x-csrf-token': ct0,
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': H['x-twitter-auth-type'] || 'OAuth2Session',
      'x-twitter-client-language': H['x-twitter-client-language'] || 'en',
      'content-type': 'application/json',
    };
  }
  // The operation id changes with X's releases: take it from X's own calls, else from X's script bundle.
  const bundles = new Map();
  async function operation(name) {
    if (OPS[name]) return { qid: OPS[name], switches: null };
    const urls = new Set();
    for (const s of document.scripts) if (/client-web/.test(s.src || '')) urls.add(s.src);
    for (const e of performance.getEntriesByType('resource')) if (/abs\.twimg\.com\/responsive-web\/client-web.*\.js/.test(e.name)) urls.add(e.name);
    const re = new RegExp(`queryId:"([\\w-]+)",operationName:"${name}",operationType:"\\w+",metadata:\\{featureSwitches:\\[([^\\]]*)\\]`);
    for (const u of [...urls].sort((a, b) => /\/main\./.test(b) - /\/main\./.test(a))) {
      let text = bundles.get(u);
      if (text == null) {
        try { text = await (await nativeFetch.call(window, u)).text(); } catch (_) { text = ''; }
        bundles.set(u, text);
      }
      const m = text.match(re);
      if (m) {
        OPS[name] = m[1];
        return { qid: m[1], switches: m[2].split(',').map((s) => s.replace(/["\s]/g, '')).filter(Boolean) };
      }
    }
    return null;
  }
  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.__aurora !== 'posts-of') return;
    const d = e.data;
    const reply = (o) => window.postMessage({ __aurora: 'posts-res', id: d.id, ...o }, location.origin);
    const userId = String(d.userId || '');
    if (!/^\d{1,25}$/.test(userId)) return reply({ status: 0, error: 'bad user' });
    const headers = await session();
    if (!headers) return reply({ status: 0, error: 'no session' });
    const op = await operation('UserTweets');
    if (!op) return reply({ status: 0, error: 'unknown operation' });
    const features = op.switches ? Object.fromEntries(op.switches.map((k) => [k, FEAT[k] ?? false])) : OPFEAT.UserTweets || FEAT;
    const variables = { userId, count: 20, includePromotedContent: false, withQuickPromoteEligibilityTweetFields: false, withVoice: true };
    const url = `/i/api/graphql/${op.qid}/UserTweets?${new URLSearchParams({ variables: JSON.stringify(variables), features: JSON.stringify(features) })}`;
    try {
      const r = await nativeFetch.call(window, url, { headers, credentials: 'include' });
      const json = await r.json().catch(() => null);
      const ok = r.status === 200 && !!json?.data;
      if (ok) handle(json); // reaches the content script like any timeline
      reply({ status: ok ? 200 : r.status || 0, error: json?.errors?.[0]?.message || '' });
    } catch (err) {
      reply({ status: 0, error: String(err?.message || err) });
    }
  });
})();
