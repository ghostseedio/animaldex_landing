import "server-only";

import {readdir} from "node:fs/promises";
import path from "node:path";

const SHOT = /^shot-[\w-]+\.(?:webp|jpe?g|png|avif)$/i;
const FOLDER = "images/home/roblox";

/**
 * Real in-game screenshots of the Roblox experience, picked up from `public/images/home/roblox/shot-*.{webp,jpg,png,avif}`
 * (up to three, in name order). None there yet: an empty list, and the band shows the brand mark instead.
 */
export async function readRobloxShots(limit = 3): Promise<string[]> {
    try {
        const names = await readdir(path.join(process.cwd(), "public", FOLDER));
        return names.filter((name) => SHOT.test(name)).sort((a, b) => a.localeCompare(b, "en", {numeric: true})).slice(0, limit).map((name) => `/${FOLDER}/${name}`);
    } catch {
        return [];
    }
}
