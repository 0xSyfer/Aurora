# Aurora: Chrome Web Store listing

Paste each field into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The images are in this
folder (`npm run store` in syfer-pay renders them again; `npm run listings` rewrites this file).

## Package
- Upload: `syfer-pay/release/aurora-1.5.0.zip` (`npm run pack` in syfer-pay)

## Store listing
- **Name** (from the manifest): Aurora: your X agent
- **Summary** (116/132): Your X agent: AI replies in your own voice, plus likes, follows and reposts on autopilot. Bring your own Claude key.
- **Category**: Lifestyle › Social Networking
- **Language**: English
- **Icon**: icon-128.png
- **Screenshots** (1280×800): screenshot-1.png, screenshot-2.png, screenshot-3.png
- **Small promo tile** (440×280): promo-small.png
- **Marquee promo tile** (1400×560): promo-marquee.png
- **Official URL / Homepage**: https://syfer.fun/aurora/
- **Support URL**: https://github.com/0xSyfer/Aurora/issues

### Description
```
Aurora reads each post the way you see it, thinks like someone from the author’s circle, and replies in your style. Likes, follows and reposts run on autopilot, with a cursor you can watch.

★ Reads the post like you do: Its text, up to two pictures, the post it quotes, the link preview, and who wrote it: bio, followers, their latest posts.
★ Replies like one of their people: It answers the joke, asks back or talks about its own day, in a shape picked at random. It never describes the picture.
★ Throws away AI tells: Drafts that sound like a bot, repeat the post, follow AI formulas or reuse a pet word are dropped before anything gets posted.
★ Autopilot in sessions: A few actions, a break, a fresh feed, then again. Human pace, and a cursor that glides to every button so you can watch.
★ Rules you control: Post age, author’s followers, mutuals only, languages, blocked and target words, max actions per account, daily reply cap.
★ Manual mode: An Aurora button in every reply box on X: she writes the reply, you read it and click Reply yourself.

FREE: 10 AI replies a day, in your voice · 40 autopilot actions a day · Manual mode in every reply box · Haiku brain (bring your own key).
PRO ($12/month or $99 once): Unlimited AI replies · Unlimited autopilot: likes, replies, follows, reposts · Sonnet and Opus brains · AI bookmarks that train your feed.
Want every Syfer app? The Syfer Suite unlocks Aurora, Flock, Snip, Sniff and Pyre: $24/month or $199 once.

PRIVATE BY DESIGN
• No X password, ever
• Your own AI key: about $0.40 per 1,000 replies
• Stops by itself when X warns
• No account, no analytics, no ads, no trackers.

More: https://syfer.fun/aurora/
Privacy: https://syfer.fun/apps/privacy/#aurora

Not affiliated with X Corp.
```

## Privacy practices
- **Single purpose**: Aurora writes and posts replies on X in the user’s own voice, and likes, follows and reposts for them, in the user’s X tab.
- **storage**: Saves the settings, lists and results on the user’s computer, and the Pro license key if they buy one.
- **https://x.com/***: The extension works on X: it reads the pages the user opens and acts in their own logged-in X tab.
- **https://twitter.com/***: Same as x.com, for users still on the twitter.com address.
- **https://pbs.twimg.com/***: Loads the pictures in a post (up to two) so the AI can understand it before replying.
- **https://api.anthropic.com/***: Sends the post to Claude, with the user’s own API key, to write the reply.
- **externally_connectable (https://syfer.fun/*)**: lets the Syfer checkout page hand the Pro key to the extension after payment. Only that site can talk to it, and only to activate a key or ask the plan.
- **Remote code**: No, I am not using remote code.
- **Data usage**: tick *Website content* (the extension reads the X pages the user opens, and sends the post to Anthropic with the user’s own key) and *Personally identifiable information* (only the email the user types to restore a lost Pro key, used once to find the purchase at Stripe, never stored).
- **Certify**: not sold to third parties · not used for purposes unrelated to the single purpose · not used for creditworthiness or lending.
- **Privacy policy URL**: https://syfer.fun/apps/privacy/#aurora
