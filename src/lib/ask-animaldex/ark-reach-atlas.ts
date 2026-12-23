// Web twin of AnimalDex supabase/functions/_shared/ark-reach-atlas.ts (hand-adapted: Node, not Deno). Order reach (lane ORDER-DISTANCE): the v3
// world's positions atlas for the chat's measure (`reach.ts` measureReach), read once per server instance from the copy the site serves
// (`public/ark/engine/`, content-addressed) and checked against its pinned sha-256 (the same pin as the app's WORLD_V3_FILES;
// `ark-orders-reach.test.ts` keeps them equal). Only the v3 world; anything else, or any failure: null (the chat then keeps the plain
// words and shows no distance). Reads the file beside the build first (no network); else the site's own address (ARK_WORLD_DATA_URL,
// default https://animaldex.app/ark/engine/). It also sets the kinds' daily-roam table (`search-ability.json`) the pace is read from.
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {gunzipSync} from "node:zlib";
import {type Atlas, decodeAtlas} from "@/ark-scene/positions/positions";
import {setSenseTable, senseTableReady, type SenseTable} from "@/ark-scene/senses";

/** The v3 atlas's pinned copy (the app's voyage-world/engine-deps.ts WORLD_V3_FILES["atlas-v3.json"]). */
export const ATLAS_V3_PIN = {file: "atlas-v3.97a144d2f0d5.json.gz", sha256: "97a144d2f0d5abc8e743d0c22e31e8a78d86e6ff7ef6fbb42b40c29f8c2367b4"};
const SENSE_FILE = "search-ability.json";
const DATA_URL = process.env.ARK_WORLD_DATA_URL || "https://animaldex.app/ark/engine/";

let atlasV3: Promise<Atlas | null> | null = null;

/** A file of the engine's data: from `public/ark/engine/` beside the build, else from the site's address. */
async function engineFile(name: string, fetcher: typeof fetch): Promise<Buffer> {
    try {
        return await readFile(path.join(process.cwd(), "public", "ark", "engine", name));
    } catch {
        const res = await fetcher(new URL(name, DATA_URL));
        if (!res.ok) throw new Error(`${name} ${res.status}`);
        return Buffer.from(await res.arrayBuffer());
    }
}

/** The daily-roam table, once (a failed read leaves every kind's pace to its class, as the engine's own fallback). */
async function loadSenses(fetcher: typeof fetch): Promise<void> {
    if (senseTableReady()) return;
    try {
        const table = JSON.parse((await engineFile(SENSE_FILE, fetcher)).toString("utf8")) as SenseTable;
        if (table && Array.isArray(table.order) && table.kinds && typeof table.kinds === "object") setSenseTable(table);
    } catch {
        // generic
    }
}

/** The world's atlas (v3 only; read and checked once per instance), or null. */
export function reachAtlas(layout: string, fetcher: typeof fetch = fetch): Promise<Atlas | null> {
    if (layout !== "v3") return Promise.resolve(null);
    atlasV3 ??= (async () => {
        const [gz] = await Promise.all([engineFile(ATLAS_V3_PIN.file, fetcher), loadSenses(fetcher)]);
        const bytes = gunzipSync(gz);
        if (createHash("sha256").update(bytes).digest("hex") !== ATLAS_V3_PIN.sha256) throw new Error("atlas sha-256");
        return decodeAtlas(JSON.parse(bytes.toString("utf8")));
    })().catch((error) => {
        console.warn("order reach atlas unavailable", error instanceof Error ? error.message : String(error));
        atlasV3 = null;
        return null;
    });
    return atlasV3;
}

/** reachAtlas, but null when it takes longer than `ms` (a cold instance's first read): the chat never waits on it past that. */
export function reachAtlasWithin(layout: string, ms = 2500, fetcher: typeof fetch = fetch): Promise<Atlas | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
    });
    return Promise.race([reachAtlas(layout, fetcher), late]).finally(() => clearTimeout(timer));
}

/** For tests: forget the loaded atlas. */
export function resetReachAtlas(): void {
    atlasV3 = null;
}
