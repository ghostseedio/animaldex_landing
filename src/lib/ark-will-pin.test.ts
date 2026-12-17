/**
 * ORDERS (lane orders-chat, web twin, 2026-12-18): the web's copy of the Ark will engine is the Deno source's, with three
 * mechanical rewrites (this repo's TypeScript 4.9.5 cannot read `.ts` import specifiers, JSON import attributes or
 * `export type *`). src/ark-scene/will/PIN.json holds the hash of each web file AND of its Deno source; this test checks
 * the web files, undoes the rewrites and checks the source hashes, so the copy can never drift from AnimalDex's
 * supabase/functions/_shared/ark-will/ without a re-pin (scripts/sync-orders-from-app.sh). Same idea as the forestry
 * pin in ark-forestry.test.ts.
 */
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {test} from "node:test";

const ROOT = "src/ark-scene";
const pin = JSON.parse(readFileSync(`${ROOT}/will/PIN.json`, "utf8")) as {files: Record<string, {web: string; source: string}>};
const sha = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** The Deno source's text from the web file's: put back what scripts/sync-orders-from-app.sh took out. */
export function undoWillRewrites(name: string, text: string): string {
    let out = text.replace(/(from\s+")(\.{1,2}\/[^"]+?)(")/g, (_m, a: string, b: string, c: string) =>
        b.endsWith(".json") ? `${a}${b}${c} with { type: "json" }` : `${a}${b}.ts${c}`
    );
    if (name === "will/index.ts") out = out.replace('export * from "./types.ts"', 'export type * from "./types.ts"');
    return out;
}

test("pin: the will engine's web files are the pinned ones, and undo to the Deno source's exact bytes", () => {
    const names = Object.keys(pin.files);
    assert.ok(names.length >= 14, `${names.length} files pinned`);
    for (const name of names) {
        const file = `${ROOT}/${name}`;
        assert.ok(existsSync(file), `${name} is missing: re-run scripts/sync-orders-from-app.sh`);
        const bytes = readFileSync(file);
        assert.equal(sha(bytes), pin.files[name].web, `${name} changed here: change it in AnimalDex, re-run scripts/sync-orders-from-app.sh and re-pin`);
        const source = name.endsWith(".ts") ? undoWillRewrites(name, bytes.toString("utf8")) : bytes;
        assert.equal(sha(source), pin.files[name].source, `${name} no longer undoes to the Deno source it was pinned from`);
    }
});

test("pin: no file beside the pinned ones, and none still carries a syntax the web's TypeScript cannot read", () => {
    for (const dir of ["will", "ark-ecology"]) {
        const pinned = new Set(Object.keys(pin.files).filter((name) => name.startsWith(`${dir}/`)).map((name) => name.slice(dir.length + 1)));
        for (const file of readdirSync(`${ROOT}/${dir}`)) {
            // (ark-ecology/types.ts is the web's own small stand-in for the engine's types, written by the sync script.)
            if (file === "PIN.json" || (dir === "ark-ecology" && file === "types.ts")) continue;
            assert.ok(pinned.has(file), `${dir}/${file} is not pinned`);
            if (file.endsWith(".ts")) {
                const text = readFileSync(`${ROOT}/${dir}/${file}`, "utf8");
                assert.equal(/from\s+"\.{1,2}\/[^"]+\.ts"/.test(text), false, `${dir}/${file} has a .ts specifier`);
                assert.equal(/with \{ type: "json" \}/.test(text), false, `${dir}/${file} has a JSON import attribute`);
                assert.equal(/export type \* from/.test(text), false, `${dir}/${file} has export type *`);
            }
        }
    }
});

test("the engine runs here: a sea otter judges a spin, from the species table", async () => {
    const {judgeOrder} = await import("@/ark-scene/will/judge");
    const {profileOf} = await import("@/ark-scene/will/species");
    const profile = profileOf("otter-1", "sea-otter");
    assert.ok(profile);
    const decision = judgeOrder(
        {is_order: true, act: "spin", count: 10, tone: "kind"},
        profile,
        {energy: 1, hunger: 0, stage: "adult", steered: false, dormant: false, zone: "seashore", hunters_here: false, predators_near: [], group_n: 6, hazards: []},
        {trust: 0.6, false_alarms: 0, true_alarms: 0, harmful: 0, false_streak: 0, gained_today: 0},
        {orders_today: 0, refusals_today: 0},
        4200
    );
    assert.equal(decision.decision, "accept");
    assert.equal(decision.plan.count, 10);
});
