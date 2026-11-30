# Ark player control: the build contract (v2)

Lane PC-SPEC, 2026-11-30. Replaces the phase-1 contract of the old `ark-player-control` branch (cce00003), which was
never merged. Written against landing main fbbad1dc and app main 06954fa7b, and revised the same day after two reviews
(app main fb36b44c0; M1 at `pc-db-control` 7e136cce2).

**Status: a contract only. Nothing is built, deployed or switched on.**

The rules are in the app repo's rule book, `docs/ark/player-control-v2.md` (cited "rule book §n"), and the engine-live
API in `docs/ark/live-intents.md`. This file fixes the names every piece shares: the web scene and the `ark-control`
server (landing), the database (app migrations M1 and M2), and the apps' bridge (iOS, Android). Change a name here
first, then in every repo. Where this file and the rule book disagree, the rule book wins.

**Names.** The live server is **ark-control** (`src/ark-control`, tests `src/lib/ark-control-*`, container
`animaldex-ark-control`): main's event-log layer already uses `src/lib/ark-live-*` (for example
`src/lib/ark-live-words.ts`). The database role keeps the name `ark_live`, and the route keeps `/live/v1/live`.

---

## 1. Islands

- Island ids are short lowercase words: `wild` and `town` (`voyage_animals.island`). Old row 62 chose `wild`.
- On the wire an island is a byte: `0 = wild`, `1 = town` (`ISLAND_IDS`, `src/ark-control/islands.ts`, ported from v1).
- Crossings between islands are deferred: leaving the island's bound ends control (rule book §2).

## 2. The control ticket (unchanged from v1)

- Minted by the database (`voyage_control_ticket_v1`), checked by ark-control. Single use, 120 s, at most 6 a minute per
  person.
- Text: `v1.<user_uuid>.<animal_uuid>.<island>.<exp_unix_seconds>.<nonce_uuid>.<sig>`. It carries the user's id: never
  log it, never put it in a URL. It travels only in the first `control` frame.
- `sig` = base64url, no padding, of HMAC-SHA256 over the UTF-8 text `v1.<user>.<animal>.<island>.<exp>.<nonce>` (everything
  before the last dot), keyed with the **decoded bytes** of a base64 secret (32 random bytes).
  - Postgres: `hmac(convert_to(payload, 'UTF8'), decode(key_b64, 'base64'), 'sha256')`, then `encode(…, 'base64')`
    with `+/` → `-_` and `=` stripped. The key is the vault secret named `ark_live_ticket_key`.
  - ark-control: env `ARK_LIVE_TICKET_KEY` (the same base64 text), signed and verified with WebCrypto.
- **Contract test vector** (both sides must produce it): key_b64 `AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=` (bytes
  0..31), payload
  `v1.00000000-0000-0000-0000-000000000001.00000000-0000-0000-0000-000000000002.wild.1800000000.00000000-0000-0000-0000-000000000003`.
  Expected signature: `jXStsh-WFMHRRmi4rtOn3kG8pCmT4rzO-YSBQhivgoY` (re-computed 2026-11-30; also in M1's migration and
  its local test, and in the ported `src/lib/ark-control-ticket.test.ts`).

## 3. Database

### 3.1 M1 `20270110100000_ark_player_control` (lane PC-DB-CONTROL)

