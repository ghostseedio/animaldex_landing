# The Ark's live server (`ark-control`): runbook

Player control's server: one room per island (wild, town) at 10 Hz. It relays poses, checks movement against the baked
atlases and keeps every lock through M1's three calls as the `ark_live` LOGIN role. It decides nothing: engine-live, on
the engine VM, decides every act. Code: `ark-control/` (server, transport, store, config), `src/ark-control/` (the rooms).
Rule book: `docs/ark/player-control-v2.md`; contract: `docs/ark/player-control-contract.md`. Lane PC-HOSTING (decisions
561–562 in `DECISIONS-pc-hosting.md`).

**Nothing here is deployed.** Every step below is the owner's or the coordinator's, in this order.

## What runs where

| Piece | Where | How |
|---|---|---|
| `animaldex-app` (the site) | web VM `animaldex-production`, 127.0.0.1:3001 | `scripts/deploy-selfhost.sh <sha>` |
| `animaldex-ark-control` (this server) | the same VM, `--network host`, 127.0.0.1:8787 | `scripts/deploy-ark-control.sh deploy <sha>`; the SAME image, second command `node ark-control/dist/server.mjs` |
| nginx `/live/v1/live`, `/live/health` | the same VM | `scripts/install-nginx-ark-control.sh` (once) |
| watchdog + stats | the same VM, `ark-control-healthcheck.timer` | `scripts/install-ark-control-healthcheck.sh <sha>` (once) |
| engine-live | engine VM `animaldex-engine`, its internal IP:8790 | the app repo's `scripts/ark/engine-runner/vm-setup.sh install-live` |
| M1 + M2 + hygiene | the database | 0d, `db-migrate.sh apply`, in that order |

