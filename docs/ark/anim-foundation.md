# Ark animation foundation (lane C34-ANIM, 2026-12-12)

The owner, 12-12: "eventually I want to do full animal episodes of them in the ark, so we need to improve animations to
prepare for this." Today's films are 20–40 s. Episodes mean minutes of screen time, many species, close-ups,
dialogue and action. This is the body layer they all stand on.

The rules it follows:
- **The engine decides, the scene narrates.** A cue (a look, a blow, a death, a pair's move) comes from the engine's
  acts, a narrator layer (C34-TALES' faces) or a film's staging (C34-VIRAL). The body layers only play it.
- **Species behaviour comes from species data:**
  - breathing rate, spring stiffness and recoil come from body mass (`real-mass.json`);
  - fight style comes from the rig's own clips and the body plan;
  - head limits come from the plan (`head-look.ts`).
- **Every layer has its own remote switch**, all off until verified on animaldex.app.

Code: `src/ark-scene/anim/`. Tests: `src/lib/ark-anim-foundation.test.ts`.

## 1. Where it sits

```
schedule / acts ──► rig player picks a clip ──► locomotion layer (locomotion/layer.ts)
                                                   │ legged gaits, IK, planted feet, tails (L1/L2)
                                                   ▼
                                        finished frame (skin rows)
                                                   │
                                     anim/layers.ts animLayer()   ◄── cues (anim/cues.ts)
                                                   │ breath, spine aim, pair attitude, settle,
                                                   │ blows, the dying body, the roll
                                                   ▼
                                        live pose texture ──► shader (+ arkLook head turn)
```

- The layers left-multiply rigid motions onto the finished skin rows, each about a joint as it is posed in this
  frame (`anim/rows.ts`). So they work the same on a gait, a planted clip, a posed lie or a Power clip, without
  re-solving any of them.
- Feet stay where the gait planted them:
  - breath scales the chest bone alone;
  - the spine aim, a lean and a blow move everything but the legs;
  - a rear moves everything but the hind legs, so the fore legs come up with the chest;
  - only a death or a pinned or carried body rolls all of it.
- The scene passes each rigged animal's `AnimFrame` (id, slug, length, the rig's clip names) through `rigLivePose`.
  With every switch off, nothing is passed and nothing runs.

## 2. Switches

| key (`app_feature_flags`) | layer | what it does |
|---|---|---|
| `ark_anim_breath` | breath | The chest swells at the resting rate. Mammals 53.5·M^-0.26/min (Stahl 1967), birds 17.2·M^-0.31 (Lasiewski and Calder 1971), reptiles and amphibians a third of a mammal's. After effort it breathes faster and deeper, and recovers over about 25 s. Asleep it breathes slower and deeper. Dead, never. |
| `ark_anim_lookat` | look | `lookAt(id, point or animal)`: the head leads at its plan's rate and the chest follows a beat later (the spine's share by plan). Past both, the drawn heading's own body turn takes over. |
| `ark_anim_settle` | settle | The body pitches back as it drives off and forward as it brakes, on a spring (frequency ∝ length^-0.5, damping 0.38) that overshoots once and settles. It is driven by its own acceleration, on clips and gaits alike. |
| `ark_anim_react` | react | A blow's recoil, away from it, scaled by strength over the body's mass (∝ M^-0.15), and the head's flinch and whip. The dying body: buckle, head down, a fall onto its side with a small bounce, then still. The engine's own dying act (`live-deaths.ts` "weaken") gets the sag and the sinking head; its fall stays the act's. |
| `ark_anim_contact` | pairs | `pair(a, b, kind)`: nuzzle, spar, grapple, pin, carry. One timeline both bodies read from the same clock. Each contact fires the receiver's blow. |
| `ark_anim_acts` | acts | Strike, crouch, bow, rear and stoop for any rig without the clip. It fills in for the engine's strike/swipe/peck (shaped by the species' fight style) and stalk/crouch/freeze acts when the rig has no `strike` or `stalk` clip. `act(id, kind)` lets a narrator ask for one. A flying bird descending steeper than 0.5 rad (about 29°) pitches nose-down into a stoop on its own, by the dive angle. |

- The switches are read once per page from `/api/feature-flags`. A missing key is off.
- Development overrides: `globalThis.__arkAnim = "all" | "none" | "react,contact" | {react: true}`, or the page query
  `?anim=all` in the rig harness. The override wins in both directions.

Flip (owner, or the lane once verified):
```sql
-- on
insert into public.app_feature_flags (key, enabled, description) values
  ('ark_anim_breath', true, 'C34-ANIM breathing layer') on conflict (key) do update set enabled = excluded.enabled, updated_at = now();
-- off (rollback)
update public.app_feature_flags set enabled = false, updated_at = now() where key = 'ark_anim_breath';
```

## 3. Cues (the narrators' interface)

```ts
import {setLook, addHit, setDeath, makePair, animCues, pairSpacing} from "@/ark-scene/anim";
setLook(id, otherId | {x, y, z} | null, weight);           // aim (C34-TALES feeds attention targets here)
addHit(id, {at, dx, dz, strength});                        // a blow travelling along (dx, dz) at epoch `at`
setDeath(id, {at, style: "side" | "front" | "drop", side}); // the dying body
animCues.pairs.push(makePair(kind, a, b, at, seconds, seed, lenA)); // a paired move; returns its contacts
pairSpacing(lenA, lenB, kind);                             // where to stand the two
```

Development hooks with the same calls are at `__arkDebug.anim`: `lookAt`, `hitReact`, `die`, `revive`, `pair`,
`pairSpacing`, `switches`, `clear`.

Every timeline is a pure function of its inputs and the shared clock, so a pair's blows land on the same frame for
every viewer.