Switches in `voyage_config`, all inserted false, engine-class (turning one on needs decision 507's window):
`player_control`, `player_hunting`, `player_signatures`, `player_pvp`, `player_mating`. Their `_rules` keys are not
inserted; absent reads as the defaults (rule book §13.1). `player_control_rules` defaults:
`{sessionMin: 20, cooldownMin: 10, dailyMin: 60, canary: true, allowUsers: [], presence: "named"}`.

- The key is engine-class. While a crisis is open, the freeze lets through only setting a key to false.
- So the levers that work at once are `player_control` = false and `player_control_rules` = false. A present value that
  is not an object reads as the full kill: presence anonymous and the canary closed on nobody.
- Changing presence to "anonymous" inside the object needs its own decision-507 window while a crisis is open (rule
  book §12.2).

Tables (RLS on, no client policies, every user FK `ON DELETE CASCADE`):

- `voyage_control_tickets(nonce pk, user_id, animal_id, island, expires_at, created_at, redeemed_at)`: single use;
  pruned after a day.
- `voyage_control_sessions(id pk, user_id, animal_id, island, started_at, ended_at, end_reason, span_from, span_to,
  distance_m, max_speed, rejections, client, app_version)`: the private audit (privacy policy, "The shared Ark" item 7),
  with the span in Ark days; `client` is `web` | `ios` | `android`. Pruned after 90 days.
- `voyage_control_locks(animal_id pk, session_id unique, user_id unique, island, area, enclosure, heartbeat_at,
  expires_at, pose_x, pose_z, pose_y, pose_mode, pose_at)`: one controller per animal and one animal per person; 30 s
  expiry, 10 s heartbeat. The last pose goes with the lock.

Functions:

- `voyage_control_ticket_v1(p_animal_id uuid) → jsonb` (`authenticated`): `{ok: true, ticket, expires_at, island,
  animal_id}` or `{ok: false, reason}`. Reasons, in the order they are checked: `off`, `not_yours` (no signed-in
  person), `canary`, `age` (under 13), **`age_needed`**, `not_yours` (not this person's animal), `egg`, `lying_up`,
  `gone`, `carried`, `human`, `sessile`, `dormant`, `cooldown`, `daily_limit`, `busy`, `other_animal`; then `rate` and
  `no_key`.
  - **`age_needed` is new in v2** (rule book §6.2; in M1's `voyage_control_gate` since 7e136cce2, right after `age`): a
    person whose age band is unknown answers the Ark's age question before controlling, so nobody of unknown age is ever
    live.
- `voyage_control_allowed_v1() → jsonb` (`authenticated`): `{allowed, reason}` for the signed-in person only (`off`,
  `canary`, `age`, `age_needed`). Never the allow-list.
- `ark_live_start_v1(p_ticket_nonce, p_session_id, p_user_id, p_animal_id, p_island, p_client, p_app_version, p_move)`
  (role `ark_live` only, checked by `session_user`): redeems the ticket once, re-checks everything, takes the lock and
  answers `{ok, animal: {..., label, named}, quota: {session_limit_s, day_used_s, day_limit_s}}`. `p_move` is the
  mover class from the shared atlas sheet (`sessile` is refused).
- `ark_live_heartbeat_v1(p_beats jsonb)` (`ark_live`): `p_beats` = `[{session, x, z, y, mode}]`, at most 200. Answers
  `{ok, on, extended, gone: [{session, animal, reason}], live: [{session, label, named}]}`.
- `ark_live_end_v1(p_session_id, p_reason, p_stats)` (`ark_live`): ends the session and closes its span.
- `voyage_control_intervals_v1(p_voyage, p_from_day, p_to_day)` (`service_role`, STABLE): `[{animal, from, to}]` in
  Ark days (`to` null while open), read by the tick and engine-live. No user or session id.
- `voyage_player_status_v1() → jsonb` (`anon`): `{on, canary, presence, hunting, pvp, signatures, mating}`. No user data.
- `voyage_control_expire()`: pg_cron `voyage-control-expire` each minute, bounded.
- The role `ark_live` (LOGIN, NOINHERIT, CONNECTION LIMIT 12) connects through the Supavisor pooler; its password is set
  out of band. It is granted only the `ark_live_*` functions. It is a member of PUBLIC, so M1 closes PUBLIC's execute on
  every SECURITY DEFINER function that trusts the caller's claims (M1 §9).

`end_reason` values (also the wire's release reasons, §6.4): `player`, `session_limit`, `daily_limit`, `silence`,
`disconnect`, `cover`, `sign_out`, `died`, `lying_up`, `left`, `moved`, `carried`, `dormant`, `island`, `caught`,
`rejections`, `slow`, `replaced`, `shutdown`, `off`, `lost`.

### 3.2 M2 `20270110110000_ark_player_acts` (lane PC-DB-ACTS)

Called only on the engine VM, by engine-live and the tick, never by ark-control or a page (live-intents §7). The
functions are `service_role` only, and the table is reached only through them:
- the table `voyage_player_acts` (no user column; `session_id` `ON DELETE SET NULL`, indexed);
- `voyage_player_act_check_v1`, the put's result-blind gate before any draw;
- `voyage_player_act_put_v1`;
- `voyage_player_acts_v1`, VOLATILE because it takes the voyage's lock, read by every tick;
- `voyage_player_acts_lapse_v1`;
- `voyage_engine_live_probe_v1` and `voyage_release_piece_now_v1`.

Beside them, M2 adds:
- the private `voyage_player_stat_skips`;
- the daily prune `voyage-player-acts-prune`;
- the `act_void` event kind, and the public events read's new fields (§3.3).

Grants and the self-check follow M1's pattern (rule book §15).

One function is for signed-in people: `voyage_player_block_hunter_v1(p_act uuid) → jsonb` (`authenticated`), callable
only by an owner of that act's prey. It blocks the hunter's player through `user_blocks` without returning who it is.

### 3.3 What the public event log carries

- Events an act caused carry `{player: true, act, n, dueStep, release, when: "player"}` beside the engine's own fields,
  including a bitten prey's later collapse meal or heal.
- `act_void` events: no animal columns; payload `{player: true, act, reason, hunter, prey}` with animal ids only.
  `reason` is one of `off`, `late`, `hunter_gone`, `prey_gone`, `island_changed`, `hunter_fed`, `too_few`.
- No user, session or owner id, ever.

## 4. App bridge v2 (page ↔ the apps' WebView, `public/ark/embed.html`)

Main's conventions: `{type: "ark:<name>", ...camelCase fields}`, sent through `window.AnimalDexArkHost` /
`postMessage` in, and `webkit.messageHandlers.ark`, `window.AndroidArk.postMessage` or the parent frame out
(embed.html:459–511). `ark:talk` stays exactly main's `{type: "ark:talk", speciesSlug, animalId}` (embed.html:499,
:606). The v1 directions are kept; the names are camelCase.

Page → host:

- `{type: "ark:live", available, hunting, pvp, signatures, mating}`: whether live play can start now (the server is
  reachable and `player_control` is on) and which act switches are on. Sent after the live-config read (§5) and when it
  changes. The host shows its own card's Control button on the viewer's own animals only while `available` is true and
  its own `voyage_control_allowed_v1()` answer allows it.
- `{type: "ark:control-request", animalId}`: the viewer pressed Control in the page. The host mints a ticket and
  answers with `ark:control-ticket`.
- `{type: "ark:control", active, animalId, reason?}`: control started (`active: true`) or ended (`active: false`, with
  the release reason, §6.4). While active, the host turns off its own panel swipe and back-edge gestures and hides its
  own card; the Ark's X still closes the panel (it ends control first).
- `{type: "ark:haptic", kind}`: a light tap. An open vocabulary: `takeoff`, `land`, `contact`, `bump`, `warn`, `strike`,
  `caught`, `missed`, `spared`, `wounded`, `threat`, and later ones. A host ignores a kind it does not know.

Host → page:

- `{type: "ark:control-ticket", animalId, ticket, expiresAt, island}`, or `{type: "ark:control-ticket", animalId,
  error}` with `error` one of the ticket's reasons (§3.1) or `network`. A ticket the host minted on its own (its card's
  Control button) starts control by itself: v1's `ark:control-start` is dropped.
- `{type: "ark:control-stop"}`: the host wants control ended (the panel closing, sign-out, a cover).
- The existing `{type: "ark:visible", visible: false}` (embed.html:472) also ends control (`cover`).

On `error: "age_needed"` the host shows its own age question (iOS and Android `ArkAgeQuestionBand`; on the web the page
shows `ArkAgeAsk`, src/components/ark/ark-age-ask.tsx), and mints again once it is answered.

The WebView never holds the user's Supabase token. The 3.4 bridge ships switched off; `ark:live` turns it on.

## 5. Where ark-control is

- The page derives `wss://<its own origin>/live/v1/live?island=wild|town` (the room, as v1's upgrade read it). In
  production it ignores any `?live=`; a development build accepts `?live=ws://localhost:8787/v1/live`.
- nginx on the web VM: exactly `location = /live/v1/live` (to `127.0.0.1:8787/v1/live`, HTTP/1.1 upgrade,
  `proxy_read_timeout 300s`, buffering off, `X-Real-IP`) and `location = /live/health`. Cloudflare keeps `/live/*` out of
  cache rules, WAF challenges and rate rules.
- `GET /api/ark/live-config` (new; `private, no-store` for a signed-in reader, a 30 s public cache otherwise):
  `{available, url: "/live/v1/live", canary, presence, hunting, pvp, signatures, mating}` from
  `voyage_player_status_v1()` and ark-control's `/live/health`, so switching needs no rebuild; plus `{allowed, reason}`
  from `voyage_control_allowed_v1()` when the request carries a signed-in cookie session (`getUser()` first).
- `POST /api/ark/control-ticket {animalId}` (ported from v1, which took `{animal_id}`): `getUser()` first, refuses a
  `sec-fetch-site: cross-site` request (403 `cross_site`), `Cache-Control: private, no-store`; `signed_out` (401) and
  `bad_request` (400) as v1. It calls `voyage_control_ticket_v1` and answers its result in camelCase (`expiresAt`,
  `animalId`). The apps call the RPC with the user's own token instead.
- Local development: ark-control on `ws://localhost:8787`; with `ARK_CONTROL_DEV=1` it serves
  `GET /dev/ticket?user=<id>&animal=<id>` for local testing only.

## 6. The wire protocol, version 2

`src/ark-control/protocol.ts`, pure and shared by the server and the page. Binary little-endian for the hot messages, JSON
text frames with a `t` field for the rare ones. **`PROTOCOL_VERSION = 2`.**

### 6.1 Binary messages (unchanged from v1)

```
PING        C→S  [1][c0 u32]                                                                  5 B
PONG        S→C  [2][c0 u32][s u32]                                                           9 B
POSE        C→S  [3][seq u16][t u32][x i16][z i16][y i16][yaw u16][pitch i8][roll i8]
                 [mode u8][clip u8][speed u8][flags u8]                                       21 B
SNAPSHOT    S→C  [4][tick u32][ack u16][n u8][flags u8] then n × 14 B:
                 [idx u16][x i16][z i16][y i16][yaw u8][roll i8][mode<<5|clip u8][phase u8][speed u8][flags u8]
CORRECTION  S→C  [5][seq u16][reason u8][x i16][z i16][y i16][yaw u16][mode u8][clip u8]       14 B
METER       S→C  [6][stamina u8][exposure u8][habitat u8][cause u8][flags u8][sessionLeft u16][dayLeft u16]  10 B
```

- Type 7 (v1's NPC frame) is **reserved** and never sent: there is no server NPC world.
- `MODES` (3 bits) and `CLIPS` (5 bits) stay exactly v1's lists and indexes. Mode 7 `strait` is never sent (crossings are
  deferred). Clips 29 `strike` and 30 `plunge` are sent only after an engine outcome for that act: the server holds them
  until then.
- Flags keep v1's bits. Unused in v2: `ENTITY_FLAG.CROSSING` (4), `ENTITY_FLAG.TALKING` (16), `METER_FLAG.CAN_CROSS` (64).
- Times, positions, units and the `FRAME_OVERHEAD_BYTES` (66) cost model are v1's.

### 6.2 Text messages kept from v1

Client → server:

- `{t: "hello", proto: 2, island, tier?, client?, appVersion?}`. A hello whose `proto` is not 2 is closed with code 4002.
- `{t: "view", x, z, r?}`: the camera's area of interest.
- `{t: "control", ticket, start: {x, y, z, yaw, mode}}`: the ticket in the first control frame, never in the URL.
- `{t: "resume", sessionId, token}`, `{t: "release"}`.

Server → client:

- `{t: "welcome", proto: 2, island, epochBase, unit, rate, aoi, tier}`.
- `{t: "joined", idx, animalId, slug, island, label, named}`: a controlled animal entering this socket's area of
  interest, with its controller's presence label (§7). `{t: "left", idx}`.
- `{t: "presence", idx, label, named}`: the label changed (Show my name turned off, or the kill switch).
- `{t: "control-ok", sessionId, resumeToken, idx, animalId, slug, start, sessionLeft, dayLeft, stamina}`.
- `{t: "control-denied", reason}`: a ticket reason (§3.1), or `bad_ticket`, `expired`, `used`, `wrong_island`,
  `start_pose`, `full`, `store`, `slow`, `rate`, `not_now` (engine-live's session check).
- `{t: "released", reason}`: a release reason (§6.4). v1's `plan` field is dropped: there is no release plan, and the
  body blends back to its schedule pose (rule book §5.3).
- `{t: "notice", key}`: `slow`, `stumble`, `one_way_drop`, `cant_climb`, `cant_swim`, `cant_fly`, `enclosure`.

Dropped from v1: `cross`, `turn-back`, `talking`, `strike` (client) and `crossing`, `npcs`, `talk-ready`, `hunt`
(server).

### 6.3 The act channel (new in v2)

Every act message is `{t: "act", act: <name>, ...}`.

Client → server (only from the socket that holds control; `seq` rises per session):

- `strike`: `{t: "act", act: "strike", seq, target}` with `target` one of:
  - `{kind: "animal", id}`, an owned animal;
  - `{kind: "contact"}`, at unowned prey. It names no kind: engine-live picks the victim by the NPC's own rank at the
    hunter's pose (rule book §3.4);
  - `{kind: "farm", container, speciesProfileId}`.

  ark-control checks contact (rule book §7.6) and asks engine-live `/v1/hunt`.
- `court`: `{t: "act", act: "court", seq, partnerId}`. engine-live checks it; ark-control relays the offer to a
  controlled partner, or records it at once for an offline one.
- `consent`: `{t: "act", act: "consent", offerId, accept}`: the partner's player answers an offer within 30 s.
- `move`: `{t: "act", act: "move", seq, move}` with `move` one of `food_cache`, `tool_use`, `display`,
  `hunt_technique` (engine moves, `/v1/move`).
- `narrate`: `{t: "act", act: "narrate", seq, recipe}`: a narration-only move from the species' recipes (groom, bathe,
  bask, dust_bathe, wallow, dig, call_bout, defence moves). Relayed, never logged.

Server → client:

- `threat`: `{t: "act", act: "threat", hunterIdx}`, to a controlled prey's player when a controlled hunter locks on.
- `outcome`: `{t: "act", act: "outcome", seq?, actId, kind, result, hunterIdx, preyIdx?, preyId?, at}` to every socket
  with either animal in its area of interest (`seq` only to the actor). `kind` is `hunt`, `bond` or `move`; `result` is
  engine-live's (`lost`, `shelter`, `spared`, `wounded`, `caught`, `missed`; `bond` with `decidesAt`; `made`).
- `void`: `{t: "act", act: "void", actId, reason}`, when the tick's `act_void` event reaches the log; the scene says the
  rule book's line for that reason.
- `refusal`: `{t: "act", act: "refusal", seq, code}`, to the actor only; `code` is one of `not_due`, `cooling_down`,
  `cap_reached`, `not_here`, `not_now`.
- `court`: `{t: "act", act: "court", offerId, fromIdx, expiresIn}`, the offer to a controlled partner's player.
- `narrate`: `{t: "act", act: "narrate", idx, recipe}`, relayed to sockets in range.

The scene plays a strike, catch, escape or mating only from an `outcome` (no fake events, rule book §1.4); a chase with
no strike shows and records nothing.

### 6.4 Release reasons

`released.reason` and `ark:control.reason` use M1's `end_reason` values (§3.1).

### 6.5 Limits and close codes

- Area of interest, as v1: a socket gets SNAPSHOT entities only for controlled animals inside its `view` circle (`r`
  default 200 m, clamped 10–1000) or followed, nearest first, at most `aoi` of them (`welcome`; v1's `AOI_CAP`: 32 high,
  24 medium, 12 low, 8 lite), at `rate` (v1's `SNAPSHOT_HZ`: 10 Hz high and medium, 5 low, 2 lite). Meters go to the
  controller at 2 Hz.
- 300 sockets in all; 12 per address, switched on only once nginx restores the real IP from `CF-Connecting-IP`; sockets
  silent for 150 s are dropped; a message is at most 4 KB (ws.ts `MAX_MESSAGE_BYTES`).
- The byte meter (decision 532): ark-control counts its own live-play bytes. Past the month's $25 equivalent (at the
  Premium tier's $0.19/GiB, decision 132's price: about 131 GiB), new watcher sockets are refused while controllers keep
  working.
- An upgrade from a foreign `Origin` is refused with HTTP 403 before any socket opens (old row 87; never committed in v1,
  lane PC-LIVE-SERVER builds it).
- Close codes. ws.ts keeps v1's `1001` (shutdown), `1002` (a framing error) and `1009` (too big). **New in v2:** `4001`
  (the first message was not a valid `hello`), `4002` (`proto` is not 2: the page reloads for the current build) and
  `4003` (full: the socket cap or the byte meter).

## 7. Presence (decision 531)

- `label` and `named` come from M1's `voyage_control_presence` through the start and every heartbeat. The label follows
  the card shown under "Brought by" or "Born to" (rule book §12.2):
  - `@handle` when the person is named under "Show my name" (on by default);
  - otherwise `Voyager N` where the card shows `Voyager N`;
  - a bare `Voyager` where the card names them but the chip will not (presence not named), so a number is never paired
    with a name (M1 7e136cce2).
- The page shows "Exploring now · <label>" on the animal's card (the tap card and the selected-animal box), never drawn
  over the world.
- Unknown-age accounts cannot control until they answer the age question (`age_needed`), so nobody unknown is ever live.
- Pose frames carry no label and no user id. Nothing about presence is stored.

## 8. Words

The HUD's lines, the refusal lines (rule book §3.9) and the void lines (rule book §4.4) live in the Ark's locale bundles
(45 languages, `ARK_LANGUAGES` in src/lib/ark-languages.ts), English first, translated before `player_control` goes
public. The apps have no native strings for control.
