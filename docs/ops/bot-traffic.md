# Robots on animaldex.app

**What holds since 29 December 2026.** Two wishes of the owner decide everything here:

- Real visitors come first.
- Search engines and AI readers are welcome and get their pages fast (pages, `.md`, `/data/*.json`, `llms.txt`, sitemaps).

So nothing here may shut out a robot that gives its name: **no Bot Fight Mode, no "Block AI bots", no challenge for the whole
site.** A robot can only be asked to wait, and a person never waits for one.

| Layer | What it does | Where |
| --- | --- | --- |
| Picture store | Drawings, resized page pictures and `/_next/static` lie on the server's disk. Asked for again, they cost the app nothing, also right after a release or while the app is away | `scripts/install-nginx-visitors-first.sh` |
| The line | A picture the store does not have waits in a line of its own. People stand at the front and are not counted. Whoever shows no sign of a person (no cookie, not on one of our pages) shares the back: 40 at once, then 25 a second (freshly resized: 4, then 2 a second), then `429` with `Retry-After` | the same |
| Break-in robots | Whoever asks for `/.env`, `/wp-login.php`, `/credentials.json` and the like gets a 404 from the web server. The app's "Page not found" costs as much as five to ten real pages, and up to 109 of these came in a minute | the same |
| Named robots | All together 20 pages at once, then 12 a second, 280 may wait. The busiest ten seconds of a normal day had 106 | the same |
| Releases | Nobody waits for one: the new version warms up beside the old one, visitors are only sent to a warm copy, and the copy that serves them gets the processor first. The first release done this way (29 December, 12:22): no errors, the slowest page 3.9 s; the two before it made people wait 42 s and 70 s | `scripts/deploy-selfhost.sh`, tested by `deploy-selfhost-test.yml` |
| Copies at Cloudflare | Pages for people who are not signed in, and one shared copy for all of Cloudflare's places | `scripts/edge-cache.sh on`; needs a key only the owner can make |
| Statistics | Robots are not counted as visitors | `src/lib/analytics-bot-gate.ts`, section 1 |

The numbers follow from what things cost the app (measured on the server): a page about 25 ms of processor, a drawing 4, a
freshly resized picture 190 on average, and there are two processors.

Installed on 29 December, 12:05 (Jakarta), and filled with every drawing right after. In the replayed wave 95 of
100 pages for people came within 6.3 s without it, within 0.3 s with an empty store and within 0.1 s with a filled one.

