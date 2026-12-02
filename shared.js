/* Aurora — shared core: defaults, decision engine, prompts, mascot, icons.
   Loaded by the background worker (importScripts), the x.com content script,
   the popup and the options page. No side effects besides `self.Aurora`. */
(function (root) {
  'use strict';

  const VERSION = '1.5.0';
  const DAY = 864e5;

  // Prices in $ per million tokens (prompt ≤ 100K tokens). per1k = measured cost of 1,000 replies.
  const MODELS = [
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5', tag: 'Budget', blurb: 'Fast and dirt cheap. Thinks before each reply. Perfect for volume.', in: 0.1, out: 0.5, per1k: '≈ $0.40' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', tag: 'Balanced', blurb: 'Faster and a bit sharper, still cheap.', in: 2, out: 10, per1k: '≈ $2.40' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5', tag: 'Smartest', blurb: 'The smartest and the priciest. Catches the deepest references.', in: 4, out: 20, per1k: '≈ $5.30' },
  ];

  // Picking a preset also sets "Max words" to maxWords and adds neverSay to the user's "Never say" list.
  const STYLE_PRESETS = [
    { id: 'chill', label: 'Natural', blurb: 'Friendly, everyday replies', sample: 'wait what does it do 👀', maxWords: 15, text: 'Casual and friendly, like a real person typing fast on their phone. 3 to 15 words. Mostly lowercase, no period at the end, emojis rare. React to what the post is saying, like a friend would: a short take, a light joke, your own experience, or a genuine question. Never empty praise.' },
    { id: 'genz', label: 'Bold', blurb: 'Short, edgy, a bit provocative', sample: 'bottom is a myth 💀', maxWords: 8, text: [
      'Terminally online Gen Z guy replying from his phone. English only.',
      '1 to 8 words, most replies 3 to 6. Mostly lowercase, no period at the end.',
      'Be the funny friend in the replies who gets the reference: play along with the joke, answer as yourself, a spicy take that disagrees, a roast of the idea, or a question that pokes a hole.',
      'Current slang only when it fits (cooked, mid, aura, locked in, crashing out, glazing, ate, unc, delulu, yapping). Max one per reply, most replies use none.',
      'Emojis only sometimes, and only the ones people really use (😭 💀 🫡 🔥). No exclamation marks, no French words.',
      'Roast ideas, never people\'s looks, identity or groups. No politics.',
    ].join('\n'), neverSay: ['no cap', 'fr', 'ong', 'deadass', 'bussin', 'slay', 'it\'s giving', 'sheesh', 'rizz', 'skibidi', 'sus', 'lowkey', 'ngl', 'W', 'L'] },
    { id: 'hype', label: 'Supportive', blurb: 'Upbeat, cheers people on', sample: 'lets goo well deserved 🔥', maxWords: 15, text: 'High-energy and positive, like a hyped friend: celebrate what the post is about, in your own words. 4 to 14 words. Punchy, may put one word in caps for emphasis. At most one emoji, usually none.' },
    { id: 'expert', label: 'Insightful', blurb: 'Adds a real point or a tip', sample: 'caching cut our bill in half', maxWords: 30, text: 'Calm, credible and helpful. Add one concrete insight, number or tip that builds on the post. 10 to 30 words. Plain sentences, no slang, no emojis.' },
    { id: 'dry', label: 'Dry wit', blurb: 'Understated, deadpan humor', sample: 'i stopped checking in march', maxWords: 12, text: 'Dry and witty, a bit sarcastic but never mean or insulting. 3 to 12 words. Lowercase, deadpan, no emojis.' },
    { id: 'degen', label: 'Crypto native', blurb: 'Fluent in crypto Twitter', sample: 'bags heavy still holding 🫡', maxWords: 10, text: 'Crypto Twitter native. Casual slang (gm, ser, based, cooked, wagmi) used naturally, not in every reply. 2 to 10 words. Lowercase, no period, confident and playful.' },
    { id: 'short', label: 'Minimal', blurb: '1 to 5 words, nothing more', sample: 'never again', maxWords: 5, text: '1 to 5 words max. The mood changes from reply to reply: hyped, bored, sarcastic or unbothered. No period at the end, no emojis. Sometimes start with a lowercase letter, sometimes uppercase.' },
  ];
  const DEFAULT_STYLE = STYLE_PRESETS[0].text;
  // Preset texts from older versions: a saved style that still matches one is upgraded to the new text.
  const OLD_STYLES = {
    genz: [
      "Terminally online Gen Z guy replying from his phone. English only.\n1 to 8 words, most replies 3 to 6. Mostly lowercase, no period at the end.\nBe the funny friend in the replies who gets the reference: play along with the joke, answer as yourself, a spicy take that disagrees, a roast of the idea, or a question that pokes a hole.\nCurrent slang only when it fits (cooked, mid, aura, locked in, crashing out, glazing, ate, unc, delulu, yapping). Max one per reply, most replies use none.\nNo emojis, no exclamation marks, no French words.\nRoast ideas, never people's looks, identity or groups. No politics.",
      "Terminally online Gen Z guy replying from his phone. English only.\n1 to 8 words, most replies 2 to 5. Mostly lowercase, no period at the end.\nSwitch it up: a spicy take that disagrees, an absurd or deadpan joke, a question that pokes a hole, or a one or two word reaction.\nCurrent slang only when it fits (cooked, mid, aura, locked in, crashing out, glazing, ate, unc, delulu, yapping). Max one per reply, most replies use none.\nNo emojis, no exclamation marks, no French words.\nRoast ideas, never people's looks, identity or groups. No politics.",
      "Terminally online Gen Z guy replying from his phone. English only.\n1 to 8 words, most replies 3 to 6. Mostly lowercase, no period at the end.\nBe the funny friend who gets the reference: a deadpan joke about a detail, a spicy take that disagrees, a roast of the idea, a question that pokes a hole, or a short reaction that only makes sense under this post.\nCurrent slang only when it fits (cooked, mid, aura, locked in, crashing out, glazing, ate, unc, delulu, yapping). Max one per reply, most replies use none.\nNo emojis, no exclamation marks, no French words.\nRoast ideas, never people's looks, identity or groups. No politics.",
    ],
    chill: [
      "Casual and friendly, like a real person typing fast on their phone. 3 to 15 words. Mostly lowercase, no period at the end, emojis rare. React to one concrete detail of the post: a short take, a light joke, or a genuine question. Never empty praise.",
    ],
    hype: [
      "High-energy and positive, but specific: celebrate the exact thing the post shows. 4 to 14 words. Punchy, may put one word in caps for emphasis. At most one emoji, usually none.",
    ],
  };
  function upgradeStyle(settings) {
    for (const [id, texts] of Object.entries(OLD_STYLES)) {
      if (settings.ai && texts.includes(settings.ai.style)) settings.ai.style = STYLE_PRESETS.find((p) => p.id === id).text;
    }
    return settings;
  }

  const DEFAULTS = {
    ai: {
      apiKey: '',
      model: 'claude-haiku-5-5',
      style: '',
      maxWords: 0, // 0 = no limit; longer drafts are thrown away
      neverSay: [], // the user's own banned words/phrases, on top of the built-in AI tells
      cleanup: { noFinalPeriod: true, noHashtags: true, noEmojis: false, phone: true },
    },
    general: {
      speed: 3,
      sessionMin: 3,
      sessionMax: 6,
      maxSessions: 50,
      delayMin: 3,
      delayMax: 8,
      refreshAfterSession: true,
      clickNewPosts: true,
      emptyScrolls: 4,
      maxPerAccount24h: 1,
      dailyCap: 0,
      languages: [],
      blockKeywords: [],
      onlyKeywords: [],
      debug: true,
      cursor: true,
    },
    reply: { enabled: true, maxAgeMin: 120, maxPerUser24h: 1, followersMin: 0, followersMax: 0, followStatus: 'any', verifiedOnly: false, minReplies: 0, minWords: 4, bypassKeywords: [] },
    like: { enabled: true, maxAgeMin: 1440, followersMin: 0, followersMax: 0, followStatus: 'any', verifiedOnly: false, forceIfReply: true, forceIfRetweet: true },
    follow: { enabled: false, followersMin: 0, followersMax: 0, followStatus: 'any', verifiedOnly: false, onlyIfReply: true },
    retweet: { enabled: false, maxAgeMin: 1440, followersMin: 0, followersMax: 0, followStatus: 'any', verifiedOnly: false, minRetweets: 50, minBookmarks: 0 },
    // judge 'ai': a topic word saves the post right away, otherwise Haiku reads it and says yes or no.
    // judge 'keywords': only posts containing a topic word are saved (free).
    bookmark: { enabled: false, topics: [], judge: 'ai', maxAgeMin: 0, minLikes: 0, followersMin: 0, followersMax: 0, followStatus: 'any', verifiedOnly: false },
  };

  // Live status written by the agent tab (key `agent`). Start/stop lives in `ctl`.
  const AGENT_IDLE = { runId: 0, tabId: null, session: 0, sessionTarget: 0, sessionDone: 0, nextAt: 0, refresh: false, phase: 'idle', activity: '', error: '', hidden: false };

  // ---------- small utils
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  function merge(base, over) {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    if (!isObj(over)) return out;
    for (const k of Object.keys(over)) out[k] = isObj(base?.[k]) && isObj(over[k]) ? merge(base[k], over[k]) : over[k];
    return out;
  }
  function dayKey(d = new Date()) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function freshStats(prev) {
    const day = dayKey();
    if (prev && prev.day === day) return { bookmarks: 0, ...prev };
    return { day, likes: 0, replies: 0, follows: 0, retweets: 0, bookmarks: 0, inTok: 0, outTok: 0, cost: 0, total: prev?.total || { likes: 0, replies: 0, follows: 0, retweets: 0, bookmarks: 0, cost: 0 } };
  }
  function parseList(text) {
    return String(text || '').split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
  }
  function fmtNum(n) {
    if (n == null || Number.isNaN(n)) return '–';
    const a = Math.abs(n);
    if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.0', '')}M`;
    if (a >= 1e4) return `${Math.round(n / 1e3)}K`;
    if (a >= 1e3) return `${(n / 1e3).toFixed(1).replace('.0', '')}K`;
    return String(n);
  }
  function fmtUSD(n) {
    const v = Number(n) || 0;
    return v > 0 && v < 0.01 ? '< $0.01' : `$${v.toFixed(2)}`;
  }
  function fmtAge(min) {
    if (min < 60) return `${Math.round(min)}m`;
    if (min < 1440) return `${Math.round(min / 60)}h`;
    return `${Math.round(min / 1440)}d`;
  }
  function fmtClock(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
  }

  // ---------- decision engine
  const UNKNOWN_LANG = /^(und|zxx|art|q[a-z]{2})$/;
  const FOLLOW_LABEL = { notFollowingYou: 'doesn’t follow you', youFollow: 'you follow', followsYou: 'follows you', mutual: 'mutual' };

  function wordCount(text) {
    return String(text || '').replace(/https?:\/\/\S+/g, ' ').split(/\s+/)
      .filter((w) => /[\p{L}\p{N}]/u.test(w) && !/^@\w+$/.test(w)).length;
  }
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function findKeyword(text, list) {
    if (!list || !list.length) return null;
    const hay = String(text || '');
    for (const raw of list) {
      const k = String(raw).trim();
      if (!k) continue;
      if (new RegExp(`(^|[^\\p{L}\\p{N}_])${escapeRe(k)}(?=$|[^\\p{L}\\p{N}_])`, 'iu').test(hay)) return k;
    }
    return null;
  }
  function followOk(mode, t) {
    switch (mode) {
      case 'notFollowingYou': return t.followedBy === false;
      case 'youFollow': return t.following === true;
      case 'followsYou': return t.followedBy === true;
      case 'mutual': return t.following === true && t.followedBy === true;
      default: return true;
    }
  }
  // Checks shared by every action. Returns '' when OK, otherwise the reason.
  function audience(c, t, now) {
    if (c.maxAgeMin > 0) {
      if (!t.createdAt) return 'unknown date';
      const age = (now - t.createdAt) / 60000;
      if (age > c.maxAgeMin) return `too old (${fmtAge(age)})`;
    }
    if (c.followersMin > 0 || c.followersMax > 0) {
      if (t.followers == null) return 'followers unknown';
      if (c.followersMin > 0 && t.followers < c.followersMin) return `${fmtNum(t.followers)} followers < ${fmtNum(c.followersMin)}`;
      if (c.followersMax > 0 && t.followers > c.followersMax) return `${fmtNum(t.followers)} followers > ${fmtNum(c.followersMax)}`;
    }
    if (c.verifiedOnly && !t.verified) return 'not verified';
    if (c.followStatus && c.followStatus !== 'any' && !followOk(c.followStatus, t)) return `not “${FOLLOW_LABEL[c.followStatus]}”`;
    return '';
  }

  /** Decide what to do with one tweet.
   *  t   : normalized tweet (see content.js extractTweet)
   *  s   : settings
   *  ctx : { now, userTotal24h, userReplies24h, repliesToday, noReply, canAsk, bookmarkVerdict }
   *  plan.bookmark can be 'ask': the AI has to read the post first (content.js asks, then decides again
   *  with ctx.bookmarkVerdict = true/false). */
  function decide(t, s, ctx = {}) {
    const now = ctx.now || Date.now();
    const g = s.general;
    const plan = { reply: false, like: false, retweet: false, follow: false, bookmark: false, skip: '', notes: [] };
    const stop = (why) => { plan.skip = why; return plan; };

    if (t.promoted) return stop('ad');
    if (t.isMe) return stop('your own post');
    if (g.languages?.length && t.lang && !UNKNOWN_LANG.test(t.lang) && !g.languages.includes(t.lang)) return stop(`language “${t.lang}”`);
    const hay = `${t.text || ''} @${t.handle || ''} ${t.name || ''}`;
    const bad = findKeyword(hay, g.blockKeywords);
    if (bad) return stop(`blocked word “${bad}”`);
    if (g.onlyKeywords?.length && !findKeyword(hay, g.onlyKeywords)) return stop('no target keyword');
    if (g.maxPerAccount24h > 0 && (ctx.userTotal24h || 0) >= g.maxPerAccount24h) return stop(`already ${ctx.userTotal24h}× @${t.handle} in 24h`);

    const r = s.reply;
    if (r.enabled) {
      let why = '';
      if (ctx.noReply) why = ctx.noReply;
      else if (!t.text || !t.text.trim()) why = 'no text';
      else if (t.canReply === false) why = 'replies closed';
      else if (g.dailyCap > 0 && (ctx.repliesToday || 0) >= g.dailyCap) why = 'daily limit reached';
      else if (r.maxPerUser24h > 0 && (ctx.userReplies24h || 0) >= r.maxPerUser24h) why = 'already replied in 24h';
      else why = audience(r, t, now);
      if (!why && !findKeyword(t.text, r.bypassKeywords)) {
        const words = wordCount(t.text);
        if (r.minReplies > 0 && (t.replies ?? 0) < r.minReplies) why = `${t.replies ?? 0} replies < ${r.minReplies}`;
        else if (r.minWords > 0 && words < r.minWords) why = `${words} words < ${r.minWords}`;
      }
      if (why) plan.notes.push(`reply: ${why}`); else plan.reply = true;
    }

    const rt = s.retweet;
    if (rt.enabled) {
      let why = t.retweeted ? 'already reposted' : audience(rt, t, now);
      if (!why && rt.minRetweets > 0 && (t.retweets ?? 0) < rt.minRetweets) why = `${fmtNum(t.retweets ?? 0)} reposts < ${fmtNum(rt.minRetweets)}`;
      if (!why && rt.minBookmarks > 0) {
        if (t.bookmarks == null) why = 'bookmarks unknown';
        else if (t.bookmarks < rt.minBookmarks) why = `${fmtNum(t.bookmarks)} bookmarks < ${fmtNum(rt.minBookmarks)}`;
      }
      if (why) plan.notes.push(`repost: ${why}`); else plan.retweet = true;
    }

    const l = s.like;
    if (l.enabled) {
      if (t.liked) plan.notes.push('like: already liked');
      else if ((plan.reply && l.forceIfReply) || (plan.retweet && l.forceIfRetweet)) plan.like = true;
      else {
        const why = audience(l, t, now);
        if (why) plan.notes.push(`like: ${why}`); else plan.like = true;
      }
    }

    const f = s.follow;
    if (f.enabled) {
      let why = '';
      if (t.following === true) why = 'already following';
      else if (f.onlyIfReply && !plan.reply) why = 'only when replying';
      else why = audience({ ...f, maxAgeMin: 0 }, t, now);
      if (why) plan.notes.push(`follow: ${why}`); else plan.follow = true;
    }

    const b = s.bookmark;
    if (b?.enabled) {
      let why = t.bookmarked ? 'already bookmarked' : audience(b, t, now);
      if (!why && b.minLikes > 0 && (t.likes ?? 0) < b.minLikes) why = `${fmtNum(t.likes ?? 0)} likes < ${fmtNum(b.minLikes)}`;
      if (!why) {
        const useAI = b.judge !== 'keywords' && ctx.canAsk !== false;
        if (findKeyword(t.text, b.topics)) plan.bookmark = true;
        else if (!useAI) why = b.topics?.length ? 'not one of your topics' : 'no topics set';
        else if (!t.text || !t.text.trim()) why = 'no text';
        else if (ctx.bookmarkVerdict === true) plan.bookmark = true;
        else if (ctx.bookmarkVerdict === false) why = 'not worth saving';
        else plan.bookmark = 'ask';
      }
      if (why) plan.notes.push(`bookmark: ${why}`);
    }

    if (!plan.reply && !plan.like && !plan.retweet && !plan.follow && !plan.bookmark) plan.skip = plan.notes[0] || 'no action enabled';
    return plan;
  }

  // ---------- human summary of the rules (live panel on X)
  const SPEED_NAMES = ['Zen', 'Calm', 'Normal', 'Fast', 'Turbo'];
  const REL_SHORT = { notFollowingYou: 'non-followers', youFollow: 'people you follow', followsYou: 'your followers', mutual: 'mutuals' };
  function ageLabel(min) {
    if (!min) return 'any age';
    if (min < 60) return `≤ ${min}m old`;
    if (min <= 1440 && min % 60 === 0) return `≤ ${min / 60}h old`;
    return `≤ ${Math.round(min / 1440)}d old`;
  }
  function followersLabel(c) {
    if (!c.followersMin && !c.followersMax) return '';
    if (c.followersMax) return `${fmtNum(c.followersMin || 0)}–${fmtNum(c.followersMax)} followers`;
    return `${fmtNum(c.followersMin)}+ followers`;
  }
  function rulesSummary(s) {
    const g = s.general, r = s.reply, l = s.like, f = s.follow, t = s.retweet;
    const join = (a) => a.filter(Boolean).join(' · ');
    const rel = (c) => (c.followStatus && c.followStatus !== 'any' ? REL_SHORT[c.followStatus] : '');
    const ver = (c) => (c.verifiedOnly ? 'verified only' : '');
    return [
      { key: 'reply', label: 'Replies', on: r.enabled, detail: join([ageLabel(r.maxAgeMin), r.minWords ? `${r.minWords}+ words` : '', r.minReplies ? `${r.minReplies}+ replies` : '', followersLabel(r), ver(r), rel(r), r.maxPerUser24h ? `${r.maxPerUser24h}/account/day` : '', g.dailyCap ? `max ${g.dailyCap}/day` : '']) },
      { key: 'like', label: 'Likes', on: l.enabled, detail: join([ageLabel(l.maxAgeMin), l.forceIfReply ? 'always when replying' : '', followersLabel(l), ver(l), rel(l)]) },
      { key: 'follow', label: 'Follows', on: f.enabled, detail: join([f.onlyIfReply ? 'only when replying' : 'any match', followersLabel(f), ver(f), rel(f)]) },
      { key: 'retweet', label: 'Reposts', on: t.enabled, detail: join([ageLabel(t.maxAgeMin), t.minRetweets ? `${fmtNum(t.minRetweets)}+ reposts` : '', t.minBookmarks ? `${fmtNum(t.minBookmarks)}+ bookmarks` : '', followersLabel(t), ver(t), rel(t)]) },
      { key: 'bookmark', label: 'Bookmarks', on: !!s.bookmark?.enabled, detail: join([s.bookmark?.topics?.length ? `${s.bookmark.topics.length} topic${s.bookmark.topics.length > 1 ? 's' : ''}` : 'no topics yet', s.bookmark?.judge === 'keywords' ? 'keywords only' : 'AI reads each post', ageLabel(s.bookmark?.maxAgeMin), s.bookmark?.minLikes ? `${fmtNum(s.bookmark.minLikes)}+ likes` : '']) },
      { key: 'pace', label: 'Pace', detail: join([SPEED_NAMES[(g.speed | 0) - 1] || 'Normal', `${g.sessionMin}–${g.sessionMax} per session`, `${g.delayMin}–${g.delayMax} min breaks`, `${g.maxSessions} sessions`]) },
      { key: 'filters', label: 'Filters', detail: join([g.languages.length ? g.languages.join(', ').toUpperCase() : 'all languages', g.blockKeywords.length ? `${g.blockKeywords.length} blocked words` : '', g.onlyKeywords.length ? `${g.onlyKeywords.length} target words` : '', g.maxPerAccount24h ? `${g.maxPerAccount24h} hit/account/day` : '']) },
    ];
  }

  // ---------- prompts
  // Aurora sees the post the way you do: its text, its pictures, the post it quotes or answers,
  // and who wrote it (bio, other recent posts, your past replies to them). The model thinks
  // first, writes several drafts best first, and Aurora posts the best one that doesn't sound like AI.
  // The aim is a reply from one of the author's people: someone who takes part, not a bot commenting.
  const DRAFTS = 4;
  // Shown to the model as the level to reach. A draft that copies one is thrown away (checkReply).
  const EXAMPLES = [
    ['"be honest, how much did you lose this year?"', 'too much to say out loud 😭'],
    ['"gm" with a picture of a coffee', 'gm ser ☕'],
    ['"Just hit 10k followers, thank you all"', 'lets goo congrats man'],
    ['"Hot take: remote work killed junior developer growth"', 'nah they just stopped hiring juniors'],
    ['"what are you buying this dip?"', 'nothing im broke lol'],
  ];
  // Replies Aurora really posted that gave her away as a bot, with why.
  const BAD = [
    ['"stop avoiding your crypto wallet, go and look at what you\'ve done" with a picture of a smirking man', 'that smirk is 90% down energy', 'comments on the picture instead of answering'],
    ['the same wallet post', 'already looked, calling it a long term hold', 'two neat halves joined by a comma: reads written'],
    ['"Gm, it is Tuesday" with a picture of frogs holding swords', 'bottom left frog hasn\'t slept since sunday', 'points at the picture and invents a story'],
    ['the same gm post', 'gm, still hungover from monday', 'gm plus a tidy clause: reads written'],
    ['"What\'s the one AI tool you actually pay for?"', 'claude pro, cancelled chatgpt plus last month', 'too complete and tidy for a reply'],
    ['"GM Legends, Happy Taco Tuesday!"', 'legends who still can\'t spell legend', 'sounds like a joke, means nothing'],
    ['"Stacking $SOL every Tuesday"', 'stacking sol on a tuesday, brave', 'the post\'s own words plus a verdict'],
    ['"gm web4"', 'web4 is just web3 with a longer nap', 'a formula joke'],
  ];
  // One shape per reply, picked at random [weight, description, tag]: a real reply section mixes all
  // of these. Without it every reply comes out as the same tidy "reaction, elaboration" sentence.
  const SHAPES = [
    [4, 'tiny: 1 to 3 words ("gm king", "im scared", "never again")'],
    [2, 'a few words and one emoji people really use ("not today 😭", "gm 🫡")', 'emoji'],
    [2, 'one short line about you, no comma ("still waiting on mine")'],
    [2, 'a quick question back to them ("how bad is it")'],
    [1, 'a lazy line with lol or lmao ("lmao why would you say this")'],
  ];
  // Long or formal styles (Expert, more than 15 words) keep their own shape.
  function pickShape(ai = {}, rnd = Math.random) {
    const max = Number(ai.maxWords) || 0;
    if (max > 15) return '';
    const list = SHAPES.filter(([, , tag]) => !(tag === 'emoji' && ai.cleanup && ai.cleanup.noEmojis));
    let r = rnd() * list.reduce((n, [w]) => n + w, 0);
    for (const [w, text] of list) if ((r -= w) < 0) return text;
    return list[0][1];
  }
  function systemPrompt(style, ai = {}) {
    const max = Number(ai.maxWords) || 0;
    const never = (ai.neverSay || []).filter(Boolean);
    return [
      'You are the person who owns this X account, scrolling on your phone and dropping replies under other people\'s posts. You are a real person: not an assistant, not a brand, not a comedian.',
      '',
      'How replies on X really look:',
      '- Short. Most are 1 to 6 words, lowercase, typed fast with one thumb: commas and apostrophes often skipped (im, dont, thats).',
      '- Most are not jokes: a gm, a quick reaction, a quick answer, a question back. Sometimes a joke.',
      '- People take part instead of commenting: they answer the post as if it talked to them, play along with the bit, or say what it means for them (their bags, their day, their opinion).',
      '- Emojis people really use, when it fits, one is enough: 😭 💀 🫡 🔥 😂 🙏 👀',
      '- Little words people really type, in some replies only, never two in one reply: lol, lmao, bro, nah, yeah. ser, fren and king only if the author\'s circle talks like that.',
      '- Someone from the author\'s world gets the meme or the movie reference without explaining it.',
      '',
      'The rhythm that gives AI away: two neat halves joined by a comma, a reaction then an elaboration ("already looked, calling it a long term hold", "gm, still hungover from monday"). A real reply is usually one piece: "im not ready 😭", "gm king", "never again".',
      '',
      'The goal: a reply the author wants to answer or like, because it sounds like one of their people, not like a bot trying to be clever.',
      '',
      'Before writing, work out:',
      '1. What is the post doing? A gm or vibe post, a meme, a flex, a loss or cope, a hot take, a question, a post that talks to the reader, an announcement or shill, news, an insight, a personal moment.',
      '2. What does the picture add? Use it to get the joke or the mood: which meme, which movie scene, what vibe. Then reply to the post, never to the picture itself.',
      '3. Who is the author (bio, other posts, your past replies to them), and what are they fishing for?',
      '4. What would someone from their circle actually type back, right away, with their thumb?',
      '5. Say each reply out loud. If it sounds written, clever for the sake of it, or tidier than a thumb would type it, throw it away.',
      '',
      'By type of post:',
      '- gm or vibe post: gm back, like "gm king" or "gm 🫡", maybe a couple of words about your day. Never describe their picture.',
      '- meme or joke: play along, answer in character, or admit it\'s you. Never explain or describe it.',
      '- post that talks to the reader ("stop doing X", "be honest", "who else"): answer it as yourself.',
      '- flex or win: congrats like a friend would, or a friendly jab.',
      '- loss or cope: be on their side. Dark humor about your own bags is fine.',
      '- hot take: agree or disagree as a person, with your reason in a few words.',
      '- question: answer it for real with a concrete pick.',
      '- announcement or shill: the question a real fan or a skeptic would ask.',
      '- news or insight: what it means for you, or what happens next.',
      '',
      'Replies we want. Never reuse these lines or their structure:',
      ...EXAMPLES.map(([post, reply]) => `- ${post} → "${reply}"`),
      '',
      'Replies that gave you away as a bot. Never write like this:',
      ...BAD.map(([post, reply, why]) => `- ${post} → "${reply}" (${why})`),
      '',
      'Also never:',
      '- Comment on the picture: describing a face, a pose, a character or an object, or pointing at a part of it ("that smirk", "bottom left frog", "the guy in the back").',
      '- Invent details or little stories that are not in the post.',
      '- "X energy", "X is just Y with Z", numbers or percentages used as a punchline.',
      '- The post\'s own words rearranged with a verdict ("..., brave", "..., respect", "bold take").',
      '- Agree or approve: agreed, facts, so true, this, exactly, love this, respect, W.',
      '- A generic line that ignores what the post is about (a plain gm under a gm post is fine).',
      '- Summarize the post, explain a joke, add a moral.',
      '- Stock jokes: in this economy, nothing says X like Y, POV, the audacity, hits different, rent free, main character, chef\'s kiss, plot twist, tell me X without telling me.',
      '- Words like delve, indeed, absolutely, honestly, truly, testament, elevate, journey, game changer.',
      '- Em dashes, semicolons, tidy balanced sentences. Hashtags, @mentions, selling anything, asking for follows, DMs or money.',
      '',
      'Reply in the language of the post, unless the style says otherwise.',
      '',
      'Writing style to follow:',
      '<style>',
      (style && style.trim()) || DEFAULT_STYLE,
      '</style>',
      ...(max || never.length ? [''] : []),
      ...(max ? [`Hard limit: ${max} words per reply.`] : []),
      ...(never.length ? [`Never use these words or phrases: ${never.join(', ')}`] : []),
      '',
      `Answer format: ${DRAFTS} replies, numbered 1. to ${DRAFTS}., most human first, one per line, nothing else. If the message gives a shape, all ${DRAFTS} follow it with different words; otherwise each takes a different angle. Always inside the style.`,
      ...(max ? [`Every reply has ${max} words or fewer: count them before you write each one, and cut until it fits. A longer reply is thrown away, however good it is.`] : []),
      'If the post is about death, tragedy, violence, illness, hate, adult content or a heated political fight, looks like a scam or giveaway, or there is nothing real to say, answer only: SKIP',
    ].join('\n');
  }

  const clip = (s, n) => {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? `${t.slice(0, n - 1)}…` : t;
  };
  function ago(ms, now) {
    const m = Math.max(0, Math.round((now - ms) / 6e4));
    if (m < 60) return `${m}m`;
    if (m < 1440) return `${Math.round(m / 60)}h`;
    return `${Math.round(m / 1440)}d`;
  }
  const MEDIA_NAME = { photo: 'picture', video: 'video', gif: 'GIF' };
  // t: the post with what Aurora knows around it. t.shown: the pictures attached to this message, in order.
  // t.rejected: on a second try, the drafts of the first one and why each was thrown away.
  function userPrompt(t, recent = [], now = Date.now()) {
    const who = t.name && t.name !== t.handle ? `${t.name} (@${t.handle})` : `@${t.handle || 'unknown'}`;
    const self = (h) => !!h && !!t.handle && h.toLowerCase() === t.handle.toLowerCase();
    const rel = [t.followedBy ? 'They follow you.' : '', t.following ? 'You follow them.' : ''].filter(Boolean).join(' ');
    const hist = (t.history || []).filter((p) => p && p.text).slice(0, 6);
    const past = (t.past || []).slice(-3);
    const shown = t.shown || [];
    const unseen = (t.media || []).filter((m) => !shown.includes(m));
    const stats = t.likes != null ? `, ${fmtNum(t.likes)} likes, ${fmtNum(t.replies || 0)} replies` : '';
    const when = t.createdAt ? ` (${ago(t.createdAt, now)} ago${stats})` : '';
    const last = recent.slice(-8);
    const dateStr = new Date(now).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    return [
      `Today is ${dateStr}.`,
      '',
      'The author:',
      `${who}${t.followers != null ? `, ${fmtNum(t.followers)} followers` : ''}${t.verified ? ', verified' : ''}.${rel ? ` ${rel}` : ''}`,
      ...(t.bio ? [`Bio: "${clip(t.bio, 300)}"`] : []),
      ...(hist.length ? ['Their other recent posts:', ...hist.map((p) => `- ${p.at ? `(${ago(p.at, now)} ago) ` : ''}${clip(p.text, 240)}`)] : []),
      ...(past.length ? ['Your past replies to them:', ...past.map((p) => `- ${ago(p.at, now)} ago, under "${clip(p.post, 90)}": "${clip(p.reply, 140)}"`)] : []),
      '',
      ...(t.parent ? [self(t.parent.handle)
        ? `This post continues their own thread, after: """${clip(t.parent.text, 400)}"""`
        : `This post is a reply to @${t.parent.handle}${t.parent.text ? `, who wrote: """${clip(t.parent.text, 400)}"""` : '.'}`, ''] : []),
      `The post you reply to${when}:`,
      '"""',
      String(t.text || '').slice(0, 2500) || '(no text, only media)',
      '"""',
      ...(t.quote ? [`It quotes @${t.quote.handle || 'someone'}: """${clip(t.quote.text, 500) || '(media only)'}"""`] : []),
      ...(t.card && t.card.title ? [`Link preview: "${clip(t.card.title, 140)}"${t.card.domain ? ` (${t.card.domain})` : ''}${t.card.description ? `: ${clip(t.card.description, 200)}` : ''}`] : []),
      ...(shown.length ? [`Attached above, to understand the post (never describe it in your reply): ${shown.map((m, i) => `${shown.length > 1 ? `${i + 1}) ` : ''}${m.kind === 'photo' ? 'the picture' : `the first frame of the ${MEDIA_NAME[m.kind] || 'video'}`} ${m.from === 'quote' ? 'in the quoted post' : 'in the post'}${m.alt ? ` (alt text: "${clip(m.alt, 160)}")` : ''}`).join(', ')}.`] : []),
      ...(unseen.length ? [`The post also has ${unseen.length > 1 ? `${unseen.length} media` : `a ${MEDIA_NAME[unseen[0].kind] || 'picture'}`} you can't see. Don't guess what is in it.`] : []),
      ...(last.length ? ['', 'Your last replies under other posts. Don\'t reuse their jokes, phrasing, slang or emojis (a plain gm is fine):', ...last.map((r) => `- ${r}`)] : []),
      '',
      ...(t.rejected && t.rejected.length ? ['', 'These drafts were already thrown away. Don\'t repeat them or their mistakes:', ...t.rejected.map((d) => `- "${d.text}" (${d.why})`)] : []),
      ...(t.shape ? ['', `Shape for these replies: ${t.shape}.`] : []),
      `Write the ${DRAFTS} replies.`,
    ].join('\n');
  }

  // Bookmark judge: one tiny Haiku call, answer YES or NO.
  function judgePrompt(topics = []) {
    const list = topics.filter(Boolean);
    return [
      'You help someone curate their X bookmarks, so X shows them more of what they care about.',
      list.length ? `They want more posts about: ${list.join(', ')}.` : 'They want more posts that are genuinely useful: insights, data, tools, tutorials, sharp ideas.',
      'Answer YES only if this post clearly fits and has real substance (an insight, data, a tool, a tutorial, a strong argument).',
      'Answer NO for small talk, gm posts, jokes or memes with nothing to learn, self-promotion, ads, giveaways and anything off-topic.',
      'Answer with one word: YES or NO.',
    ].join('\n');
  }
  function judgeUser(t) {
    return `Post by @${t.handle || 'unknown'}:\n"""\n${String(t.text || '').slice(0, 2000)}\n"""`;
  }

  // Phrases that give a reply away as AI. Each draft that matches one is thrown away.
  const AI_TELLS = [
    [/\b(?:bold|brave|spicy|hot|interesting|wild|strong|unique)\s+(?:take|move|choice|claim|call|strategy|statement|flex)\b/i, 'grades the post'],
    [/\b(?:is|was|that'?s|what)\s+(?:a|one|quite a|such a)\s+(?:choice|take|move|statement|flex)\b/i, 'grades the post'],
    [/\b[\w'-]+ energy\b/i, 'formula joke'],
    [/\b(?:bottom|top|far) (?:left|right)\b|\bin the (?:back|background|corner)\b|\b(?:left|right|middle) one\b/i, 'describes the picture'],
    [/\bthat (?:smirk|grin|stare|face|look|pose|expression|outfit|hair|hairline|jawline|glare)\b/i, 'describes the picture'],
    [/,\s*(?:brave|respect|bold|iconic|legendary|wild|impressive|noted|valid|fair|elite|love it|love that|nice|huge|based|wholesome|relatable)\W*$/i, 'echo + verdict'],
    [/\b(?:is|are) (?:just|basically|literally) [\w$#'-]+ (?:with|but|plus|minus|without) (?:a |an |extra |more |less |no )?[\w'-]+/i, 'formula joke'],
    [/\b(?:great|good|solid|fair|valid|interesting)\s+(?:point|post|take|thread|question|insight)\b/i, 'stock praise'],
    [/\b(?:love (?:this|that|it|to see)|so true|well said|couldn'?t agree more|this is the way|underrated|big if true|say less|we love|love that for)\b/i, 'stock praise'],
    [/^(?:agreed|exactly|facts|so true|totally|100%|true that|je suis d'?accord|tout à fait|exactement|carrément)\b/i, 'just agrees'],
    [/^(?:this|real|same|true|facts|agreed|exactly|respect|based|w)\W*$/i, 'just agrees'],
    [/\bmost [\w'-]+ thing i'?(?:ve| have) (?:seen|read|heard)\b|\bjust a vibe\b/i, 'stock line'],
    [/\b(?:in this economy|nothing says|without telling me|pov|the audacity|hits different|rent[- ]free|main character|chef'?s kiss|plot twist|core memory|i see what you did|a whole (?:vibe|mood)|vibe check|not me\b|the way (?:you|he|she|they|this|that)|living for (?:this|that)|it'?s giving|we stan)/i, 'stock joke'],
    [/\b(?:delve|indeed|absolutely|honestly|testament|elevate|game[- ]?changer|journey|resonate|truly|spot on)\b/i, 'AI word'],
    [/[—–;]/, 'AI punctuation'],
  ];
  const STOP = new Set('a an and are as at be but by for from has have i in is it its it\'s just my of on or so that the this to was we with you your me im not no do did dont can'.split(' '));
  // Words that don't count when checking whether a reply recycles the post.
  const LIGHT = new Set([...STOP, ...'still really very about what when they them their there here all out get got one more most now how why who will would could should been being into over than then too also only even ever every some any gm gn lol lmao day today happy good new'.split(' ')]);
  const tokens = (s) => String(s || '').toLowerCase().replace(/[’']/g, '\'').match(/[\p{L}\p{N}']+/gu) || [];
  const stem = (w) => w.replace(/'s$/, '').replace(/(\w{3})ies$/, '$1y').replace(/(\w{3})s$/, '$1');
  const keyWords = (s) => tokens(s).filter((w) => w.length >= 3 && !LIGHT.has(w)).map(stem);
  // True when the draft copies 3 words in a row from the post (2 of them real words): "winter in march is…"
  function parrots(text, post) {
    const p = tokens(post);
    const grams = new Set();
    for (let i = 0; i + 2 < p.length; i++) grams.add(p.slice(i, i + 3).join(' '));
    const r = tokens(text);
    for (let i = 0; i + 2 < r.length; i++) {
      const g = r.slice(i, i + 3);
      if (grams.has(g.join(' ')) && g.filter((w) => !STOP.has(w)).length >= 2) return true;
    }
    return false;
  }
  // True when the draft is mostly the post's own key words shuffled: "december and still bullish on tuesday tacos".
  // A question may name its options, so it gets one more word of slack.
  function echoes(text, post) {
    const p = new Set(keyWords(post));
    if (!p.size) return false;
    const r = new Set(keyWords(text));
    let hit = 0;
    for (const w of r) if (p.has(w)) hit++;
    return hit >= (/\?/.test(post) ? 3 : 2) && hit / r.size >= 0.3;
  }
  const normReply = (s) => tokens(s).join(' ');
  // A pet word or emoji in reply after reply is a bot signature: "ser", "king", "🫡" everywhere.
  const PET = /\b(?:ser|fren|king|queen|bro|bruh|lmao|lol|ngl|fr|gg|wagmi|lfg|based|cooked)\b|\p{Extended_Pictographic}/giu;
  function overused(text, recent) {
    const last = recent.slice(-4);
    const mine = new Set((text.match(PET) || []).map((w) => w.toLowerCase()));
    for (const w of mine) if (last.filter((r) => (r.match(PET) || []).some((x) => x.toLowerCase() === w)).length >= 2) return w;
    return '';
  }
  // Why a draft is rejected ('' = it's fine).
  function checkReply(text, { ai = {}, post = '', recent = [] } = {}) {
    if (!text) return 'empty';
    if (/^skip\b/i.test(text)) return 'skip';
    const own = findKeyword(text, ai.neverSay);
    if (own) return `says “${own}”`;
    for (const [re, why] of AI_TELLS) if (re.test(text)) return why;
    if (parrots(text, post)) return 'repeats the post';
    if ([...EXAMPLES, ...BAD].some(([, ex]) => parrots(text, ex))) return 'copies an example';
    if (echoes(text, post)) return 'recycles the post’s words';
    const k = normReply(text);
    if (recent.some((r) => normReply(r) === k)) return 'already used';
    const pet = overused(text, recent);
    if (pet) return `“${pet}” again`;
    const max = Number(ai.maxWords) || 0;
    const n = wordCount(text);
    if (max && n > max) return `too long (${n} words)`;
    return '';
  }
  function parseDrafts(raw) {
    const lines = String(raw || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const num = /^(?:\d{1,2}\s*[.):-]|[-•*])\s*/;
    const numbered = lines.filter((l) => num.test(l));
    return (numbered.length ? numbered : lines).map((l) => l.replace(num, '').trim()).filter(Boolean);
  }
  // raw model output → { text, drafts } or { skip, reason, drafts }. Drafts come best first: the first clean one wins.
  function pickReply(raw, { ai = {}, post = '', recent = [] } = {}) {
    const out = String(raw || '').trim();
    if (!out || /^SKIP\b/i.test(out)) return { skip: true, reason: 'Aurora chose to skip this post', drafts: [] };
    const drafts = parseDrafts(out).map((d) => {
      const text = cleanReply(d, ai.cleanup);
      return { text, why: checkReply(text, { ai, post, recent }) };
    }).filter((d) => d.why !== 'skip');
    const pick = drafts.find((d) => !d.why);
    if (!pick) return { skip: true, reason: drafts.length ? 'every draft sounded off' : 'Aurora chose to skip this post', drafts };
    pick.picked = true;
    return { text: pick.text, drafts };
  }
  // Typed with a thumb: no comma after a leading gm/lol/nah, often no commas at all in a short reply,
  // sometimes no apostrophes (im, dont, thats). Numbers like 1,000 keep their comma.
  function phoneTyping(text, rnd = Math.random) {
    let t = text.replace(/^(gm|gn|lol|lmao|bro|nah|yeah|yea|ok|okay|man|ser|wait|damn)\s*,\s*/i, '$1 ');
    if (wordCount(t) <= 10 && rnd() < 0.6) t = t.replace(/,\s+/g, ' ');
    if (rnd() < 0.4) t = t.replace(/\b(i|you|we|they|it|that|there|what|who|he|she)['’](m|re|s|ve|ll|d)\b/gi, '$1$2').replace(/n['’]t\b/gi, 'nt');
    return t;
  }
  function cleanReply(raw, c = {}, rnd = Math.random) {
    let t = String(raw || '').trim();
    t = t.replace(/^(reply|answer)\s*:\s*/i, '');
    t = t.replace(/^["“”'«»]+|["“”'«»]+$/g, '').trim();
    t = t.replace(/^(?:@\w{1,15}\s+)+/, '');
    if (c.noHashtags) t = t.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1');
    if (c.noEmojis) t = t.replace(/\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}]/gu, '');
    t = t.replace(/[ \t]{2,}/g, ' ').trim();
    if (c.noFinalPeriod) t = t.replace(/([^.])\.$/u, '$1');
    if (c.phone) t = phoneTyping(t, rnd);
    const chars = [...t];
    if (chars.length > 280) {
      const cut = chars.slice(0, 279).join('');
      const sp = cut.lastIndexOf(' ');
      t = `${(sp > 200 ? cut.slice(0, sp) : cut).trim()}…`;
    }
    return t;
  }

  // ---------- mascot
  let uid = 0;
  function mascot(mood = 'idle', cls = '') {
    const id = `au${(++uid).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    return `<svg class="aurora-mascot mood-${mood} ${cls}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
<radialGradient id="${id}g" cx="50%" cy="55%" r="50%"><stop offset="0" stop-color="#8B7BFF" stop-opacity=".32"/><stop offset=".55" stop-color="#3CC8FF" stop-opacity=".08"/><stop offset="1" stop-color="#3DF5B5" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}b" x1=".15" y1=".05" x2=".85" y2="1"><stop offset="0" stop-color="#7FFBD9"/><stop offset=".45" stop-color="#7AA8FF"/><stop offset="1" stop-color="#D98BFF"/></linearGradient>
<radialGradient id="${id}s" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<linearGradient id="${id}c1" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#3DF5B5"/><stop offset="1" stop-color="#3DF5B5" stop-opacity=".15"/></linearGradient>
<linearGradient id="${id}c2" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#3CC8FF"/><stop offset="1" stop-color="#3CC8FF" stop-opacity=".15"/></linearGradient>
<linearGradient id="${id}c3" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#B48CFF"/><stop offset="1" stop-color="#F27CF0" stop-opacity=".2"/></linearGradient>
</defs>
<circle class="am-glow" cx="60" cy="66" r="56" fill="url(#${id}g)"/>
<g class="am-float">
<g class="am-crest">
<path d="M40 42c-9-6-13-15-11-24 4 8 10 12 17 17z" fill="url(#${id}c1)"/>
<path d="M46 36C38 25 41 13 49 6c-1 10 5 17 4 28z" fill="url(#${id}c1)"/>
<path d="M56 31c-3-13 4-24 15-29-5 10-1 19-6 29z" fill="url(#${id}c2)"/>
<path d="M67 35c5-10 13-15 23-15-6 6-9 12-14 19z" fill="url(#${id}c3)"/>
</g>
<path class="am-body" d="M60 28c23 0 38 17 38 39s-16 37-38 37-38-15-38-37 15-39 38-39z" fill="url(#${id}b)"/>
<ellipse cx="46" cy="47" rx="16" ry="9" fill="url(#${id}s)" transform="rotate(-24 46 47)"/>
<g class="am-eyes"><g class="am-gaze"><g class="am-pupils">
<ellipse cx="47" cy="68" rx="6.4" ry="8.4" fill="#141632"/><ellipse cx="73" cy="68" rx="6.4" ry="8.4" fill="#141632"/>
<circle cx="49.4" cy="64.6" r="2.5" fill="#fff"/><circle cx="75.4" cy="64.6" r="2.5" fill="#fff"/>
</g></g></g>
<g class="am-closed" fill="none" stroke="#141632" stroke-width="3" stroke-linecap="round"><path d="M41 69q6 5 12 0"/><path d="M67 69q6 5 12 0"/></g>
<g class="am-happy" fill="none" stroke="#141632" stroke-width="3" stroke-linecap="round"><path d="M41 71q6-8 12 0"/><path d="M67 71q6-8 12 0"/></g>
<ellipse cx="37" cy="80" rx="6" ry="3.6" fill="#FF6FB5" opacity=".5"/><ellipse cx="83" cy="80" rx="6" ry="3.6" fill="#FF6FB5" opacity=".5"/>
<path class="am-mouth" d="M55 81q5 5 10 0" fill="none" stroke="#141632" stroke-width="2.6" stroke-linecap="round"/>
<ellipse class="am-omouth" cx="60" cy="83" rx="4.2" ry="3.4" fill="#141632"/>
</g>
<g class="am-dots" fill="#EDE9FF"><circle cx="97" cy="47" r="2.6"/><circle cx="105" cy="39" r="3.3"/><circle cx="113" cy="29" r="4"/></g>
<path class="am-spark s1" d="M101 26l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2z" fill="#fff"/>
<path class="am-spark s2" d="M17 44l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#B9FFE6"/>
<g class="am-z" fill="#C9C2FF" font-family="ui-rounded,system-ui,sans-serif" font-weight="800"><text x="90" y="36" font-size="13">z</text><text x="100" y="23" font-size="9">z</text></g>
</svg>`;
  }
  function setMood(svg, mood) {
    if (!svg) return;
    const cls = svg.getAttribute('class').replace(/\bmood-\w+/, `mood-${mood}`);
    if (cls !== svg.getAttribute('class')) svg.setAttribute('class', cls);
  }
  // A little hop with happy eyes, e.g. right after an action.
  function react(svg) {
    if (!svg) return;
    svg.classList.remove('react');
    void svg.getBoundingClientRect();
    svg.classList.add('react');
    clearTimeout(svg._reactT);
    svg._reactT = setTimeout(() => svg.classList.remove('react'), 900);
  }
  // Pupils look toward a point on screen (null = straight ahead).
  function gaze(svg, p) {
    if (!svg) return;
    let gx = 0, gy = 0;
    if (p) {
      const r = svg.getBoundingClientRect();
      const dx = p.x - (r.left + r.width / 2), dy = p.y - (r.top + r.height * 0.55);
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.min(1, d / 120);
      gx = (dx / d) * 3.2 * k;
      gy = (dy / d) * 2.6 * k;
    }
    svg.style.setProperty('--gx', `${gx.toFixed(2)}px`);
    svg.style.setProperty('--gy', `${gy.toFixed(2)}px`);
  }
  const MASCOT_CSS = `
.aurora-mascot{overflow:visible}
.aurora-mascot *{transform-box:fill-box;transform-origin:center}
.aurora-mascot .am-float{animation:am-float 4s ease-in-out infinite}
.aurora-mascot .am-eyes{animation:am-blink 5.5s infinite}
.aurora-mascot .am-crest path{transform-origin:50% 100%;animation:am-sway 3.2s ease-in-out infinite}
.aurora-mascot .am-crest path:nth-child(2){animation-delay:-.8s}
.aurora-mascot .am-crest path:nth-child(3){animation-delay:-1.6s}
.aurora-mascot .am-crest path:nth-child(4){animation-delay:-2.4s}
.aurora-mascot .am-glow{animation:am-glow 3.6s ease-in-out infinite}
.aurora-mascot .am-spark{animation:am-twinkle 2.6s ease-in-out infinite}
.aurora-mascot .am-spark.s2{animation-delay:-1.3s}
.aurora-mascot .am-closed,.aurora-mascot .am-happy,.aurora-mascot .am-z,.aurora-mascot .am-omouth,.aurora-mascot .am-dots{display:none}
.aurora-mascot .am-gaze{transform:translate(var(--gx,0px),var(--gy,0px));transition:transform .35s cubic-bezier(.2,.8,.3,1)}
.aurora-mascot.mood-idle .am-pupils{animation:am-glance 9s ease-in-out infinite}
.aurora-mascot.mood-thinking .am-dots{display:inline}
.aurora-mascot.mood-thinking .am-dots circle{animation:am-bubble 1.2s ease-in-out infinite}
.aurora-mascot.mood-thinking .am-dots circle:nth-child(2){animation-delay:.18s}
.aurora-mascot.mood-thinking .am-dots circle:nth-child(3){animation-delay:.36s}
.aurora-mascot.mood-thinking .am-spark{display:none}
.aurora-mascot.mood-talk .am-mouth{display:none}
.aurora-mascot.mood-talk .am-omouth{display:inline;animation:am-talk .22s ease-in-out infinite alternate}
.aurora-mascot.mood-talk .am-float{animation-duration:1.6s}
.aurora-mascot.react .am-float{animation:am-hop .7s cubic-bezier(.3,1.4,.5,1)}
.aurora-mascot.react .am-eyes{display:none}
.aurora-mascot.react .am-happy{display:inline}
.aurora-mascot.react .am-spark{animation:am-twinkle .7s ease-in-out}
.aurora-mascot.mood-working .am-float{animation-duration:1.5s}
.aurora-mascot.mood-working .am-crest path{animation-duration:1.1s}
.aurora-mascot.mood-working .am-glow{animation-duration:1.3s}
.aurora-mascot.mood-working .am-pupils{animation:am-look 2.2s ease-in-out infinite}
.aurora-mascot.mood-thinking .am-pupils{transform:translateY(-2.5px) translateX(2px)}
.aurora-mascot.mood-thinking .am-crest path{animation-duration:.8s}
.aurora-mascot.mood-thinking .am-spark{animation-duration:1s}
.aurora-mascot.mood-sleep .am-eyes,.aurora-mascot.mood-happy .am-eyes{display:none}
.aurora-mascot.mood-sleep .am-closed,.aurora-mascot.mood-sleep .am-z{display:inline}
.aurora-mascot.mood-sleep .am-z text{animation:am-zz 2.4s ease-in-out infinite}
.aurora-mascot.mood-sleep .am-z text+text{animation-delay:-1.2s}
.aurora-mascot.mood-sleep .am-glow{animation-duration:6s;opacity:.45}
.aurora-mascot.mood-sleep .am-float{animation:am-breathe 4.5s ease-in-out infinite}
.aurora-mascot.mood-sleep .am-spark{display:none}
.aurora-mascot.mood-happy .am-happy{display:inline}
.aurora-mascot.mood-error .am-body{filter:saturate(.35) brightness(.9)}
.aurora-mascot.mood-error .am-mouth{transform:scaleY(-1)}
@keyframes am-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes am-blink{0%,93%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes am-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(6deg)}}
@keyframes am-glow{0%,100%{opacity:.55;transform:scale(.95)}50%{opacity:.95;transform:scale(1.04)}}
@keyframes am-twinkle{0%,100%{opacity:.15;transform:scale(.5)}50%{opacity:1;transform:scale(1)}}
@keyframes am-look{0%,100%{transform:translateX(0)}30%{transform:translateX(2.5px)}70%{transform:translateX(-2.5px)}}
@keyframes am-zz{0%,100%{opacity:.2;transform:translateY(2px)}50%{opacity:1;transform:translateY(-2px)}}
@keyframes am-glance{0%,38%,100%{transform:translate(0,0)}42%,52%{transform:translate(-2.6px,.4px)}57%,70%{transform:translate(2.4px,-1px)}75%{transform:translate(0,0)}}
@keyframes am-bubble{0%,100%{opacity:.25;transform:translateY(1px) scale(.8)}50%{opacity:1;transform:translateY(-1.5px) scale(1)}}
@keyframes am-talk{from{transform:scaleY(.35)}to{transform:scaleY(1)}}
@keyframes am-hop{0%{transform:translateY(0) scale(1)}18%{transform:translateY(1px) scale(1.07,.9)}48%{transform:translateY(-10px) scale(.95,1.06)}78%{transform:translateY(0) scale(1.05,.95)}100%{transform:translateY(0) scale(1)}}
@keyframes am-breathe{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(1px) scale(1.015,.975)}}
@media (prefers-reduced-motion:reduce){.aurora-mascot *{animation:none!important}}`;

  // ---------- icons (24px stroke set)
  const ICONS = {
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    repeat: '<path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/>',
    play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="3"/>',
    sliders: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    sparkles: '<path d="M12 3l1.9 5.6 5.6 1.9-5.6 1.9L12 18l-1.9-5.6-5.6-1.9 5.6-1.9Z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8Z"/>',
    minus: '<path d="M5 12h14"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    filter: '<path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    external: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    skip: '<path d="m5 4 10 8-10 8V4z"/><path d="M19 5v14"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    gauge: '<path d="M12 14l4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
    wand: '<path d="m15 4-1 1M9 3v2M4 9h2M5 5l1.5 1.5M20 9l-1 1"/><path d="m3 21 12-12 1.5 1.5L4.5 22.5z" transform="translate(0 -1.5)"/>',
    bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  };
  function icon(name, size = 18, filled = false) {
    const fill = filled ? 'currentColor' : 'none';
    return `<svg class="ic ic-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  }

  // ---------- storage
  async function getSettings() {
    const { settings } = await chrome.storage.local.get('settings');
    return upgradeStyle(merge(DEFAULTS, settings || {}));
  }

  root.Aurora = {
    VERSION, DAY, MODELS, STYLE_PRESETS, DEFAULT_STYLE, DEFAULTS, AGENT_IDLE,
    clone, merge, dayKey, freshStats, parseList, fmtNum, fmtUSD, fmtAge, fmtClock,
    wordCount, findKeyword, decide, rulesSummary, ageLabel, SPEED_NAMES, systemPrompt, userPrompt, pickShape, phoneTyping, cleanReply, checkReply, pickReply, DRAFTS, judgePrompt, judgeUser,
    mascot, setMood, react, gaze, MASCOT_CSS, icon, getSettings, upgradeStyle,
  };
})(typeof self !== 'undefined' ? self : globalThis);
