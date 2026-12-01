/**
 * WORLD-LAYOUT: prints (or with --write records) the v2 wild island's fingerprint (`src/lib/ark-world-v2-fingerprint.ts`).
 *   npx tsx scripts/ark-world-v2-fingerprint.mts [--write]
 */
import "../src/lib/ark-world-v2-first";
import {writeFileSync} from "node:fs";
import {v2Fingerprint} from "../src/lib/ark-world-v2-fingerprint";

const print = v2Fingerprint();
if (process.argv.includes("--write")) writeFileSync(new URL("../src/lib/ark-world-v2-fingerprint.json", import.meta.url), JSON.stringify(print, null, 2) + "\n");
console.log(JSON.stringify(print, null, 2));
