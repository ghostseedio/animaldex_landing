import {appendFileSync, existsSync, mkdirSync, readFileSync} from "node:fs";
import path from "node:path";

/**
 * C34-MINISTORY's spend ledger: one JSON line per paid call (voice, wording) in `costs.jsonl`, and the lane's cap
 * ($5 total, coordinator 12-09). Every paid call asks `arkStoryCanSpend` first and is written with `logArkStoryCost`.
 */

export const ARK_STORY_COST_CAP_USD = 5;
export const ARK_STORY_COSTS_FILE = process.env.ARK_STORY_COSTS?.trim() || "/Users/lennybeadle/AnimalDex-work/c34-ministory/costs.jsonl";

/** Prices (USD) the ledger uses. Google Chirp 3 HD: $30 / 1M characters. ElevenLabs Starter: $5 a month for 40,000
 * characters. Claude Haiku 5.5: $0.10 / $0.50 per 1M input / output tokens. */
export const ARK_STORY_PRICES = {googleChar: 30 / 1_000_000, elevenChar: 5 / 40_000, haikuIn: 0.1 / 1_000_000, haikuOut: 0.5 / 1_000_000};

export type ArkStoryCost = {at: string; what: "voice" | "words"; provider: string; event: string; units: number; unit: string; usd: number; note?: string};

export function arkStorySpent(file = ARK_STORY_COSTS_FILE): number {
    if (!existsSync(file)) return 0;
    return readFileSync(file, "utf8").split("\n").filter(Boolean).reduce((sum, text) => {
        try {
            return sum + (Number((JSON.parse(text) as ArkStoryCost).usd) || 0);
        } catch {
            return sum;
        }
    }, 0);
}

export function arkStoryCanSpend(usd: number, file = ARK_STORY_COSTS_FILE): boolean {
    return arkStorySpent(file) + usd <= ARK_STORY_COST_CAP_USD;
}

export function logArkStoryCost(entry: Omit<ArkStoryCost, "at">, file = ARK_STORY_COSTS_FILE): void {
    mkdirSync(path.dirname(file), {recursive: true});
    appendFileSync(file, `${JSON.stringify({at: new Date().toISOString(), ...entry, usd: Math.round(entry.usd * 1e6) / 1e6})}\n`);
}
