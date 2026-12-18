import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";

/**
 * Order replays, lane R2 (`/api/ark/order-replay`): the ids of the animals a replay file draws, read on the server only
 * to look their species and models up in the public read. Server-side only (Node's zlib and crypto).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The ids a replay file draws (its subject, then its cast), or [] when it is not a file. Its hash is checked first. */
export function replayAnimalIds(body: string, sha256: string): string[] {
    try {
        const bytes = Buffer.from(body, "base64");
        if (createHash("sha256").update(bytes).digest("hex") !== sha256) return [];
        const file = JSON.parse(gunzipSync(bytes).toString("utf8")) as {f?: string; animal?: unknown; cast?: Array<{animal?: unknown}>};
        if (file.f !== "ark-order-replay") return [];
        const ids = [file.animal, ...(Array.isArray(file.cast) ? file.cast.map((c) => c?.animal) : [])].filter((id): id is string => typeof id === "string" && UUID.test(id));
        return Array.from(new Set(ids)).slice(0, 16);
    } catch {
        return [];
    }
}