## 4. Species data

`anim/species.ts`:
- **Mass:** the engine's kind mass, or one from the drawn length.
- **Breath:** rate and depth by class and mass. Depth falls as the rate rises: a mouse flutters, an elephant heaves.
- **Body spring:** frequency 1.6·L^-0.5 Hz; recoil 0.12·M^-0.15 body lengths for a full blow.
- **Fight style:**
  - `clash` clip → butt;
  - bears, cats, horses, kangaroos, primates → rear;
  - canids → bite;
  - birds → peck;
  - lizards, turtles, amphibians → wrestle.
- **Rear height:** primates, bears and kangaroos stand up (0.9 rad); horses 0.75; others 0.55.

## 5. Recording LOD

- A recording (`options.recording`: the film harnesses, never a viewer's page) rigs 48 animals of 24 species, out
  to 40 m (twice the live caps and distance), with twice the rig bytes held.
- So an ensemble shot (a herd, a mixed group, a wide with a close-up subject) keeps everyone on their rig instead of
  half on far models.

## 6. Harness

`scripts/ark-rig-scenes.mjs --query "cast=a:plan,b:plan&follow=1&month=6&anim=all"` with these scenes (C34-ANIM):

| scene | what |
|---|---|
| `idle_<slug>` | idle close-up, 3/4 front, 12 s |
| `start_<slug>` | stand, a sharp start to a run, a hard stop, stand; dolly alongside |
| `hit` | blows from the right, left and front every 2.2 s (cast c0) |
| `die` | stands 2.5 s, then dies (c0) |
| `look` | c1 walks a ring round c0, which watches it |
| `pair_<kind>` | c0 and c1 at `pairSpacing`, 12 s of nuzzle, spar, grapple, pin or carry |

- `follow=1`: the filmed animal is the followed one, so it pays the camera no attention instead of backing off a
  close camera.
- `month=6`: the season is pinned to June.
- The harness bundle now defines `process` for the browser. Main had broken it: `ReferenceError: process is not
  defined`.

## 7. Round 2 (2026-12-12): catch by contact, upright grapple, blood

The owner, 12-12: "the chase and catch the animal appears caught when the predator is nowhere near it", "the bears
fighting looks weird, they aren't upright properly", "and where is the blood??".

**Catch by contact** (`ark_anim_contact`). `__arkDebug.anim.catchOnContact(predator, prey, {radius?, die?, style?})`
arms a catch. Every frame, the layer measures the predator's jaw (its head bone's muzzle point) and each fore paw's
sole, as drawn, against the prey's body. The body is a capsule along its heading: half length 0.36·L, radius
min(0.16·L, 0.3·height). The first frame either reaches within `radius` (default max(5 cm, 0.05·the predator's
length)) is the catch. On that frame:

- the prey takes a 0.95 blow, a wound at the contact point (with a spray) and, with `die`, a death 0.25 s later;
- the predator's muzzle or paws are bloodied;
- `catch`, `blow` and `death` events are logged.

There is no timer: the prey never reacts before contact. `anim.caught(predator, prey)` returns `{at, point, by}`
once it has happened.

The gap the owner saw was the scene's `keepApart`, not the timer or the continuity guard. Prey without an act kept
2·L + 1.5·L' off a bigger predator (about 6 m for a deer and a wolf), and every pair kept (L + L')·0.42. With
`ark_anim_contact` on, neither push applies to:

- `animHeld` animals: a pair in play, a catch in play until 30 s after it, or `anim.hold(id)`;
- an engine meal's own hunter and quarry (`act.with`).

**Upright grapple** (bears, primates, kangaroos: `AnimSpecies.upright`).

- The spine pitches up 1.35 rad about the hips. The pivot set leaves out the hind legs and the tail, so the feet
  stay planted.
- The body slides forward by the hips' rest offset, so the hips stand over the feet.
- The neck takes back about 0.72 of the rear, so the face is on the partner.
- Each fore limb rises about its shoulder before the stand, so it ends up out and up on the partner's shoulders.
- The two shove in turns, shift their weight (roll about the feet), and the shover lunges its head in to bite at
  each of its own contacts.
- `pairSpacing(…, "grapple", upright)` is (L + L')·0.17.

**Blood** (`ark_anim_blood`; off live, for films and the sandbox; `anim/blood.ts`).

- **Marks on the coat.** Wet dark red (a physical material: low roughness, clear coat), fresh 0x7a0b08 drying to
  0x3a0604 over 120 s. Each mark is put in the body's rest pose through its nearest trunk bone, so it moves with
  the coat. A wound is a cluster: a main mark of 0.035–0.06·L and three satellites. Repeat hits near a mark grow it
  (up to 2.6×).
- **Spray.** A spray on the decisive hit throws 36–80 droplets along the blow under gravity. They land as stains
  within about 0.4–1 s.
- **Hunter.** The muzzle and paws are bloodied after a bite (contact catch, `anim.muzzle`, or an engine meal's
  hunter once its quarry bleeds).
- **Trail and pool.** A wounded animal (≥ 0.5) moving faster than 0.5 m/s leaves a drop every 0.18·L. A downed one
  pools: r ≈ 0.34·L, spreading over about 9 s.
- **Engine meal.** The meal's `prey.blood` (neck or rump) is mirrored as a wound, sprayed when fresh. With the
  layer on, STRUGGLE's flat `BloodMarks` are not drawn on rigged bodies.

Hooks: `anim.blood(id, {spot | point, amount, spray, from})`, `anim.muzzle(id, amount, paws)`,
`anim.events(since?)` (pair contacts included; for the sound layer), `anim.bloodCounts()`. The layers and the hooks
share the scene's world clock (`setAnimClock`), so a replay's frame-stepped time drives them.
