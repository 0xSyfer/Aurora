# Aurora: your X agent

Your own Chrome extension that likes, replies, reposts, follows and bookmarks on X for you, in your writing style.
You pay for the AI straight to Anthropic, with your own key: about $0.40 per 1,000 replies with Haiku.

## Get it

- **Chrome Web Store** (coming soon): a free plan, and [Aurora Pro](https://syfer.fun/aurora/#pricing) for no daily limits. More on [syfer.fun/aurora](https://syfer.fun/aurora/).
- **From this repository**: load the folder unpacked, as below. An unpacked build has every Pro feature: it's there for developers and for your own use.

## Install (2 minutes)

1. Open `chrome://extensions` in Chrome.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `Aurora` folder.
4. Pin the Aurora icon in the toolbar (puzzle icon → pin).

The settings page opens by itself the first time.
After an update, click the reload arrow on Aurora in `chrome://extensions`, then reload your X tab.

## Claude API key

1. Go to <https://platform.claude.com/settings/keys> and create a key (choose “Somewhere else / API key”).
2. Add some credit in **Billing**: $5 lasts a long time. It's prepaid credit, not a subscription.
3. Paste the key in **Settings → AI brain**, then click **Generate a reply** to check it works.

Measured cost for 1,000 replies:

| Model | Cost | Best for |
|---|---|---|
| Haiku 5.5 (default) | ≈ $0.40 | Replying at volume for almost nothing |
| Sonnet 5.5 | ≈ $2.40 | Faster replies, a bit sharper |
| Opus 5.5 | ≈ $5.30 | The most on point, catches the deepest references |

Today's real cost shows in the popup. The key stays on your computer (Chrome's local storage).

## Using Aurora

**Autopilot.** Click the Aurora icon and **Start Aurora**, or use Aurora's round button on X.
It sits right above X's own buttons (Grok, Messages), with the same rounded-square size and corners, on a frosted glass face with X's own shadow all around it (light or dark like X). It never covers one of X's buttons. Flock's button looks exactly the same, with its own logo.
Drag it anywhere: it stays exactly where you drop it. Nothing snaps or pulls it toward another button.
She works in sessions: a few actions, a break of a few minutes, a real page reload for a fresh feed, then the next session.

- **Aurora's cursor** glides to each button, hovers it and clicks, so you can watch every move. Turn it off in Settings → Autopilot.
- **The round button** shows a progress ring and a status dot while she works (green: working, amber: on a break).
- **The live panel** opens on X as soon as Aurora starts. It shows:
  - what she's doing right now and the session's progress;
  - today's likes, replies, follows, reposts and saves. Tap one to turn that action on or off;
  - **Start / Stop**, and **Skip break** during a break.

  Drag it by its header to move it. The minus button folds it back into the round button.
- **Aurora is alive**: she watches her cursor (or your mouse), hops and pops the action's icon each time she acts, thinks with little bubbles, talks while typing a reply and dozes during breaks.
- **Bookmarks** (off by default): list the topics you want more of in Settings → Bookmarks.
  - A post containing one of those topics is saved right away.
  - In **AI** mode, Haiku reads the other posts and only keeps the ones with real substance. That costs about $0.02 per 1,000 posts, whatever model you picked.
  - X learns from your bookmarks and shows you more of the same.
- **Rules**: post age, author's followers, relationship (mutuals, follows you…), verified only, minimum words and replies, max actions per account, daily reply cap, languages, blocked words and target words.
- **Badges** on posts (“Aurora · done: like + reply”, “Aurora · too old (3h)”) show why she acts or skips.

**How replies are written.** Aurora gives Claude the post the way you see it:
- its text and up to 2 pictures (the first frame for videos), plus the post it quotes or answers and the link preview;
- who wrote it: bio, followers, whether you follow each other, their other recent posts (from your feed, or their latest 20 posts asked from X once every 6 hours);
- your last 3 replies to that person, and your last replies overall.

Claude thinks first: what the post is really doing (gm post, meme, flex, hot take, question…), what the picture adds, who the author is, and what someone from their circle would type back.
It replies like one of the author's people: it answers the post, plays along with the joke or talks about its own day. It never comments on the picture (“that smirk…”, “bottom left frog…”).
Each reply gets a shape picked at random, the way a real reply section mixes them: 1 to 3 words, a few words and an emoji, a short line about yourself, a question back, a lazy line with lol. Long styles like Expert keep their own shape.
With **Type like on a phone** (on by default), Aurora often skips commas and apostrophes, as a thumb would (“gm im up”).
Then it writes 4 drafts in your style, best first. Aurora throws away the drafts that:
- go over **Max words**;
- use a word from **Never say**;
- sound like AI (“bold take”, “so true”, “love this”, “in this economy”, em dashes…);
- repeat the post's words, or just shuffle its key words (“december and still bullish on tuesday tacos”);
- follow AI formulas (“X is just Y with a longer nap”, “X energy”, “…, brave”, “agreed”);
- describe the picture instead of answering the post;
- reuse a pet word or emoji (“ser”, “king”, 🫡) already in 2 of her last 4 replies;
- copy one of her last replies.

She posts the best draft left. If none is left, Claude gets one more try, told what was wrong; after that she skips the post.
**Try Aurora** in Settings shows all 4 drafts and why each one was dropped, which is the quickest way to tune your style.

**Manual mode.** Open the reply box under any post: an **Aurora** button appears in its toolbar.
It writes the reply; you click Reply yourself.

## Good to know

- **Keep the X tab visible** (a side window is enough). Chrome heavily slows down hidden tabs.
- **Stop means stop.** If you stop Aurora while she's typing, the draft is thrown away and nothing gets posted.
- Aurora stops by herself if X shows a warning (“automated behavior”, a limit reached…).
- X forbids spam and can limit or suspend accounts that automate too much. Keep a reasonable pace, especially at first.
- The AI answers “SKIP” on sensitive topics (tragedy, hate, scams…), and Aurora moves on.
- Aurora reads X's interface. If X changes its site, `content.js` may need a tweak.

## Files

| File | Role |
|---|---|
| `manifest.json` | Extension manifest (Manifest V3) |
| `shared.js` | Defaults, decision engine, rules summary, prompts, mascot, icons |
| `background.js` | Claude API calls, start / stop, stats |
| `syfer-pro.js` | Free plan and Pro: daily limits in store builds, license keys (copied from syfer-pay) |
| `inject.js` | Reads data X already downloads (followers, relationship, counters) |
| `cursor.js` | Aurora's virtual cursor (visual only) |
| `content.js` + `content.css` | The agent on x.com, the live panel and the manual-mode button |
| `popup.*` | The toolbar popup |
| `options.*` | The settings page |

## Free plan and Pro

The Chrome Web Store version of Aurora has a free plan with daily limits, and Aurora Pro without them ([pricing](https://syfer.fun/aurora/#pricing), or every Syfer app with the [Syfer Suite](https://syfer.fun/apps/#suite)).
A build loaded unpacked from this repository has everything, with no Pro screens.

This repository holds no key, password or secret. Pro keys are signed by Syfer Pay (Stripe checkout) and checked in the extension with a public key, so nothing private is needed to build or run it. `syfer-pro.js` is copied from `syfer-pay/client/` by `npm run configure`: change it there, not here.

Privacy: [syfer.fun/apps/privacy](https://syfer.fun/apps/privacy/#aurora). Not affiliated with X Corp.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md): free for personal and other noncommercial use, including running it from this repository. Selling it, or using it in a commercial product or service, needs a separate license from Syfer.
