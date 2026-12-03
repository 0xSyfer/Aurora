# Aurora: Chrome Web Store listing

Paste each field into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole). The images are in this
folder (`npm run store` in syfer-pay renders them again; `npm run listings` rewrites this file).

## Package
- Upload: `syfer-pay/release/aurora-1.5.0.zip` (`npm run pack` in syfer-pay)

## Store listing
- **Name** (from the manifest): Aurora: your X agent
- **Summary** (from the manifest, read-only in the dashboard): Your X agent: AI replies in your voice, plus likes, follows and reposts on autopilot. You bring the AI key.
- **Category**: Lifestyle › Social Networking
- **Language**: English
- **Icon**: icon-128.png
- **Screenshots** (1280×800): screenshot-1.png, screenshot-2.png, screenshot-3.png
- **Small promo tile** (440×280): promo-small.png
- **Marquee promo tile** (1400×560): promo-marquee.png
- **Homepage URL**: https://syfer.fun/aurora/
- **Official URL**: syfer.fun, once the site is verified in Google Search Console (optional: leave it empty until then)
- **Mature content**: No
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
Want every Syfer app? Fusion unlocks Pro in Aurora, Flock and Snip, plus Sniff and Pyre as they arrive: $24/month or $199 once.

PRIVATE BY DESIGN
• No X password, ever
• Your own AI key: about $0.40 per 1,000 replies
• Stops by itself when X warns
• No account, no analytics, no ads, no trackers.

More: https://syfer.fun/aurora/
Privacy: https://syfer.fun/apps/privacy/#aurora

Not affiliated with X Corp.
```

## Privacy (the dashboard's Privacy tab, in its order)

**Single purpose description**
```
Aurora writes and posts replies on X in the user’s own voice, and likes, follows and reposts for them, in the user’s X tab.
```

**storage justification**
```
Saves the settings, lists and results on the user’s computer, and the Pro license key if they buy one.
```

**Host permission justification**
```
x.com: The extension works on X: it reads the pages the user opens and acts in their own logged-in X tab. twitter.com: Same as x.com, for users still on the twitter.com address. pbs.twimg.com: Loads the pictures in a post (up to two) so the AI can understand it before replying. api.anthropic.com: Sends the post to Claude, with the user’s own API key, to write the reply.
```

**Data usage**: tick these boxes, and only these:
- **Personally identifiable information**: only the email the user types to restore a lost Pro key, sent once to Syfer Pay to find the purchase at Stripe, never stored.
- **Financial and payment information**: only the Stripe receipt number typed with that email, for the same lookup. Payment itself happens on Stripe’s page, never in the extension.
- **Authentication information**: the user’s own Anthropic API key, kept in Chrome’s storage on their computer and sent only to api.anthropic.com to write replies.
- **Website content**: the extension reads the X pages the user opens, and sends a post (text, up to two pictures, author info) to Anthropic with the user’s own key to write the reply.

Leave the others empty: health, personal communications, location, web history, user activity.

**Certifications**: tick all three (not sold or transferred to third parties · not used for anything unrelated to the single purpose · not used for creditworthiness or lending).

**Privacy policy URL**
```
https://syfer.fun/apps/privacy/#aurora
```

If the dashboard asks about remote code: No, the extension runs only the code in its package.