The image (Dockerfile stage `ark-control-build`) carries the server bundle, both islands' atlases (wild = world v2, town =
the launch set), `ark-control/STAMP` (the web's Ark code version, `public/ark/ark-version.txt`; /health says it) and
`ark-control/BUILD` (12 hex over the bundle and atlases). The runner refuses to build if the stamp is not the web's version.
CI's "Smoke-test ark-control" boots it with a production configuration and the deploy script's limits.

## Before the first deploy (once)

1. **The database (0d):** M1, then M2, then the hygiene. `player_control` stays **off**. Then, out of band (M1's header):
   the vault secret `ark_live_ticket_key` (32 random bytes, base64), `ALTER ROLE ark_live PASSWORD '...'` (typed into
   the SQL editor, never saved in a file), and the pooler tenant for `ark_live`.
2. **Secrets on the web VM**, all in `/opt/animaldex/shared/ark-control.env`, owner root, **mode 0600** (the deploy script
   refuses any other mode), `KEY=value` lines, no quotes:
   - `ARK_CONTROL_DATABASE_URL=postgres://ark_live.<project ref>:<the LOGIN role's password>@<pooler host>:6543/postgres`
   - `ARK_CONTROL_DATABASE_CA=/run/ark-control/ca.pem` (the script mounts the CA file there, read-only)
   - `ARK_LIVE_TICKET_KEY=<the vault's ark_live_ticket_key>`
   - `ARK_ENGINE_LIVE_URL=http://<engine VM internal IP>:8790` and `ARK_ENGINE_LIVE_KEY=<engine-live's HMAC key>` (and
     `ARK_ENGINE_LIVE_KEY_ID` if engine-live names one)
   - `ARK_CONTROL_TRUST_REAL_IP=0` until nginx restores the real address (step 5 says which), then `1`
   - `ARK_CONTROL_STATS_TOKEN=<24+ random characters>` (the watchdog reads it for /stats)
   - optional: `ARK_CONTROL_WATCHER_HZ=5` (halves egress; owner decision (a)), `ARK_CONTROL_EGRESS_CAP_USD` (25).
   - optional, Animal Bond: `ARK_CONTROL_AUTOPILOT=1` lets each room claim and walk physical-goal intents
     (`ark_live_autopilot_claim_v1`, bond-db 20270129140000). Even then nothing runs until app_feature_flags
     `ark_intent_autopilot` is on. Unset is today's server, frame for frame (`src/lib/ark-autopilot-off.test.ts`).
   - optional, Orders: `ARK_CONTROL_ORDERS=1` lets each room claim the orders the chat judged and act each out as an
     autopilot session (`ark_live_order_claim_v1`, orders-db; `src/ark-control/order-plans.ts`). Even then nothing runs
     until app_feature_flags `ark_orders` is on (and only for users `ark_orders_allowed` lets in). Unset is today's
     server, frame for frame (the same off test).
   - `ARK_WORLD=v3` and `ARK_TOWN_LAYOUT=v3` while voyage_config.world_layout is 'v3' (live since 2026-12-02): the server
     then loads `atlas-<island>-v3.bin` (baked in the image beside v2's). Without them it judges walking on the v2 terrain.
   - Never set `ARK_CONTROL_HOST`, `_PORT` or `_METER_FILE` here: the script sets them (and refuses a file that does).

   The engine-live HMAC key goes VM to VM, never through a terminal or a laptop file:

   ```sh
   gcloud compute ssh animaldex-engine --zone asia-northeast3-c -- sudo cat /etc/ark-engine/live.env \
     | grep '^ARK_ENGINE_LIVE_KEY=' \
     | gcloud compute ssh animaldex-production --zone asia-northeast3-c -- \
       'sudo sh -c "umask 077; cat >> /opt/animaldex/shared/ark-control.env"'
   ```

   (`vm-setup.sh install-live` writes the key as `ARK_ENGINE_LIVE_KEY=<base64>`, the name ark-control reads.)
   The other secrets are typed into the file with `sudo -e`, so they never reach shell history.
3. **The pooler's CA** (public, not a secret): Supabase dashboard → Database → SSL → download the certificate, then
   `/opt/animaldex/shared/ark-control-ca.pem`, mode 0644.
4. **GCP firewall** (the coordinator), so the web VM reaches engine-live and nothing else does:

   ```sh
   WEB_IP=$(gcloud compute instances describe animaldex-production --zone asia-northeast3-c \
     --format='value(networkInterfaces[0].networkIP)')
   gcloud compute instances add-tags animaldex-engine --zone asia-northeast3-c --tags ark-engine-live
   gcloud compute firewall-rules create allow-ark-engine-live --network default --direction INGRESS \
     --action ALLOW --rules tcp:8790 --source-ranges "${WEB_IP}/32" --target-tags ark-engine-live
   ```

   Check from the web VM: `curl -sS http://<engine internal IP>:8790/health` answers; from anywhere else it times out.
5. **nginx:** `sudo bash install-nginx-ark-control.sh --dry-run` (read the diff), then without `--dry-run`. It prints
   whether nginx restores the real address from `CF-Connecting-IP`. If yes, the per-address limits are on (12 sockets,
   30 upgrades a minute) and `ARK_CONTROL_TRUST_REAL_IP=1`. If no, there are no limits and the value is `0`. Re-run it
   after the real-IP block lands (docs/ops/bot-traffic.md §3) and switch the value to `1`.
   Undo: `sudo bash install-nginx-ark-control.sh --undo` (back to before the first install, byte for byte).
6. **Cloudflare:**
   - Network → WebSockets: on (the default).
   - Caching: a Cache Rule "bypass cache" for URI path starts with `/live/`. /health also sends `Cache-Control: no-store`.
   - Security: no managed challenge, JS challenge or Bot Fight Mode challenge may apply to `/live/*`. A challenged upgrade
     fails silently, and the page shows "can't connect". Add a WAF custom rule "Skip" for `/live/` where the plan
     allows it; otherwise check that an upgrade from a real browser connects.
   - A rate limiting rule as the outer fence: path equals `/live/v1/live`, 20 requests per 10 s per IP, then block for
     10 s. The server's own limits sit behind it (3 starts a minute, 300 sockets, 12 per address).
7. **The watchdog:** `sudo bash install-ark-control-healthcheck.sh <sha>`. Every minute it writes `/stats` to
   `/var/log/ark-control/stats.jsonl`. Two failed `/health` probes, 20 s apart, restart `animaldex-ark-control`
   **only**. It never creates the container, so a deliberate `stop` stays stopped.
8. **An outside probe** (an uptime monitor) of `https://animaldex.app/live/health`: 200 and `"ok":true`.

## Deploy

The image must exist: the web deploy of the same sha built it ("Build self-host Docker image" on main).

```sh
U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/<sha>/scripts/deploy-ark-control.sh
gcloud compute ssh animaldex-production --zone asia-northeast3-c --command "curl -fsSL $U | sudo bash -s -- deploy <sha> --dry-run"
gcloud compute ssh animaldex-production --zone asia-northeast3-c --command "curl -fsSL $U | sudo bash -s -- deploy <sha>"
```

What it does:
1. It refuses while a web deploy runs (`animaldex-next` exists) or another run of itself holds the lock.
2. It boots the new image as `animaldex-ark-control-next` on 127.0.0.1:**8788**, with a copy of the byte meter. It needs
   `/health` ok, with the image's stamp, and `available` (the pooler and engine-live answered). If it is up but not
   available it refuses; `ARK_CONTROL_ALLOW_UNAVAILABLE=1` overrides.
3. It runs `docker stop -t 30` on the old container. Its SIGTERM ends every session through `ark_live_end_v1`, each
   after a closing beat, so every rest is the exact kept pose with its facing (decisions 555, 561).
4. It starts the new one on 127.0.0.1:8787 with `--memory 512m --memory-swap 512m --cpus 0.5 --cpu-shares 256
   --oom-score-adj 500 --read-only` (tmpfs /tmp, the meter's directory `/var/lib/ark-control` the one writable mount,
   no capabilities), logs 3 × 20 MB, and V8's heap at 384 MB.
5. If it isn't healthy within 60 s, the old image runs again.

Players see their session end ("the server restarted") and can steer again at once.

**Every web deploy (the coordinator's `deploy-main.sh`):** after the web swap, add this line. It deploys only when the
image's live server changed (`ark-control/BUILD`: the bundle, which carries the Ark code version, or an atlas). A
web-only change restarts nothing. It does nothing on a VM without the env file, or when the container was stopped on
purpose.

```sh
gcloud compute ssh animaldex-production --zone asia-northeast3-c --command "U=https://raw.githubusercontent.com/ghostseedio/animaldex_landing/main/scripts/deploy-ark-control.sh; curl -fsSL \$U | sudo bash -s -- if-changed $M" 2>&1 | grep -E 'ark-control:' | tail -4
```

## Rollback, in order

1. `player_control` → `false` in `voyage_config` (0d). The RPCs refuse, the next heartbeat ends every session, and locks
   lapse in 30 s. Never delete the key (decision 555).
2. `deploy-ark-control.sh stop`: every session ends, and the container is removed. The watchdog leaves it alone.
3. `install-nginx-ark-control.sh --undo`.
4. `deploy-ark-control.sh rollback`: the image before the current one (`/opt/animaldex/shared/ark-control.deploy`).
5. The SQL rollbacks (0d): hygiene, M2, M1, each refusing while a switch is on.

## Watching it

- `deploy-ark-control.sh status`: the container, its build and stamp, and /health.
- `/var/log/ark-control/stats.jsonl`: per minute, CPU, RSS, sockets, rooms, tick lateness, bytes, the meter, and the
  store's and engine's counters. `/var/log/ark-control/healthcheck.log`; `incidents/<time>/` before each restart.
- `docker stats animaldex-ark-control animaldex-app --no-stream`.

## Memory and CPU on the web VM (e2-medium: 2 shared vCPU, 1 sustained, 4 GB)

- The live server is capped at 512 MB. Load test (PC-LIVE-SERVER, 0.5 CPU / 512 MB): 300 sockets used about 0.19 core
  and 114 MB.
- The site has no cap today. `deploy-selfhost.sh` now carries a cap over from the running container, and takes one from
  `/opt/animaldex/shared/app-limits.env` (`WEB_MEMORY=2560m`, optional `WEB_MEMORY_SWAP`).
  - Measure first: `docker stats animaldex-app --no-stream` at the day's peak, with a bot run against ark-control.
  - Set the cap well above that peak. An OOM kill of the site is an outage.
  - The next web deploy applies it.
- Under memory pressure the kernel kills the live server first (`--oom-score-adj 500`): the site outlives it.

## Egress

The server meters its own bytes. Past the month's `ARK_CONTROL_EGRESS_CAP_USD` (25, at $0.19/GiB) it refuses NEW
watcher sockets, and controllers keep working (decisions 531, 532). 300 sockets at 10 Hz is about 1.6 MB/s, roughly
$780 a month if sustained. `ARK_CONTROL_WATCHER_HZ=5` halves it (owner decision (a)).

## Local proof (how lane PC-HOSTING checked all of this; nothing touched production)

1. Build the server image: `docker build --platform linux/amd64 --target ark-control-check -t animaldex-ark-control:local .`.
   This is the runner's ark-control files on the same base, user and command, without the Next build, which needs more
   memory than a laptop's Docker. CI builds and smoke-tests the full image (`build-selfhost-image.yml` with
   `push: false` builds, loads and smoke-tests on the runner, and publishes nothing).
2. Run the deploy script against local docker with its paths moved: `ARK_CONTROL_IMAGE=animaldex-ark-control:local
   ARK_CONTROL_ENV_FILE=… ARK_CONTROL_STATE_DIR=… ARK_CONTROL_DEPLOY_STATE=… ARK_CONTROL_PUBLISH=1` (Docker Desktop:
   ports published on 127.0.0.1 instead of host networking).
3. End to end: the same image against a throwaway Postgres with M1 + M2 + hygiene (the app's
   `player-acts-local-test.sh` world), plus 20 bots: a session starts, steers and ends, and the rest row holds the last
   pose and yaw.
4. nginx: the installer in an `nginx:stable` container over a stand-in site: dry run, install, re-run, undo, a failed
   `nginx -t`, and with and without the real-IP block.
