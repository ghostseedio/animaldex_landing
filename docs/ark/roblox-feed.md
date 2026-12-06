# The Roblox feed (ROBLOX-SYNC, owner 12-06 "B & C")

Roblox keeps its own random wild NPCs (B) and also shows the REAL Ark animals among them (C): the same individuals, at the
same places, doing the same things as on the web Ark; steered ones move as their web player steers them, about 1.5 s
behind. The world engine stays the single source of truth; Roblox only displays. On Roblox an Ark animal shows its own
name only: never a capturer's username or photo (kids' privacy, Mild 9+).

## Where the poses come from (and why not from the engine VM)

The web page itself works out every non-steered animal's pose: the pure schedule code in `src/ark-scene`
(`placeAnimals` → groups → `spaceHomes` → `wireThreats` → `wireRecipes`, then `tripAt` / `poseOnTrip` per moment), from the
public snapshot (`/api/ark/voyage`), the same for every viewer. ark-control relays only steered animals ("no server NPC
world"), and the engine holds home discs, not poses. So the feed runs the page's schedule headless (`src/ark-feed/poses.ts`)
and lays ark-control's steered poses over it. **It never talks to the engine VM** (the 12-0x engine CPU incident).

Not (yet) laid over: the hunting layer's forays and acted-out meals, the liveliness pass (young at heel, rain), each viewer's
collision push and reactions. They move an animal by metres at most, except a hunt in progress.

## The process: `animaldex-ark-feed`

- The web image's third command: `node ark-control/dist/feed.mjs` (bundled by `ark-control/build.mjs` beside the live
  server; its own bundle, so ark-control's BUILD and restarts are unchanged).
- Its own container (`scripts/deploy-ark-feed.sh`): 127.0.0.1:8789, `--network host`, 700 MB no swap, 0.5 CPU at 1/8
  weight, `--oom-score-adj 900` (the kernel kills it before ark-control and the site), read-only root, logs 3 × 10 MB.
  Opt-in: nothing runs until `/opt/animaldex/shared/ark-feed.env` (0600) exists.
- A worker thread (`feed-worker.mts`) holds the schedule and works every whole second out **60 s ahead**, so a re-wire
  after arrivals (a cold pass over every animal's trips) never leaves the feed without a frame. Deaths drop out at once
  (no re-wire); arrivals re-wire at most every 10 minutes.
- Every 45 s it re-reads `/api/ark/voyage` on localhost (one more reader of a shared, ETag'd answer); every second
  ark-control's `/v1/steered` (localhost, behind ark-control's stats token; animal ids and poses only).
- If the page's wild island (`world_layout`) is not the feed's (`ARK_FEED_WORLD`, v3: the Roblox island is web v3 1:1),
  the feed answers 503 until they agree.

### Measured (MacBook M-series, 2026-12-06 snapshot: 1,034 wild animals, v3)

| | |
|---|---|
| start → first frame | ~20 s (module load + world sampler), first wiring 5–9 s, 60 s ahead after ~25 s |
| steady CPU | 45 ms per second (≈4.5 % of a core; expect ~10–15 % of an e2-medium shared vCPU) |
| re-wire (arrivals) | ~10–16 s of CPU, at most every 10 min, served from the frames already ahead |
| memory | worker live set ~350 MB; RSS 535–580 MB with the 360–420 MB old-gen cap (`ARK_FEED_WORKER_HEAP_MB`) |
| engine VM | none |

## `GET /live/v1/feed?since=<t>&roster=<v>`

Header `X-Ark-Feed-Key: <key>` (one of `ARK_FEED_KEYS`; else 404). nginx proxies `/live/v1/feed` to :8789.

```json
{"v":1, "t":1765012345.00, "w":"v3", "r":3, "k":0, "full":0,
 "a":[[i, x, y, z, yaw, clip, doing, speed, flags], ...],
 "gone":[i, ...],
 "roster":{"v":3, "id":[...], "slug":[...], "name":[...], "zone":[...], "sex":[...]}}
```

- `t`: the frame's moment (epoch seconds, whole); pass it back as `since` for a delta (rows changed since that frame, and
  `gone`). Frames are held 20 s; an older or unknown `since` gets a full frame (`full: 1`).
- `r`: the roster version. `roster` comes only when the asked `roster` is not current; a new version renumbers `i`, so its
  frame is always full.
- Rows: `i` roster index; x, y, z decimetres (web island frame: x east, y up, z south, island centre 0; Roblox studs =
  metres × 4/1.1, `World/Coords.luau`); yaw centiradians, 0 = +z; `clip` index into `FEED_CLIPS` (the schedule's beat or
  the steered clip), `doing` into `FEED_DOINGS`; speed dm/s; flags 1 moving, 2 aloft, 4 asleep, 8 steered.
- `k`: 1 when the engine's external-kill switch is on (below); 0: a caught Ark animal escapes.
- A still animal's row keeps its last text (moved < 2 dm, turned < 3 crad), so deltas carry only real changes.
- 503 `{code}`: `stale` (no frame in 5 s), `world` (island mismatch), `cap` (the month's byte cap). Roblox then holds
  its Ark animals and backs off.

Sizes (1,034 animals): full frame 36 KB (10 KB gzip), roster ~90 KB once per version, a 1 Hz delta ~3 KB (~100 changed
rows). Egress is metered separately from ark-control's (`ARK_FEED_EGRESS_CAP_USD`, default $10 a month at $0.19/GiB ≈
52 GiB ≈ 200 server-days of 1 Hz deltas); past it the feed answers 503 and Roblox shows only its own NPCs.

## `POST /live/v1/feed/kill` (behind the engine's switch, default OFF)

See "Kills" below.

## Kills

(Filled in with the kill path: docs/ark/roblox-feed.md §Kills.)

## Deploy and verify (coordinator)

1. Deploy the web image from a main that has this branch (CI builds `ark-control/dist/feed.mjs` with the rest).
2. `sudo bash install-nginx-ark-control.sh --dry-run`, then without `--dry-run` (adds the two `/live/v1/feed` locations).
3. Make a key: `openssl rand -base64 48 | tr -d '\n'`. Write `/opt/animaldex/shared/ark-feed.env` (0600):
   `ARK_FEED_KEYS=<key>`, `ARK_FEED_STEERED_TOKEN=<ark-control's ARK_CONTROL_STATS_TOKEN>`, `ARK_FEED_STATS_TOKEN=<new>`.
   Give the key to the owner for Roblox's Secrets store (never in chat logs or the repo).
4. `curl -fsSL $U/deploy-ark-feed.sh | sudo bash -s -- deploy <sha>`; it waits for `/health` ok.
5. Verify: `curl -s https://animaldex.app/live/v1/feed -H "X-Ark-Feed-Key: $KEY" | head -c 300` (a frame, `w` v3);
   without the key: 404. `deploy-ark-feed.sh status` shows memory (expect < 650 MB) and CPU. Pick a row, open
   `/ark?focus=<its id>` and check the animal is where the row says (x, z in metres) and doing it.
6. Cloudflare: if a WAF/bot rule challenges non-browser clients, add a skip rule for `/live/v1/feed*` (Roblox's servers
   are not browsers).
