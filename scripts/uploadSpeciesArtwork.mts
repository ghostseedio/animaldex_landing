/**
 * Put new species pictures into the `animals` storage bucket.
 *
 * Operator-run, needs the service role key. Reads every folder of
 * `data/species-artwork/` and its `sources.tsv` (which photo a picture was made
 * from, and the further names it is stored under: the app and the website look
 * a picture up by the animal's page name as well as by its own name). A name
 * that already has a file is left as it is, so running this twice is harmless.
 *
 *   npx tsx scripts/uploadSpeciesArtwork.mts          upload what is missing
 *   npx tsx scripts/uploadSpeciesArtwork.mts --dry    only say what would go up
 *
 * Afterwards run `npm run refresh:species-artwork`, so that the statically
 * built pages know the new files too.
 */

import {existsSync, readFileSync, readdirSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = join(root, "data/species-artwork");
const BUCKET = "animals";
const dryRun = process.argv.includes("--dry");

for (const file of [".env.local", ".env"]) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    for (const line of readFileSync(path, "utf8").split("\n")) {
        const match = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
        if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
    }
}

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
if (!dryRun && (!url || !key)) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");

/** Stored name → picture. */
const pictures = new Map<string, Buffer>();
for (const folder of readdirSync(SOURCE).sort()) {
    const list = join(SOURCE, folder, "sources.tsv");
    if (!existsSync(list)) continue;
    for (const line of readFileSync(list, "utf8").trim().split("\n").slice(1)) {
        const [, file, alsoStoredAs] = line.split("\t");
        const picture = readFileSync(join(SOURCE, folder, file));
        if (picture.toString("latin1", 0, 4) !== "RIFF" || picture.toString("latin1", 8, 12) !== "WEBP") throw new Error(`${folder}/${file} is no webp picture`);
        for (const name of [file, ...alsoStoredAs.split(", ").filter(Boolean)]) {
            if (!/^[a-z0-9-]+\.webp$/.test(name)) throw new Error(`unusable file name ${name}`);
            pictures.set(name, picture);
        }
    }
}

const uploaded: string[] = [];
const present: string[] = [];
const failed: string[] = [];
for (const [name, picture] of pictures) {
    if (dryRun) {
        uploaded.push(name);
        continue;
    }
    const response = await fetch(`${url}/storage/v1/object/${BUCKET}/${name}`, {
        method: "POST",
        headers: {apikey: key!, Authorization: `Bearer ${key}`, "Content-Type": "image/webp", "Cache-Control": "max-age=3600", "x-upsert": "false"},
        body: new Uint8Array(picture)
    });
    if (response.ok) {
        uploaded.push(name);
        continue;
    }
    // Storage answers 400 with "Duplicate" (older) or 409 for a name that is taken.
    const answer = await response.text();
    if (response.status === 409 || /duplicate|already exists/i.test(answer)) present.push(name);
    else failed.push(`${name}: ${response.status} ${answer.slice(0, 160)}`);
}

console.log(`${dryRun ? "would upload" : "uploaded"} ${uploaded.length}: ${uploaded.join(" ")}`);
if (present.length) console.log(`already there, left alone ${present.length}: ${present.join(" ")}`);
if (failed.length) {
    console.error(`failed ${failed.length}:\n  ${failed.join("\n  ")}`);
    process.exit(1);
}
if (uploaded.length && !dryRun) console.log("Now run `npm run refresh:species-artwork`.");
