# Ark player control: the build contract (v2)

Lane PC-SPEC, 2026-11-30. Replaces the phase-1 contract of the old `ark-player-control` branch (cce00003), which was
never merged. Written against landing main fbbad1dc and app main 06954fa7b, and revised the same day after two reviews
(app main fb36b44c0; M1 at `pc-db-control` 7e136cce2).

**Status: a contract only. Nothing is built, deployed or switched on.**

**Changelog**
- 2026-12-04, lane SURFACES (resume14 item 5c): four additive flag bits for a steered animal's dung and urine
  moments (§6.1). No byte layout changes, and `PROTOCOL_VERSION` stays 2.
- 2026-11-30, PC-SPEC-AMEND pass 2 (landing main 032f4dda and app main a0921d630 change neither doc): decisions 543
  (`heart_gone`, `when`), 544 (the act deadline, late outcomes), 545 (practice), 546 (the own answer's flags, `adult`,
  refusals before the start) and 547 (the book's Appendix C adopted), as a client sees them (§3.1, §3.3, §4, §5, §6).
- 2026-11-30, lane PC-SPEC-AMEND, with the rule book's one amendment (its changelog lists the same rows): what a client
  sees of decisions 537, 538, 540 and 541, against landing main 00a675cd and app main 584f6f3ed.
  - **541:** access is `player_control` AND (`player_control_public` OR the private list `player_control_allow`). Every
    access refusal is `off`; the status read, the own answer and the live-config route say nothing about a list (§3.1,
    §4, §5). Practice mode's route is gated by the list alone (§5).
    - removed: the staff canary and `allowUsers`, with every canary reason and status field.
  - **540:** `moved` at the start, a hello for another island, the release reason, one act in flight, the strike clip
    and narration timing, and the bond outcome's fields (§6).
  - **538:** the behaviour acts `share`, `show_food` and `back_off`: recorded only, with no outcome (§3.2, §3.3, §6.3).
  - **537:** no wire change. A strike at unowned prey past the hunter's meal-rate allowance is refused `cap_reached`,
    as before (rule book §7.2).
  - After review, the same day. Landing main 6d834b31 and app main 8db81eace change neither doc:
    - The apps' access route: `ark:live` carries `reachable` only, and the host hands the page its own answer as
      `ark:control-access`, because the WebView holds no session (§4, §5).
    - One rule offers Control on the web and in the apps: `reachable`, and an own answer that is `allowed` or has the
      reason `age_needed`. live-config's `available` is dropped (§5).
    - The own answer's act flags were left open, since M1 ff0ebd149 answered `{allowed, reason}` (§3.1). They are now
      decided (DECISIONS 546); built in M1 747762db4 (local test §3b).
    - The start asks access only after it matches the ticket (§3.1).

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

### 3.1 M1 `20270110100000_ark_player_control` (lanes PC-DB-CONTROL and PC-DB-ALLOW)

Switches in `voyage_config`, all inserted false (`ON CONFLICT DO NOTHING`), engine-class (turning one on needs decision
507's window while a crisis is open): `player_control`, `player_hunting`, `player_signatures`, `player_pvp`,
`player_mating`, and the access-only `player_control_public` (decision 541). Their `_rules` keys are not inserted; absent
reads as the defaults (rule book §13.1). `player_control_rules` defaults:
`{sessionMin: 20, cooldownMin: 10, dailyMin: 60, presence: "named"}`.

- The key is engine-class. While a crisis is open, the freeze lets through only setting a key to false.
- So the levers that work at once all set a key to false (rule book §12.2):
  - `player_control` = false is the kill for everyone, listed or not;
  - `player_control_public` = false leaves only listed people with access;
  - `player_control_rules` = false: a present value that is not an object reads as D3's numbers with presence
    anonymous, so nobody is named, and play goes on.
- Changing presence to "anonymous" inside the object needs its own decision-507 window while a crisis is open (rule
  book §12.2).

**Access (decision 541; rule book §6.4).** A person has access iff `player_control` is on AND (`player_control_public`
is on OR they are on `player_control_allow`, the private list of user uuids). The list is 0d's: no migration writes it,
and no client, route answer or log carries it. M1's internal `voyage_control_access(p_user)` decides access for the own
answer, the ticket, the start and the heartbeat. The own answer, the ticket and the heartbeat ask it first; the start
asks it right after it matches the ticket, and that order is required (below). Every refusal for want of access
answers `off`, the word for control switched off, whatever the person's age state. No reason or status field tells
that a list exists.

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
  animal_id}` or `{ok: false, reason}`. Reasons, in the order they are checked: `off` (control off, or no access),
  `not_yours` (no signed-in person), `age` (under 13), **`age_needed`**, `not_yours` (not this person's animal), `egg`,
  `lying_up`, `gone`, `carried`, `human`, `sessile`, `dormant`, `cooldown`, `daily_limit`, `busy`, `other_animal`;
  then `rate` and `no_key`.
  - **`age_needed` is new in v2** (rule book §6.2; in M1's `voyage_control_gate` since 7e136cce2, right after `age`): a
    person whose age band is unknown answers the Ark's age question before controlling, so nobody of unknown age is ever
    live.
- `voyage_control_allowed_v1() → jsonb` (`authenticated`): the signed-in person's own answer, never the list:
  `{allowed, reason, hunting, pvp, signatures, mating}`. `reason` is `off`, `age` or `age_needed`, and an unlisted
  person's answer equals everyone's with control off.
  - The act flags: decided (DECISIONS 546); built in M1 747762db4 (local test §3b). Each is its switch AND `allowed`.
    They are switch-level capabilities: while the status read says off, they are the only source a listed person's page
    has for its act buttons.
  - Adult-only play is gated per strike (rule book §8.3): a teen's `pvp` can be true while each of their PvP strikes is
    refused. Before PvP, raids or cross-owner Court open, an additive `adult` field joins this answer (decision 546), so
    the apps can hide adult-only options for non-adults.
- `ark_live_start_v1(p_ticket_nonce, p_session_id, p_user_id, p_animal_id, p_island, p_client, p_app_version, p_move)`
  (role `ark_live` only, checked by `session_user`): matches the ticket first, and only then asks access.
  - That order is required. If access were asked first, `off` against `used` would let whoever holds ark_live's
    password test any uuid against the list.
  - An unknown, spent or expired ticket answers `used`, the same for everyone: that is normal, and the host mints a new
    one. A real ticket whose holder lost access answers `off` and stays valid until it expires (decision 541); an
    animal that changed island after its ticket was minted answers `moved` (decision 540).
  - Then it redeems the ticket once, re-checks everything, takes the lock and answers `{ok, animal: {..., label,
    named}, quota: {session_limit_s, day_used_s, day_limit_s}}`. `p_move` is the mover class that engine-live's
    session check answers (`move`, live-intents §3.3; decision 546). `sessile` is refused; decision 440's creeper
    limpets are not sessile.
  - Every refusal of a start comes before this call (rule book §6.3; decision 546): engine-live's session check, the
    sessile gate, and ark-control's own checks (`controllable`, the start pose). So a refused start opens no session.
- `ark_live_heartbeat_v1(p_beats jsonb)` (`ark_live`): `p_beats` = `[{session, x, z, y, mode}]`, at most 200. Answers
  `{ok, on, extended, gone: [{session, animal, reason}], live: [{session, label, named}]}`. `gone` carries `off` for a
  holder who lost access (decision 541), and `ended` for a session with no live lock, which ark-control releases as
  `lost` with no end call (decision 540).
- `ark_live_end_v1(p_session_id, p_reason, p_stats)` (`ark_live`): ends the session and closes its span. It takes every
  release reason but `lost`, which only the database sets (§6.4).
- `voyage_control_intervals_v1(p_voyage, p_from_day, p_to_day)` (`service_role`, STABLE): `[{animal, from, to}]` in
  Ark days (`to` null while open), read by the tick and engine-live. No user or session id.
- `voyage_player_status_v1() → jsonb` (`anon`): `{on, presence, hunting, pvp, signatures, mating}`. `on` is true only
  while both `player_control` and `player_control_public` are on, and each act flag is `on` AND its switch (decision
  541). No user data, and nothing about the list.
- `voyage_control_expire()`: pg_cron `voyage-control-expire` each minute, bounded.
- The role `ark_live` (LOGIN, NOINHERIT, CONNECTION LIMIT 12) connects through the Supavisor pooler; its password is set
  out of band. It is granted only the `ark_live_*` functions. It is a member of PUBLIC, so M1 closes PUBLIC's execute on
  every SECURITY DEFINER function that trusts the caller's claims (M1 §9).

`end_reason` values (also the wire's release reasons, §6.4): `player`, `session_limit`, `daily_limit`, `silence`,
`disconnect`, `cover`, `sign_out`, `died`, `lying_up`, `left`, `moved`, `carried`, `dormant`, `island`, `caught`,
`rejections`, `slow`, `replaced`, `shutdown`, `off`, `lost`.

### 3.2 M2 `20270110110000_ark_player_acts` (lane PC-DB-ACTS)

Called on the engine VM, by engine-live and the tick, never by a page (live-intents §7); the one exception is the
behaviour put below, which ark-control calls. These functions are `service_role` only, and the table is reached only
through the definer functions:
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

One function is for ark-control (decision 538): `ark_live_behaviour_v1(p_session_id, p_behaviour, p_release) → jsonb`
(role `ark_live` only, checked by `session_user`). It records a behaviour act, `share`, `show_food` or `back_off`, for a
live session holding its lock, with the actor's kind, island, session, the database clock's Ark day and the RELEASE
ark-control last read from engine-live's `/health`. It is inserted settled, makes no event and reaches no engine read.
At most one act of each kind per session in a real minute; the rest answer `cooling_down` and are dropped (rule book
§10.3; live-intents §7.4).

**The world-read hygiene migration** (lane PC-DB-ACTS, decision 541) is separate from M2 and separately versioned: it
drops private keys (today `player_control_allow`) from `voyage_world_v2`'s service-role `config`, with engine output
md5-identical. Until it is applied, anyone saving a world snapshot strips `config.player_control_allow`.

### 3.3 What the public event log carries

- Events an act caused carry `{player: true, act, n, dueStep, release, when: "player"}` beside the engine's own fields,
  including a bitten prey's later collapse meal or heal. The engine's own fields win (`withPlayer`, decision 543): a
  meal keeps its own `when` (encounter, tick or wound), and only an event with no `when` of its own says `"player"`.
- `act_void` events: no animal columns; payload `{player: true, act, reason, hunter, prey}` with animal ids only.
  `reason` is one of `off`, `late`, `hunter_gone`, `prey_gone`, `island_changed`, `hunter_fed`, `too_few`, and
  `heart_gone` (PvP only: the victim's heart was spent between the press and the apply; decision 543).
- Behaviour acts (`share`, `show_food`, `back_off`) make no event of any kind (decision 538).
- No user, session or owner id, ever.

## 4. App bridge v2 (page ↔ the apps' WebView, `public/ark/embed.html`)

Main's conventions: `{type: "ark:<name>", ...camelCase fields}`, sent through `window.AnimalDexArkHost` /
`postMessage` in, and `webkit.messageHandlers.ark`, `window.AndroidArk.postMessage` or the parent frame out
(embed.html:459–511). `ark:talk` stays exactly main's `{type: "ark:talk", speciesSlug, animalId}` (embed.html:499,
:606). The v1 directions are kept; the names are camelCase.

Page → host:

- `{type: "ark:live", reachable}`: whether the page reaches ark-control now (§5's `reachable`). It is sent after the
  first live-config read (§5) and whenever it changes. It carries no access and no act flag, because in an app the
  page's live-config read is anonymous: its `on` and act flags read off for everyone until control is public.
  - The host shows its own card's Control button on the viewer's own animals while the page's last `ark:live` said
    `reachable` and the host's own `voyage_control_allowed_v1()` answer is `allowed` or has the reason `age_needed`
    (the press then asks the age question first, below; rule book §6.4).
- `{type: "ark:control-request", animalId}`: the viewer pressed Control in the page. The host mints a ticket and
  answers with `ark:control-ticket`.
- `{type: "ark:control", active, animalId, reason?}`: control started (`active: true`) or ended (`active: false`, with
  the release reason, §6.4). While active, the host turns off its own panel swipe and back-edge gestures and hides its
  own card; the Ark's X still closes the panel (it ends control first).
- `{type: "ark:haptic", kind}`: a light tap. An open vocabulary: `takeoff`, `land`, `contact`, `bump`, `warn`, `strike`,
  `caught`, `missed`, `spared`, `wounded`, `threat`, and later ones. A host ignores a kind it does not know.

Host → page:

- `{type: "ark:control-access", allowed, reason, hunting, pvp, signatures, mating}`: the host's own
  `voyage_control_allowed_v1()` answer (§3.1), read with the user's own token and passed on as it came. The act flags
  are decided (DECISIONS 546); built in M1 747762db4 (local test §3b). The additive `adult` field passes on the same
  way once it is added (§3.1). Signed out, or when the read fails, the host sends `{allowed: false}`, and an absent
  field reads as false.
  - The host sends it when the panel opens, whenever the page sends `ark:live`, and on sign-in and sign-out.
  - In an app the page offers its own Control and the HUD's act buttons from this answer, never from its own anonymous
    live-config read. The rule is the host's own (above): `reachable`, and an answer that is `allowed` or has the reason
    `age_needed`.
  - It holds nothing new: an unlisted person's answer is everyone's with control off (decision 541).
- `{type: "ark:control-ticket", animalId, ticket, expiresAt, island}`, or `{type: "ark:control-ticket", animalId,
  error}` with `error` one of the ticket's reasons (§3.1) or `network`. A ticket the host minted on its own (its card's
  Control button) starts control by itself: v1's `ark:control-start` is dropped.
- `{type: "ark:control-stop", reason?}`: the host wants control ended (the panel closing, sign-out, a cover). `reason`
  is `player`, `sign_out` or `cover` (absent = `player`), and the page sends it on as the release reason (§6.2,
  decision 540).
- The existing `{type: "ark:visible", visible: false}` (embed.html:472) also ends control (`cover`).

On `error: "age_needed"` the host shows its own age question (iOS and Android `ArkAgeQuestionBand`; on the web the page
shows `ArkAgeAsk`, src/components/ark/ark-age-ask.tsx), and mints again once it is answered.

The WebView never holds the user's Supabase token, so in an app the page's own live-config read is anonymous: in
stages 1 and 2 its status read says off for everyone, listed or not. Access in an app is therefore always the host's
own answer (`ark:control-access`), never the page's own read. The 3.4 bridge ships switched off. It turns on for a
viewer when the page reports `reachable` and the host's own answer allows Control.

## 5. Where ark-control is

- The page derives `wss://<its own origin>/live/v1/live?island=wild|town` (the room, as v1's upgrade read it). In
  production it ignores any `?live=`; a development build accepts `?live=ws://localhost:8787/v1/live`.
- nginx on the web VM: exactly `location = /live/v1/live` (to `127.0.0.1:8787/v1/live`, HTTP/1.1 upgrade,
  `proxy_read_timeout 300s`, buffering off, `X-Real-IP`) and `location = /live/health`. Cloudflare keeps `/live/*` out of
  cache rules, WAF challenges and rate rules.
- `GET /api/ark/live-config` (new; `private, no-store` for a signed-in reader, a 30 s public cache otherwise):
  `{reachable, on, url: "/live/v1/live", presence, hunting, pvp, signatures, mating}` from
  `voyage_player_status_v1()` and ark-control's `/live/health`, so switching needs no rebuild; plus `{allowed, reason}`
  from `voyage_control_allowed_v1()` when the request carries a signed-in cookie session (`getUser()` first).
  - `reachable` is true while `/live/health` is ok. It says nothing about access, and it is what `ark:live` carries
    (§4). `on` and `presence` are the status read's.
  - The act flags are the status read's, except for an allowed reader, whose flags come from the own answer, never
    from the status read. That second part is decided (DECISIONS 546); built in M1 747762db4 (local test §3b).
  - **Control is offered by the rule book's one rule (§6.4), on the web as in the apps:** while `reachable` and the
    reader's own answer is `allowed` or has the reason `age_needed`. With `age_needed`, the press asks the age question
    first (`ArkAgeAsk`, rule book §6.2). A reader with no own answer (signed out) is offered none.
  - So a listed person sees control while the public status reads off, and anyone without access gets exactly the
    answer everyone gets with control off. Nothing in it tells that a list exists.
  - In an app the read is anonymous (§4). The page uses its `reachable` and takes the own answer from the host's
    `ark:control-access`.
  - The `available` field that this contract named until this revision is dropped. It mixed reachability with access,
    and an app's anonymous read made it false for a listed owner.
- `GET /api/ark/practice` (on landing main since 6d834b31, batch 16i; decision 534): `{practice}`, `private, no-store`.
  `practice` is true only for a signed-in person on `player_control_allow`, read on the server with the service role;
  signed out, unlisted or any error answers `{practice: false}`, shown as "not available". It needs no `player_control`,
  because practice writes nothing and never reaches the engine (decision 541). Practice may steer any land animal it
  draws: the owner's own, an unowned NPC or another person's (decision 545).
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
  deferred). Clips 29 `strike` and 30 `plunge` are sent only after an engine outcome for that act, and for 2 s after it
  (`STRIKE_CLIP_MS`, decision 540): the server holds them until then.
