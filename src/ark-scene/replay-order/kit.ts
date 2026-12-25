/**
 * Order replays, lane R2: the scene's own pieces the replay page (`public/ark/replay.html`, `ark-replay.js`) plays a file
 * with, handed over by the scene's bundle (`window.AnimalDexArk.replayKit()`, a lazy import inside `ark-scene.js`): the
 * file's reader (lane R1's `readReplayFile`, which refuses a file whose SHA-256 is not the row's), the shared clock's pin,
 * how a live page draws an order session's puppet (scene-watch's `remoteAt`, `orderDrawn`, `withOrderLean`), so a replay
 * is drawn exactly as a viewer watching then drew it, and, for a replay in the town, its scene (`mountTownFilm`) and where
 * the town's middle stands in the world (`townWorldOrigin`).
 *
 * Why here and not in `ark-replay.js`: these modules pull in the species tables (abilities, the food chain, the order
 * scripts: ~1.5 MB minified) that `ark-scene.js` already holds and every phone has cached. The replay's own bundle stays
 * a few KB.
 */

import {decodeReplay, fromBase64, readReplayFile, replayPoseAt} from "@/ark-control/order-recorder";
import {abilitiesOf} from "@/ark-control/species";
import {orderDrawn, orderWords, remoteAt, withOrderLean} from "@/ark-scene/control/scene-watch";
import {eats} from "@/ark-scene/food-links";
import {townWorldOrigin} from "@/ark-scene/islands";
import {mountTownFilm} from "@/ark-scene/islands/town/film";
import {pinArkClock} from "@/ark-scene/shared-clock";

export const arkReplayKit = {readReplayFile, decodeReplay, fromBase64, replayPoseAt, pinArkClock, orderDrawn, orderWords, remoteAt, withOrderLean, abilitiesOf, eats, mountTownFilm, townWorldOrigin};
export type ArkReplayKit = typeof arkReplayKit;
