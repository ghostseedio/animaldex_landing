// Which acts done where an animal stands its rig can actually show (a clip of its own for at least one step, not just
// standing there): the room says an order it cannot show was not shown, and the chat server offers no such first choice
// (`ark-orders/first-choice.ts`). From the behaviour catalogue and the published rig sets' manifests (public files).
// usage: npx tsx scripts/ark-order-seen.mts   (writes src/ark-control/order-seen.json, copied byte for byte to AnimalDex
// supabase/functions/_shared/ark-orders/order-seen.json; run again when a rig set or order-acts.json changes)
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {actSteps, BUILTIN_ACTS} from "@/ark-control/order-plans";
import {rigBasesFrom, rigClip, type RigEntry, type RigManifest} from "@/ark-scene/rig-clips";
import {recipeClip} from "@/ark-scene/rig-player";

const models = "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
type Listed = {base: string; flight: boolean; species: Record<string, string>};
const listed: Listed[] = [];
for (const base of rigBasesFrom(models)) {
    const response = await fetch(`${base}/manifest.json`);
    if (response.ok) listed.push({base, ...((await response.json()) as {flight?: boolean; species: Record<string, string>}), } as Listed);
}
if (!listed.length) throw new Error("no rig manifest");

// RIGS=<file>: what each rig file said is kept there (an address carries its version, so it never changes), and read from there next time.
const kept: Record<string, RigEntry | null> = process.env.RIGS && existsSync(process.env.RIGS) ? JSON.parse(readFileSync(process.env.RIGS, "utf8")) : {};

/** A rig file's own entry, from its JSON chunk alone (the manifest only names its version). */
async function entryOf(url: string): Promise<RigEntry | null> {
    if (url in kept) return kept[url];
    const entry = await entryFrom(url);
    kept[url] = entry;
    return entry;
}
async function entryFrom(url: string): Promise<RigEntry | null> {
    for (let tries = 0; ; tries++) {
        try {
            const head = await fetch(url, {headers: {range: "bytes=0-19"}});
            if (!head.ok) throw new Error(`HTTP ${head.status}`);
            const length = new DataView(await head.arrayBuffer()).getUint32(12, true);
            const body = await fetch(url, {headers: {range: `bytes=20-${19 + length}`}});
            if (body.status !== 206) throw new Error(`HTTP ${body.status}`);
            return ((JSON.parse(await body.text()) as {extras?: {ark_rig?: {rig?: unknown}}}).extras?.ark_rig?.rig ?? null) as RigEntry | null;
        } catch (error) {
            if (tries >= 4) throw new Error(`${url}: ${(error as Error).message}`);
            await new Promise((r) => setTimeout(r, 1000 * (tries + 1)));
        }
    }
}

/** The set a page would draw this kind from: the first listing it whose file has a rig worth playing. */
async function rigSet(slug: string): Promise<RigManifest | null> {
    for (const set of listed) {
        const version = set.species[slug];
        if (!version) continue;
        const entry = await entryOf(`${set.base}/${encodeURIComponent(slug)}/${encodeURIComponent(version)}.rig.glb`);
        if (entry && (entry.state === "passed" || entry.state === "partial")) return {flight: set.flight, species: {[slug]: entry}} as RigManifest;
    }
    return null;
}