- Flags keep v1's bits. Unused in v2: `ENTITY_FLAG.CROSSING` (4), `ENTITY_FLAG.TALKING` (16), `METER_FLAG.CAN_CROSS` (64).
- Additive v2 flag bits (2026-12-04, lane SURFACES, resume14 item 5c): `POSE_FLAG.MOMENT_DUNG` (32) and
  `MOMENT_URINE` (64), both set for a scent mark: the page says its steered animal is in a dung or urine moment, and the
  server holds it still for the moment's time if one is really due for that animal on the shared clock
  (`src/ark-control/moments.ts`). `ENTITY_FLAG.MOMENT_DUNG` (64) and `MOMENT_URINE` (128): the server tells watchers. No
  frame's size or layout changes, and both ends pass the flags byte through whole: a v1-bits peer ignores them (an
  older server just doesn't hold the animal, and the page holds its own animal anyway; an older page just shows no
  stance).
- Times, positions, units and the `FRAME_OVERHEAD_BYTES` (66) cost model are v1's.

### 6.2 Text messages kept from v1

Client → server:

- `{t: "hello", proto: 2, island, tier?, client?, appVersion?}`. A hello whose `proto` is not 2 is closed with code 4002;
  a hello for another island's room is closed 4001 (decision 540).
- `{t: "view", x, z, r?}`: the camera's area of interest.
- `{t: "control", ticket, start: {x, y, z, yaw, mode}}`: the ticket in the first control frame, never in the URL.
- `{t: "resume", sessionId, token}`.
- `{t: "release", reason?}` (decision 540): `reason` is `cover` (the page was covered or hidden), `sign_out`, `player`
  (the player's own release or X) or `lost` (the page gave up a session it could not keep). Absent means `player`. An
  additive v2 field.

Server → client:

- `{t: "welcome", proto: 2, island, epochBase, unit, rate, aoi, tier}`.
- `{t: "joined", idx, animalId, slug, island, label, named}`: a controlled animal entering this socket's area of
  interest, with its controller's presence label (§7). `{t: "left", idx}`.
- `{t: "presence", idx, label, named}`: the label changed (Show my name turned off, or the kill switch).
- `{t: "control-ok", sessionId, resumeToken, idx, animalId, slug, start, sessionLeft, dayLeft, stamina}`.
  - Optional `senses: {wind, trails, calls}` (2026-12-04, lane SURFACES, SENSES items 2–4): engine-live's session
    check's sense switches (DECISIONS 601–603), passed through. The page shows lines and prompts only for what the
    steered animal senses by the same rule (`src/ark-scene/senses.ts`). Absent means all three off (sight, smell in
    range and hearing in range still count). Additive; older pages ignore it.
- `{t: "control-denied", reason}`: a ticket reason (§3.1), `moved` (the start's: the animal changed island after its
  ticket was minted; decision 540), or `bad_ticket`, `expired`, `used`, `wrong_island`, `start_pose`, `full`, `store`,
  `slow`, `rate`, `not_now` (engine-live's session check).
  - `used` is normal: the start answers it for every unknown, spent or expired ticket, and the page asks for a new one.
  - A refusal for want of access is always `off` (decision 541).
  - No refusal comes after M1's start, so a refused start opens no session (decision 546). engine-live's session
    check, the sessile gate, refuses a sessile kind `not_now`. `sessile` and `start_pose` come from ark-control's own
    checks, which also run before the start, or `sessile` from M1's start given that mover class. Decision 440's
    creeper limpets can be controlled (decision 540).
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
  bask, dust_bathe, wallow, dig, call_bout, defence moves). Relayed, never logged, at most one per controller every
  3 s (`NARRATE_COOLDOWN_MS`); more are dropped quietly (decision 540).
- `behaviour`: `{t: "act", act: "behaviour", seq, behaviour}` with `behaviour` one of `share`, `show_food`, `back_off`
  (decision 538; PC-SCENE-ACTS' three buttons). ark-control records it through `ark_live_behaviour_v1` (§3.2) and relays
  it like `narrate`, sharing narration's 3 s cooldown. Nothing answers it: no outcome and no refusal, and it is never in
  flight. The page plays the actor's own animation only: no other animal eats, flees or changes.

The rules for every act message (decision 540):
- `seq` must rise: a `seq` that does not rise is dropped.
- One strike, Court or move waits on engine-live at a time. A second one is refused `not_now`.
- **The deadline** (decision 544). Each one's engine request carries `notAfter` = the press + 13 s
  (`ENGINE_DEADLINE_MS`), and engine-live puts nothing at or after it. One with no answer by `notAfter` + 2 s
  (`ANSWER_MARGIN_MS`; `ACT_TIMEOUT_MS` = 15 s) is refused `not_now`, but its request stays in flight until it settles,
  so no second one overlaps it.
- PvP strikes, farm raids and Court with a controlled partner are refused `not_now` until lane PC-LIVE-SERVER builds
  them.

Server → client:

- `threat`: `{t: "act", act: "threat", hunterIdx}`, to a controlled prey's player when a controlled hunter locks on.
- `outcome`: `{t: "act", act: "outcome", seq?, actId, kind, result, hunterIdx, preyIdx?, preyId?, at}` to every socket
  with either animal in its area of interest (`seq` only to the actor). `kind` is `hunt`, `bond` or `move`; `result` is
  engine-live's (`lost`, `shelter`, `spared`, `wounded`, `caught`, `missed`; `bond` with `decidesAt`; `made`). A bond's
  outcome carries the partner in `preyId`, with `at` = `decidesAt` (decision 540).
  - **Every act engine-live reports is shown** (decision 544), late or after a release: to the actor with its `seq`,
    and to watchers without it.
  - An `outcome` may follow a `refusal` `not_now` for the same `seq`, when engine-live put the act before ark-control
    gave up. The outcome wins: the page shows it.
  - An `outcome` may arrive without a `seq` for an idx already sent `left`. ark-control holds a released session's idx
    until its last request settles, so the idx still names that animal.
- `void`: `{t: "act", act: "void", actId, reason}`, when the tick's `act_void` event reaches the log; the scene says the
  rule book's line for that reason.
- `refusal`: `{t: "act", act: "refusal", seq, code}`, to the actor only; `code` is one of `not_due`, `cooling_down`,
  `cap_reached`, `not_here`, `not_now`.
- `court`: `{t: "act", act: "court", offerId, fromIdx, expiresIn}`, the offer to a controlled partner's player.
- `narrate`: `{t: "act", act: "narrate", idx, recipe}`, relayed to sockets in range.
- `behaviour`: `{t: "act", act: "behaviour", idx, behaviour}`, relayed to sockets in range (decision 538).

The scene plays a strike, catch, escape or mating only from an `outcome` (no fake events, rule book §1.4); a chase with
no strike shows and records nothing.

### 6.4 Release reasons

`released.reason` and `ark:control.reason` use M1's `end_reason` values (§3.1).
- `off` means the holder lost access: `player_control` went off, `player_control_public` went off for an unlisted
  holder, or the holder was taken off the list while it is off. It reads the same in every case (decision 541).
- `lost` is the database's own. A heartbeat `ended` (the lock is already gone) is released `lost` with no end call, and
  `ark_live_end_v1` refuses `lost`, so lane PC-LIVE-SERVER documents what a page's `{t: "release", reason: "lost"}` is
  recorded as (decision 540).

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
  (the first message was not a valid `hello`, or a hello for another island's room: decision 540), `4002` (`proto` is
  not 2: the page reloads for the current build) and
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
(45 languages, `ARK_LANGUAGES` in src/lib/ark-languages.ts), English first, translated before going public, which is
`player_control_public` going on (decision 541). The behaviour buttons' words (decision 538) are among them. The apps
have no native strings for control.