`X-Adx-Store: HIT` on a picture says that it came from the store. Undo: `sudo bash v.sh --undo` (see the script's head). The
test replays the wave below on a throw-away machine: `.github/workflows/nginx-visitors-first.yml`.

**Why limits for each address do not help.** On 29 December, 11:03:58 to 11:05:06 (Jakarta), 1,591 senders from 949 networks asked
for 2,388 things, 1,721 of them drawings (787 different ones). 1,433 of them sent a single request. They called themselves
Windows and Chrome, and named the home page as the page the picture stands on, though it shows no such picture. nginx ran out of
connections (768 for each worker, now 8,192) and the site was away for 40 seconds. The app itself still had time left.

**People's photos** (`/api/capture-images`, `/api/species-images`) are never stored anywhere: who may see one is decided each
time. They only stand in the line.

The rest of this page is from November 2026: the sign-in page as a target.

# Robots on the sign-in page (Nov 2026)

GA4 (30 days to 16 Nov 2026): 8,695 Direct sessions with one second of
engagement, 6,200 users from China and Singapore, `/account` (and `/id/account`)
the top landing page with no referrer. The signature, from the code:

- `/app/*` is protected: an anonymous hit is 307'd by `src/middleware.ts`
  (`redirectToAccount`) to `/account?next=/app/...`. A crawler that walks every
  link lands on `/account` with no Referer. `robots.txt` disallows `/app` but
  not `/account`, and `/account` is `Cache-Control: private, no-store`, so each
  hit is rendered on the origin.
- The sessions are "Direct" and one second long: a headless browser that loads
  the page (so GA fires) and leaves. The user agents in that bucket are
  headless/automation strings, empty strings, and Android WebView strings
  (`; wv)` in the UA) landing cold on `/account`.
- The sources are datacenter ranges in CN and SG (Alibaba, Tencent, Huawei
  Cloud, DigitalOcean SG, OVH SG), not residential ISPs.

Three layers, cheapest first.

## 1. In the code (done in this change set)

`src/lib/analytics-bot-gate.ts` + `src/components/analytics/google-analytics-loader.tsx`:
the GA tag is no longer loaded when, in the browser,

- `navigator.webdriver` is true (Selenium, Puppeteer, Playwright, ChromeDriver), or
- the user agent is empty, or
- the user agent names an automation tool or HTTP library (`HeadlessChrome`,
  `PhantomJS`, `Puppeteer`, `Playwright`, `Selenium`, `WebDriver`,
  `Chrome-Lighthouse`, `python-requests`, `aiohttp`, `Scrapy`, `curl/`, `Wget/`,
  `Go-http-client`, `okhttp`, `Java/`, `libwww-perl`, `Apache-HttpClient`,
  `node-fetch`, `undici`, `axios/`, or the standalone word `bot`/`crawler`/`spider`), or
- an Android WebView (`; wv)`) lands on `/account` or `/id/account` with an
  empty `document.referrer` and no Supabase session cookie.

Why this is conservative: every rule is something a real phone or desktop
browser never says about itself. There is no generic "bot" substring (it would
catch phone brands such as Cubot and the search engines GA already filters),
no geography, no ASN, no engagement heuristic. A person who opens the sign-in
page from one of our pages (Referer) or who already has a session is always
measured, and so is Chrome on Android (not a WebView). The test
`src/lib/analytics-bot-gate.test.ts` holds real iPhone, Android, desktop and
Cubot user agents as "always measured". The gate only decides whether GA
loads; it blocks nothing (that is the WAF's job below), and it cannot see
headless Chrome that spoofs a normal UA and hides `webdriver`, which is why the
network rules matter more.

## 2. Cloudflare WAF (for the founder to apply: Security → WAF → Custom rules)

Rule 1, "Challenge cold sign-in landings from datacenter countries" (action:
**Managed Challenge**):

```
(http.request.uri.path in {"/account" "/id/account" "/en/account"}
 and ip.geoip.country in {"CN" "SG" "HK"}
 and not http.referer contains "animaldex.app"
 and not http.cookie contains "-auth-token")
```

Rule 2, "Challenge automation user agents", **only for the sign-in page** (put
`http.request.uri.path in {"/account" "/id/account"} and` in front; for the whole
site it would shut out AI readers and, with `okhttp`, our own Android app; action:
**Managed Challenge**):

```
(http.user_agent eq ""
 or http.user_agent contains "HeadlessChrome"
 or http.user_agent contains "PhantomJS"
 or http.user_agent contains "python-requests"
 or http.user_agent contains "Go-http-client"
 or http.user_agent contains "okhttp"
 or http.user_agent contains "Scrapy"
 or http.user_agent contains "node-fetch"
 or http.user_agent contains "undici"
 or http.user_agent contains "axios/")
and not http.request.uri.path contains "/api/cron/"
and not http.request.uri.path contains "/api/webhooks/"
```

Rule 3, "Challenge WebView landings on sign-in" (action: **Managed Challenge**):

```
(http.request.uri.path in {"/account" "/id/account"}
 and http.user_agent contains "; wv)"
 and not http.referer contains "animaldex.app"
 and not http.cookie contains "-auth-token")
```

Rule 4, optional, datacenter ASNs on the sign-in page (action: Managed
Challenge). Fill the list from the WAF analytics "Top ASNs" for `/account`
over the last 7 days; the usual suspects are Alibaba 45102/37963, Tencent
132203/45090, Huawei Cloud 136907, DigitalOcean 14061, OVH 16276, Linode 63949,
Hetzner 24940:

```
(http.request.uri.path in {"/account" "/id/account"}
 and ip.geoip.asnum in {45102 37963 132203 45090 136907 14061 16276 63949 24940})
```

Also:

- Security → Bots → **Bot Fight Mode stays off** (and "Block AI bots" too): it
  challenges every robot it does not know, and the owner wants AI readers in.
- Security → Security rules → rate limiting. The Free plan has one such rule: per address, ten seconds long. **The one that is on
  turns real people away** (measured on 29 December 2026): after about 60 requests for pages or data within ten seconds, everything
  but stored pictures answers `429`, "error code: 1015", for ten seconds. One scroll through `/animals` takes 44, and behind one
  address there may be a school or a whole phone company. It should be 300. Of about 170 people in 29 hours it probably met a handful.
- Never challenge `/api/cron/*` (the VM timers hit 127.0.0.1:3001 directly, but
  keep the exclusion), `/api/webhooks/*` (Zernio, Resend) or the OAuth
  callbacks under `/api/admin/social/callback/*`.
- Watch the "Managed Challenge solved" rate in WAF analytics for a week. A
  solve rate near 0 means the rule can become Block; a solve rate above ~20%
  means it is catching people and should be narrowed.

## 3. nginx on the VM

The draft that stood here (`05-animaldex-bots.conf`) was never installed. What is
used: `scripts/install-nginx-visitors-first.sh`, see the top of this page.
The visitor's own address behind Cloudflare is restored by
`/etc/nginx/conf.d/cloudflare-realip.conf` on the server (since September 2026).

## 4. GA4 settings (Admin → Data streams → web → Configure tag settings)

Internal traffic (then Admin → Data settings → Data filters → set the
"Internal traffic" filter from Testing to **Active**):

- `traffic_type = internal`, IP equals: the production VM's external IP (the
  cron timers call 127.0.0.1, so they never reach GA, but the deploy warm-up
  curl does render pages), the founder's home/office IPs, and the GitHub
  Actions smoke test is UA-only so it needs no rule.
- A second internal rule for the Claude Chrome extension / local dev
  (`localhost` never reaches the prod property, but a `*.ngrok*` host does if
  one is ever used).

Unwanted referrals (Configure tag settings → List unwanted referrals), so an
OAuth or checkout round-trip does not start a new "referral" session:

- `accounts.google.com`
- `appleid.apple.com`
- `*.supabase.co`
- `*.paddle.com` and `checkout.paddle.com` (and `sandbox-*` while sandbox billing is on)
- `animaldex.app` and `www.animaldex.app` (self-referrals from the legacy `/en` redirects)
- `m.facebook.com`, `l.facebook.com`, `lm.facebook.com` only if FB login is ever added (not today)

Data filters → Developer traffic: Active (the dev server sets `debug_mode`
when `NEXT_PUBLIC_GA_DEBUG` is on; if it does not, skip this).

Reporting hygiene for the next comparison:

- Explore → segment "Country not in (CN, SG, HK) and Session default channel
  group != Direct with engagement time < 2 s" to read the real numbers until
  the WAF rules bite.
- Admin → Reporting identity: keep "Blended"; bot sessions have no user ID
  and inflate "Observed" users most.
- Admin → Data settings → Data collection → Granular location and device data
  collection: leave on; it is what showed the problem.

## What to expect

GA4's own known-bot filtering (IAB list) is already on by default and did not
catch this traffic, because it looks like a real browser. The client gate
removes the honest headless strings and the WebView landings (the WebView ones
are the bulk of the one-second `/account` sessions); the Cloudflare challenge
stops the rest at the edge and takes the origin renders off the VM. Numbers to
re-check a week after the rules: Direct sessions with <2 s engagement, users by
country, `/account` as landing page share, and the VM's `/account` request
rate in the nginx access log.
