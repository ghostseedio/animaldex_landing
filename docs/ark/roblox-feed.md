# The Roblox feed (ROBLOX-SYNC, owner 12-06 "B & C")

Roblox keeps its own random wild NPCs (B) and also shows the REAL Ark animals among them (C): the same individuals, at the
same places, doing the same things as on the web Ark; steered ones move as their web player steers them, about 1.5 s
behind. The world engine stays the single source of truth; Roblox only displays. On Roblox an Ark animal shows its own
name only: never a capturer's username or photo (kids' privacy, Mild 9+).

**The town too (owner 12-06):** the town's real animals (zoo residents in their enclosures, pets at their households,
farm livestock, the town's own wildlife) at their web places. On Roblox the zoo, the houses and the farms show only these
(no random fill; empty enclosures stay empty), and they are protected: never prey, never asked of the engine.

## Where the poses come from (and why not from the engine VM)

The web page itself works out every non-steered animal's pose: the pure schedule code in `src/ark-scene`
(`placeAnimals` → groups → `spaceHomes` → `wireThreats` → `wireRecipes`, then `tripAt` / `poseOnTrip` per moment), from the
public snapshot (`/api/ark/voyage`), the same for every viewer. ark-control relays only steered animals ("no server NPC
world"), and the engine holds home discs, not poses. So the feed runs the page's schedule headless (`src/ark-feed/poses.ts`)
and lays ark-control's steered poses over it. **It never talks to the engine VM** (the 12-0x engine CPU incident).

Not (yet) laid over: the hunting layer's forays and acted-out meals, the liveliness pass (young at heel, rain), each viewer's
collision push and reactions. They move an animal by metres at most, except a hunt in progress.

**The town** (`src/ark-feed/town.ts`): the page's own town scene (`islands/scene.ts` loadTownScene, headless at the low
tier: its placement, schedule world, pens, enclosures, tanks, rooms, the primate house's frames) and the page's pose order
for a town animal: a tank's swim (`tankPose`), a room indoors (`roomPose`), the primate house's climbing frames
(`zooSwing`), else its schedule (the page's makeSched for a kept animal: range, pen keep, flight room, bed, mates, the
feeding station at feeding times) bounded by its pen or enclosure (`bound`), else still at its place, bounded (a hen into
her house at night). Positions in the WORLD frame (town-local + `townWorldOrigin()`, v3 (898, −372)), as the page draws
them; ark-control's town room relays in the local frame, so the feed adds the origin to its steered poses. Not carried
over (rare, visual): a micro animal's murmuration or swarm, a bee's hive trips, riders on hosts.

## The process: `animaldex-ark-feed`

- The web image's third command: `node ark-control/dist/feed.mjs` (bundled by `ark-control/build.mjs` beside the live
  server; its own bundle, so ark-control's BUILD and restarts are unchanged).
- Its own container (`scripts/deploy-ark-feed.sh`): 127.0.0.1:8789, `--network host`, 1.4 GB no swap (`ARK_FEED_MEMORY`), 0.5 CPU at 1/8
  weight, `--oom-score-adj 900` (the kernel kills it before ark-control and the site), read-only root, logs 3 × 10 MB.
  Opt-in: nothing runs until `/opt/animaldex/shared/ark-feed.env` (0600) exists.
- A worker thread (`feed-worker.mts`) holds the schedule and works every whole second out **60 s ahead**, so a re-wire
  after arrivals (a cold pass over every animal's trips) never leaves the feed without a frame. Deaths drop out at once
  (no re-wire); arrivals re-wire at most every 10 minutes.
- Every 45 s it re-reads `/api/ark/voyage` on localhost (one more reader of a shared, ETag'd answer); every second
  ark-control's `/v1/steered` (localhost, behind ark-control's stats token; animal ids and poses only).
- If the page's wild island (`world_layout`) is not the feed's (`ARK_FEED_WORLD`, v3: the Roblox island is web v3 1:1),
  the feed answers 503 until they agree.

### Measured (MacBook M-series, the 2026-12-06 snapshot, v3)

| | wild island only (`ARK_FEED_TOWN=0`) | with the town (default) |
|---|---|---|
| animals | 1,034 | 2,464 (town 1,430: wildlife 1,022, pets 201, zoo 185 in 41 enclosures, farm 22) |
| start → first frame | ~20 s | ~40 s (the town's scene ~10 s, its first cold frame ~9 s) |
| steady CPU | 45 ms per second | 96 ms per second (≈10 % of a core; expect ~20–25 % of an e2-medium shared vCPU) |
| re-wire (arrivals) | ~10–16 s of CPU | ~30 s of CPU, at most every 10 min, served from the frames already ahead |
| memory (RSS) | 535–580 MB (old-gen cap 420 MB) | ~1.1 GB (old-gen cap 900 MB, `ARK_FEED_WORKER_HEAP_MB`) |
| engine VM | none | none (the kill path: below) |

## `GET /live/v1/feed?since=<t>&roster=<v>[&island=wild|town]`

Header `X-Ark-Feed-Key: <key>` (one of `ARK_FEED_KEYS`; else 404). nginx proxies `/live/v1/feed` to :8789.

```json
{"v":1, "t":1765012345.00, "w":"v3", "r":3, "k":0, "full":0,
 "a":[[i, x, y, z, yaw, clip, doing, speed, flags], ...],
 "gone":[i, ...],
 "roster":{"v":3, "id":[...], "slug":[...], "name":[...], "zone":[...], "sex":[...], "home":[...]}}
```

- `home` (per roster entry): `""` on the wild island; a town animal's `"zoo:<enclosure id>"` (the web's own enclosure id,
  as `World.getTownEnclosures()` has it on Roblox), `"pet"`, `"farm"` or `"town"` (its own wildlife). Every town animal is
  protected on Roblox.

- `island` (optional): only that island's rows (by the roster's `home`: `""` wild, else town); the body then says
  `"i":"wild"|"town"`, and its `full` frame and `gone` speak only of that island. The roster is always whole (indices
  are the same for every island). Absent: every island. Roblox asks only for the islands its players are on.
- `age` (per roster entry; coordinator 12-06): `[born Ark day, grow days, birth scale]` for an animal born aboard, null for
  one that came aboard grown; `clock`: `[t0, daySeconds]`, the voyage's Ark day 0 (epoch s) and an Ark day's length
  (~3,314 s). A reader's age at a frame's `t`: `ageDays = (t - t0) / daySeconds - born`; growth `1 - (1 - f)^2` with
  `f = clamp(ageDays / growDays)`, drawn scale `birth + (1 - birth) * growth` (the web's `ark-age.ts` ageOf, via
  `growPlan` / `growthAt`). Nothing per frame: an Ark day is ~55 minutes, so ages are worked out, never sent.
  12-06: 1,199 of 2,464 born aboard, 655 still growing; the column is ~23 KB raw (~2.4 KB gzip) once per roster version.
- `t`: the frame's moment (epoch seconds, whole); pass it back as `since` for a delta (rows changed since that frame, and
  `gone`). Frames are held 20 s; an older or unknown `since` gets a full frame (`full: 1`).
