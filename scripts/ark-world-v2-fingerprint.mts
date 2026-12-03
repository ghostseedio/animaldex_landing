/**
 * WORLD-LAYOUT: prints (or with --write records) the v2 wild island's fingerprint (`src/lib/ark-world-v2-fingerprint.ts`).
 *   npx tsx scripts/ark-world-v2-fingerprint.mts [--write]
 */
import "../src/lib/ark-world-v2-first";
import {readFileSync, writeFileSync} from "node:fs";
import {v2Fingerprint} from "../src/lib/ark-world-v2-fingerprint";

const print = v2Fingerprint();
// Pinned per platform (Node's Math functions differ in the last bit between platforms): --write records this one's.
if (process.argv.includes("--write")) {
    const file = new URL("../src/lib/ark-world-v2-fingerprint.json", import.meta.url);
    const pins = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    pins[`${process.platform}-${process.arch}`] = print;
    writeFileSync(file, JSON.stringify(pins, null, 2) + "\n");
}
console.log(JSON.stringify(print, null, 2));
