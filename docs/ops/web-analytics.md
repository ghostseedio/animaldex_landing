# Web analytics: what is measured, where, and the owner's GA4 steps (Dec 2026)

## What fires

| Event | When | Where in the code |
|---|---|---|
| `page_view` | each page, once the visit passes the bot gate (a cold direct landing: from its first tap, key, pointer move or scroll) | `components/analytics/google-analytics-loader.tsx`, `lib/analytics-bot-gate.ts` |
| `sign_up` (`method`: google, apple, email_link) | the sign-in callback made a brand-new account (under 30 minutes old) | `app/auth/callback`, `app/auth/confirm` → cookie `adx_auth_evt` → `components/analytics/auth-event-reporter.tsx` |
| `login` (`method`: google, apple, email_link, password) | any other sign-in | same, and `app/api/auth/login` |
| `begin_checkout` (`value`, `currency`, `items`: `credits_*`, `pro_*`, or `guide`) | Paddle's overlay finished loading (credits, Pro) or opened (a Wildlife Guide) | `lib/web-checkout-client.ts`, `components/wildlife-guides/guide-buyer-sections.tsx` |
| `purchase` (`transaction_id` = our purchase row id, `value`, `currency`, `items`) | credits and Pro: the billing return page once the Paddle webhook has added the purchase (never on the browser's word); a Wildlife Guide: Paddle's `checkout.completed` | `app/[locale]/(authenticated)/app/billing/return/page.tsx`, `guide-buyer-sections.tsx` |
| `store_link_clicked` (`platform`: ios/android, `placement`, `ui_source`, `page_path`, `button`) | any store button; also the phone strip on content pages (`placement=page_strip`) | `components/store/store-link.tsx`, `_components/page-app-prompt.tsx` |

No event carries an email, a name or a user id.

`source`, `medium` and `campaign` are never sent as event parameters (GA4 reads them as traffic attribution): they go out as `ui_source`, `ui_medium`, `ui_campaign`.

## Our own funnel table

`public.web_funnel_events` (landing migration 20261104180000): `hero_view` (the home page was shown), `demo_start`, `demo_reply`, `second_message`, `share_take`, `signup`, `store_click`, `store_click_ask_limit`. It stopped on 2026-11-13: every step waited for a hero A/B assignment and the home redesign (e80f2d152, Nov 12) removed the component that drew it. The browser now makes the visitor id itself on the first step (`lib/web-funnel-client.ts`, `ensureFunnelIdentity`) under variant `b` (the only hero), and the home page sends `hero_view` from `campaign-attribution.tsx`.

## The smart link `/get`

`https://animaldex.app/get/<source>[/<medium>]` (`lib/get-link.ts`, `app/get/[[...link]]/route.ts`). iPhone and iPad → App Store (`ct=<source>_<medium>`), Android → Google Play (install referrer `utm_source=<source>&utm_medium=<medium>&utm_campaign=get&utm_content=get_link`), anything else → `/?utm_source=…&utm_medium=…&utm_campaign=…#download`. `?utm_source`, `?utm_medium` and `?utm_campaign` override the path. A phone visit is stored in `web_funnel_events` as `store_click` with path `/get/<source>/<medium>` (campaign as `?c=` when it is not `get`). Link-preview crawlers and bots are redirected, never counted. `robots.txt` disallows it.

Optional, for GA4 to see these phone redirects too: create a Measurement Protocol API secret (GA4 Admin → Data streams → the web stream → Measurement Protocol API secrets → Create) and put `GA_MP_API_SECRET=<secret>` in `/opt/animaldex/shared/app.env`, then redeploy. The route then sends `store_link_clicked` (`platform`, `placement=get_link`, `ui_source`, `ui_medium`, `ui_campaign`) from the server. Without the secret nothing is sent and nothing breaks.

Bio links: TikTok `https://animaldex.app/get/tiktok/bio`, Instagram `https://animaldex.app/get/instagram/bio`, YouTube `https://animaldex.app/get/youtube/bio`. In a caption or description: `https://animaldex.app/get/<platform>`.

## GA4 admin steps for the owner (clicks)

1. **Key events.** analytics.google.com → Admin (gear, bottom left) → Property "AnimalDex Website" → *Data display* → **Events**. Events appear in this list 24 to 48 hours after they first fire. For each of `sign_up`, `login`, `begin_checkout`, `purchase` and `store_link_clicked`, switch **Mark as key event** on. (Older UI: *Admin → Key events → New key event → type the event name*.)
2. **Make `platform`, `placement`, `method`, `ui_source` usable in reports.** Admin → *Data display* → **Custom definitions** → **Create custom dimension** → scope **Event**, once each: `platform`, `placement`, `method`, `ui_source`, `page_path`.
3. **Internal and unwanted traffic.** Admin → *Data collection and modification* → **Data streams** → the web stream → **Configure tag settings** → **Show more** → **Define internal traffic** (add your own IP or office range) → then Admin → **Data filters** → the "Internal Traffic" filter: switch it from *Testing* to **Active**. For the bots, the same page has **List unwanted referrals** (add a domain that sends fake referral sessions). Data-centre traffic by country or city cannot be removed from GA4 itself: use the Cloudflare rules in `docs/ops/bot-traffic.md`, and in reports add a comparison for *Session default channel group ≠ Direct* or filter on *Engaged sessions > 0*.
4. **Check the events arrive.** Reports → **Realtime** shows events of the last 30 minutes (Event count by event name). DebugView (Admin → Data display → DebugView) needs the Chrome extension "Google Analytics Debugger" switched on in the browser you test with.
5. **Reading it.** Reports → *Engagement* → **Events** → `store_link_clicked` → add the secondary dimension *Page path and screen class*; or Explore → Free form with *Event name*, *Page path*, *Custom: placement* and the metric *Event count*.