// Standing there, however it is named, shows nothing was done. (A jump, a turn and a walk are the body moving: no clip asked.)
const STILL = new Set(["idle", "rest", "freeze", "perch"]);
const NOT_HELD = new Set(["stay", "jump"]);
// An act is seen when it itself is: not the look round before it, nor the lying down after it. (26 Dec 2026, a gecko told to roll over lay down
// and said "I did it": 298 kinds rolled so, 537 stretched and yawned so, 578 kinds of birds took a bath by preening on dry ground.)
const AROUND = new Set(["scan", "idle", "rest", "freeze", "perch", "incubate"]);
const THE_ACT: Readonly<Record<string, readonly string[]>> = {
    roll: ["roll", "dust_bathe"], pounce: ["leap"], bathe: ["bathe", "shake"], dust_bathe: ["dust_bathe"], root_dig: ["dig"]
};
/** The movements that are the act itself, step by step; an act that is nothing but standing about: all it has. */
function itself(slug: string, id: string): ReadonlyArray<readonly string[]> {
    const steps = (actSteps(slug, id)?.steps ?? []).map((step) => step.clips);
    const named = THE_ACT[id];
    const real = named ? steps.map((clips) => clips.filter((c) => named.includes(c))).filter((clips) => clips.length) : steps.filter((clips) => !clips.every((c) => AROUND.has(c)));
    return real.length ? real : steps;
}
const own = (JSON.parse(readFileSync("src/ark-control/order-acts.json", "utf8")) as {species: Record<string, string>}).species;
const slugs = Array.from(new Set([...Object.keys(own), ...listed.flatMap((s) => Object.keys(s.species))])).sort();
const rigs = new Map<string, RigManifest | null>();
let next = 0;
await Promise.all(Array.from({length: 12}, async () => {
    while (next < slugs.length) {
        const slug = slugs[next++];
        rigs.set(slug, await rigSet(slug));
    }
}));
if (process.env.RIGS) writeFileSync(process.env.RIGS, JSON.stringify(kept));
// The clips the 3D page adds to a rig after it loads (`act-clips.ts`), by species.
const added: Record<string, {act_clips?: Array<{name: string}>}> = ((await (await fetch(`${rigBasesFrom(models).find((b) => /\/v3$/.test(b))}/act-clips.json`)).json()) as {species: Record<string, {act_clips?: Array<{name: string}>}>}).species;
if (!Object.keys(added).length) throw new Error("no act clips");
const species: Record<string, string> = {};
const sure: Record<string, string> = {};
const kinds = new Map<string, {asked: number; unseen: number}>();
let without = 0;
let some = 0;
for (const slug of slugs) {
    const set = rigs.get(slug) ?? null;
    if (!set) without++;
    const ids = Array.from(new Set([...(own[slug]?.split(",").map((row) => row.split(":")[0]) ?? []), ...BUILTIN_ACTS.filter((id) => !NOT_HELD.has(id))]));
    const plan = (set?.species[slug] as {plan?: string} | undefined)?.plan;
    const filed = (name: string) => Boolean(rigClip(set, slug, name));
    // Anything any page might play: the file's clips, the ones added after loading, and a four-legged rig's lie posed at
    // load (whether it passes its check is only known once loaded: counted, so nothing is wrongly said not to show).
    const clips3d = new Set((added[slug]?.act_clips ?? []).map((c) => c.name).concat(set && plan === "quadruped" ? ["lie", "lie_down"] : []));
    const any = (name: string) => filed(name) || clips3d.has(name);
    const moves = (has: (name: string) => boolean) => ids.filter((id) => itself(slug, id).some((clips) => clips.some((clip) => {
        const found = has(clip) ? clip : recipeClip(clip, has, plan)?.name;
        return found !== undefined && !STILL.has(found);
    })));
    const shown = moves(any);
    species[slug] = shown.join(",");
    sure[slug] = moves(filed).join(",");
    if (shown.length < ids.length) some++;
    for (const id of ids) {
        const k = kinds.get(BUILTIN_ACTS.includes(id) ? id : "(own moves)") ?? {asked: 0, unseen: 0};
        k.asked++;
        if (!shown.includes(id)) k.unseen++;
        kinds.set(BUILTIN_ACTS.includes(id) ? id : "(own moves)", k);
    }
}
writeFileSync("src/ark-control/order-seen.json", `${JSON.stringify({about: "Generated by scripts/ark-order-seen.mts: per kind, the acts done where it stands that could show (species: any clip any page may play; sure: clips in its own rig file).", species, sure})}\n`);
const total = Array.from(kinds.values()).reduce((t, k) => ({asked: t.asked + k.asked, unseen: t.unseen + k.unseen}), {asked: 0, unseen: 0});
console.log(`kinds ${slugs.length}; with no rig at all ${without}; with at least one unseen act ${some}; act-kind pairs unseen ${total.unseen} of ${total.asked}`);
for (const [id, k] of Array.from(kinds.entries()).sort((a, b) => b[1].unseen - a[1].unseen)) console.log(`  ${id}: ${k.unseen} of ${k.asked}`);
