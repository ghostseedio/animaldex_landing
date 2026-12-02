/**
 * WORLD-LAYOUT stage 5 (coordinator, 2026-12-02): atlas v4 through the v5 module answers byte for byte as it did
 * through v4's. The digest of homeCentre, homeOf and forayAt for every species of atlas.json, every zone it lives in,
 * several slots and ranks, and a few steps of its foray: made with POSITIONS_VERSION 4's positions.ts and pinned in
 * `ark-positions-v4-answers.test.ts`.
 */
import {createHash} from "node:crypto";
import * as P from "@/ark-scene/positions/positions";

const SLOTS = [0, 1, 2, 3, 5, 17, 60, 143, 294, 1209, 2999];
const STEPS = [0, 1, 7, 96, 1001];

/** The sheet as POSITIONS_VERSION 4 had it (5 adds `habitats`, empty for an atlas without bands). */
function v4Sheet(sheet: P.Sheet): Omit<P.Sheet, "habitats"> {
    const {habitats, ...v4} = sheet;
    if (habitats.length) throw new Error("an atlas v4 sheet with habitat bands");
    return v4;
}

export function v4AnswersDigest(atlasJson: unknown): {digest: string; cases: number} {
    const atlas = P.decodeAtlas(atlasJson);
    const hash = createHash("sha256");
    let cases = 0;
    const f = (v: number) => (Object.is(v, -0) ? 0 : v).toString();
    for (const island of Object.keys(atlas.islands).sort()) {
        const isl = atlas.islands[island];
        for (const slug of Object.keys(isl.species).sort()) {
            const row = isl.species[slug];
            for (let k = 1; k + 2 < row.length; k += 3) {
                const zone = atlas.zones[row[k]];
                if (zone === undefined) continue;
                for (const slot of SLOTS) {
                    for (const rank of [0, 2]) {
                        const ref = {island, zone, slug, speciesId: `sp-${slug}`, slot, rank};
                        const centre = P.homeCentre(atlas, ref);
                        const home = P.homeOf(atlas, ref);
                        hash.update(`${island}|${slug}|${zone}|${slot}|${rank}|`);
                        hash.update(centre ? `${f(centre.x)},${f(centre.z)}|` : "null|");
                        if (!home) {
                            hash.update("nohome\n");
                            continue;
                        }
                        hash.update(`${home.island},${f(home.x)},${f(home.z)},${f(home.r)},${JSON.stringify(v4Sheet(home.sheet))}|`);
                        const id = `a-${slug}-${slot}-${rank}`;
                        for (const step of STEPS) {
                            const p = P.forayAt(atlas, home, id, step);
                            hash.update(`${f(p.x)},${f(p.z)};`);
                        }
                        hash.update("\n");
                        cases++;
                    }
                }
            }
        }
    }
    return {digest: hash.digest("hex"), cases};
}
