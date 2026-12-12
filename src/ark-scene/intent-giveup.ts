/**
 * Animal Bond, lane bond-live, step 4 (CONTRACT "Live intents and autopilot" item 4): when the engine voids a
 * physical-goal intent (`intent_void`), the animal gives up naturally where it is drawn. It slows to a stop, looks round
 * (left, right, back), and settles. Then it is let go there, the way every released body is (it stays a while, then walks
 * back to its day). **Never a snap back.** Scene only.
 *
 * Every viewer's page reads the same event rows, so every viewer sees the same give-up. Gated by `ark_intent_autopilot`,
 * read only when a void row first arrives (`flagOnce`). Live autopilot sessions give up in the room the same way
 * (`autopilot.ts` voidPlan: it stops and settles before release).
 */

import {isAutopilotIntent, type AutopilotIntent} from "@/ark-control/autopilot-intents";
import {seedUnit} from "@/ark-scene/intent-ack";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A switch read once, the first time it is asked (a page that never sees a void never asks); a failed read is off. */
export function flagOnce(read: () => Promise<boolean>): () => Promise<boolean> {
    let on: Promise<boolean> | null = null;
    return () => (on ??= read().catch(() => false));
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** A void older than this when read is not acted (a page opened later reads old rows: the animal has long moved on). */
export const GIVE_UP_FRESH_MS = 120_000;

export const GIVE_UP_SLOW_S = 1.2;
export const GIVE_UP_LOOK_S = 2.6;
export const GIVE_UP_SETTLE_S = 1.2;
export const GIVE_UP_S = GIVE_UP_SLOW_S + GIVE_UP_LOOK_S + GIVE_UP_SETTLE_S;
/** How far it looks round each way (rad). */
export const GIVE_UP_LOOK_YAW = 0.7;

export type GiveUpFrom = {x: number; z: number; yaw: number; /** Its speed when it gave up (m/s); 0 standing. */ speed: number};

/**
 * Its pose t seconds into giving up: it coasts to a stop (never faster than it was going; the distance is the coast's,
 * at most speed × SLOW_S / 2), looks left, right and back to ahead, and lowers its head as it settles.
 * `settled` from `GIVE_UP_S` on (then it is let go there, the way every released body is).
 */
export function giveUpPose(from: GiveUpFrom, t: number, id: string): {x: number; z: number; yaw: number; pitch: number; moving: boolean; settled: boolean} {
    const v = Math.max(0, from.speed);
    const s = Math.min(Math.max(t, 0), GIVE_UP_SLOW_S);
    // (Speed falling linearly to 0 over SLOW_S: distance v s - v s² / (2 SLOW_S).)
    const d = v * s - (v * s * s) / (2 * GIVE_UP_SLOW_S);
    const first = seedUnit(`giveup:${id}`) < 0.5 ? -1 : 1;
    const lt = (t - GIVE_UP_SLOW_S) / GIVE_UP_LOOK_S;
    const look = lt <= 0 || lt >= 1 ? 0 : Math.sin(lt * 2 * Math.PI) * GIVE_UP_LOOK_YAW * first * Math.sin(lt * Math.PI);
    const settleK = ease((t - GIVE_UP_SLOW_S - GIVE_UP_LOOK_S) / GIVE_UP_SETTLE_S);
    return {
        x: from.x + Math.sin(from.yaw) * d,
        z: from.z + Math.cos(from.yaw) * d,
        yaw: wrap(from.yaw + look),
        pitch: -0.12 * settleK,
        moving: t < GIVE_UP_SLOW_S && v > 0.05,
        settled: t >= GIVE_UP_S
    };
}

/**
 * The engine's voids in a page of the event log (`/api/ark/events` rows as the server writes them): `intent_void`
 * rows (CONTRACT, Engine: `animalId`, payload `{intent, intent_id, reason}`), for the physical-goal intents only. The
 * rows may name the animal as `animal_id` or `animal`, and carry the payload flattened or under `payload`. Given `nowMs`,
 * only voids at most `GIVE_UP_FRESH_MS` old (by the row's `at`).
 */
export type IntentVoid = {id: string; animalId: string; intent: AutopilotIntent};
export function intentVoidsFrom(rows: readonly unknown[], nowMs?: number): IntentVoid[] {
    const out: IntentVoid[] = [];
    for (const raw of rows) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        if (r.kind !== "intent_void") continue;
        const payload = r.payload && typeof r.payload === "object" ? (r.payload as Record<string, unknown>) : r;
        const animal = typeof r.animal_id === "string" ? r.animal_id : typeof r.animal === "string" ? r.animal : r.animal && typeof r.animal === "object" ? (r.animal as Record<string, unknown>).id : null;
        if (typeof animal !== "string" || !UUID.test(animal) || !isAutopilotIntent(payload.intent)) continue;
        if (nowMs !== undefined) {
            const at = typeof r.at === "string" ? Date.parse(r.at) : NaN;
            if (!Number.isFinite(at) || nowMs - at > GIVE_UP_FRESH_MS) continue;
        }
        out.push({id: String(r.id ?? `${animal}:${String(payload.intent_id ?? "")}`), animalId: animal, intent: payload.intent});
    }
    return out;
}