- `r`: the roster version. `roster` comes only when the asked `roster` is not current; a new version renumbers `i`, so its
  frame is always full.
- Rows: `i` roster index; x, y, z decimetres (the web's world frame: the wild island's, its centre 0, the town at its
  origin; x east, y up, z south; Roblox studs =
  metres × 4/1.1, `World/Coords.luau`); yaw centiradians, 0 = +z; `clip` index into `FEED_CLIPS` (the schedule's beat or
  the steered clip), `doing` into `FEED_DOINGS`; speed dm/s; flags 1 moving, 2 aloft, 4 asleep, 8 steered.
- `k`: 1 when the engine's external-kill switch is on (below); 0: a caught Ark animal escapes.
- A still animal's row keeps its last text (moved < 2 dm, turned < 3 crad), so deltas carry only real changes.
- 503 `{code}`: `stale` (no frame in 5 s), `world` (island mismatch), `cap` (the month's byte cap). Roblox then holds
  its Ark animals and backs off.

Sizes, wild island only (1,034 animals): full frame 36 KB (10 KB gzip), roster ~90 KB once per version, a 1 Hz delta
~3 KB (~100 changed rows). **With the town** (2,464): full frame with roster 326 KB (99 KB gzip; the roster 244 KB of it,
once per version), a 1 Hz delta 13–21 KB (5–8 KB gzip; 370–630 changed rows: the town's 1,022 wild animals are busy).
Egress is metered separately from ark-control's (`ARK_FEED_EGRESS_CAP_USD`, default $10 a month at $0.19/GiB ≈ 52 GiB).
With the town that is ~0.5 GiB a day per Roblox server polling non-stop (gzip), ≈ 100 server-days a month; past the cap
the feed answers 503 and Roblox shows only its own NPCs. Raise the cap with the player count (each always-on server ≈
$3 a month). The per-island query cuts it where nobody is in the town.

Measured per island (gzip; 2026-12-06 snapshot; the roster 244 KB / ~73 KB gzip comes once per version either way):

| `island` | rows | full frame (no roster) | 1 Hz delta | a day per server (deltas + a full frame a minute) |
|---|---|---|---|---|
| (all) | 2,464 | 81 KB (26 KB gz) | 12–13 KB (4.7–4.9 KB gz) | ~0.42 GiB (≈ $2.40 a month) |
| `wild` | 1,034 | 32 KB (10 KB gz) | ~3 KB (1.3–1.4 KB gz) | ~0.12 GiB (≈ $0.70 a month) |
| `town` | 1,430 | 49 KB (16 KB gz) | 9–14 KB (3.5–5 KB gz) | ~0.34 GiB (≈ $1.90 a month) |

## `POST /live/v1/feed/kill` (behind the engine's switch, default OFF)

Header `X-Ark-Feed-Key` (else 404). Body (≤ 4 KB) from a Roblox server whose player, a real predator
(`Species.isRealPredator`), caught a real Ark animal by the game's rules:
`{"v":1, "animalId", "hunter": "<species slug>", "x", "z" (metres, world frame), "at": <server ms>, "place", "job"}`.
Answers `{ok: true, result: "caught" | "escaped"}` or `{ok: false, code}`: `off` (no engine-live, or `k` is 0), `stale`,
`not_here` (not in the frame), `protected` (a town animal), `steered`, `out_of_reach` (more than 12 m from where the feed had
it over the 6 s before `at`), `rate` (one per Roblox server per 2 min, 20 a minute in all), `bad_request`, or engine-live's
refusal (`not_here`, `cap_reached`, `not_now`).

## Kills

The full path and its rules: AnimalDex app repo `docs/ark/external-kills.md`. The feed's part: the checks above, then a
signed (HMAC v1, as ark-control signs) `POST engine-live /v1/external-kill` with the feed's own position of the animal and
the steered ids; engine-live decides (its gates, its draw, the daily cap under the voyage lock) and the tick kills it.
`k` in every frame is engine-live's `/v1/external-status` (`on` and today's room under the cap), read every 30 s: two
small requests a minute to the engine VM, and one per claimed catch. Without `ARK_ENGINE_LIVE_URL` the feed never asks and
`k` stays 0.

## Deploy and verify (coordinator)

1. Deploy the web image from a main that has this branch (CI builds `ark-control/dist/feed.mjs` with the rest).
2. `sudo bash install-nginx-ark-control.sh --dry-run`, then without `--dry-run` (adds the two `/live/v1/feed` locations).
3. Make a key: `openssl rand -base64 48 | tr -d '\n'`. Write `/opt/animaldex/shared/ark-feed.env` (0600):
   `ARK_FEED_KEYS=<key>`, `ARK_FEED_STEERED_TOKEN=<ark-control's ARK_CONTROL_STATS_TOKEN>`, `ARK_FEED_STATS_TOKEN=<new>`,
   and for the kill path `ARK_ENGINE_LIVE_URL`, `ARK_ENGINE_LIVE_KEY`, `ARK_ENGINE_LIVE_KEY_ID` copied from ark-control's env
   (until engine-live has `/v1/external-status`, the feed logs a 404 every 30 s and keeps `k` 0: harmless).
   Give the key to the owner for Roblox's Secrets store (never in chat logs or the repo).
4. `curl -fsSL $U/deploy-ark-feed.sh | sudo bash -s -- deploy <sha>`; it waits for `/health` ok.
5. Verify: `curl -s https://animaldex.app/live/v1/feed -H "X-Ark-Feed-Key: $KEY" | head -c 300` (a frame, `w` v3);
   without the key: 404. `deploy-ark-feed.sh status` shows memory (expect ~1.1 GB with the town, < 650 MB with
   `ARK_FEED_TOWN=0`) and CPU. Pick a row, open `/ark?focus=<its id>` and check the animal is where the row says (x, z in
   metres) and doing it; one zoo row (`home` "zoo:…") the same way in the town.
6. Cloudflare: if a WAF/bot rule challenges non-browser clients, add a skip rule for `/live/v1/feed*` (Roblox's servers
   are not browsers).

### On its own VM (coordinator decision 12-06)

The same container on a small separate VM (e2-small, Seoul, same zone as the web VM). The public route stays on the web
VM's nginx, which proxies `/live/v1/feed*` to the feed VM's internal IP. The feed reads the snapshot and the steered
animals back through one internal nginx listener on the web VM, which only that VM may use:
- `install-nginx-ark-control.sh` with `ARK_FEED_ORIGIN=<feed VM IP>:8789 ARK_FEED_INTERNAL_LISTEN=<web VM IP>:8786`;
- `deploy-ark-feed.sh` with `ARK_FEED_UPSTREAM=http://<web VM IP>:8786`. It listens on the VM's internal IP and may
  use 1.5 CPU and 1500m there.

The full runbook (machine, cost, firewall, env, deploy, verify, rollback) is AnimalDex-work `roblox-sync/VM-PLAN.md`.
