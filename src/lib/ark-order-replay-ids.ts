import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";

/**
 * Order replays, lane R2 (`/api/ark/order-replay`): the ids of the animals a replay file draws, read on the server only
 * to look their species and models up in the public read. Server-side only (Node's zlib and crypto).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The ids a replay file draws (its subject, its hunter where there is one, then its cast), and whether it was recorded in the town (its page is then told
 * the zoo's open plots too); no ids when it is not a file. Its hash is checked first.
 */
export function replayFacts(body: string, sha256: string): {ids: string[]; town: boolean} {
    try {
        const bytes = Buffer.from(body, "base64");
        if (createHash("sha256").update(bytes).digest("hex") !== sha256) return {ids: [], town: false};
        const file = JSON.parse(gunzipSync(bytes).toString("utf8")) as {f?: string; island?: unknown; animal?: unknown; cast?: Array<{animal?: unknown}>; hunter?: {animal?: unknown} | null};
        if (file.f !== "ark-order-replay") return {ids: [], town: false};
        const ids = [file.animal, file.hunter?.animal, ...(Array.isArray(file.cast) ? file.cast.map((c) => c?.animal) : [])].filter((id): id is string => typeof id === "string" && UUID.test(id));
        return {ids: Array.from(new Set(ids)).slice(0, 16), town: file.island === "town"};
    } catch {
        return {ids: [], town: false};
    }
}

/** The ids alone. */
export function replayAnimalIds(body: string, sha256: string): string[] {
    return replayFacts(body, sha256).ids;
}

