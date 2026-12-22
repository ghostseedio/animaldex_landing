#!/usr/bin/env node
/**
 * The stage's world choice, checked (development only; it opens Chrome): the default stage stands on v3, the live /ark's
 * wild island (the plunge pool below the giant waterfall, about 15 m up at -37,-106), and ARK_STAGE_WORLD=v1 on the retired
 * compact island (the pond's holt bank, under a metre up at -17,6). Exits 1 on a mismatch.
 *
 *   node scripts/ark-story-director/longform/stage-world-check.mjs
 */
import {openStage, stageWorld} from "../stage-page.mjs";

const cases = [{world: undefined, want: "v3", at: [-37, -106], lo: 8, hi: 25}, {world: "v1", want: "v1", at: [-17, 6], lo: 0.2, hi: 1.5}];
let bad = 0;
for (const c of cases) {
    const world = stageWorld(c.world);
    if (world !== c.want) {
        console.log(`FAIL stageWorld(${c.world}) = ${world}, want ${c.want}`);
        bad++;
        continue;
    }
    const {page, close} = await openStage({ownGroups: true, zone: "river_lake", hours: 9, date: 1781107200, cast: [{slug: "smooth-coated-otter", name: "a"}]}, {quality: "low", width: 640, height: 360, world});
    const g = await page.evaluate(([x, z]) => window.__tales.ground(x, z), c.at);
    await close();
    const ok = g >= c.lo && g <= c.hi;
    console.log(`${ok ? "ok  " : "FAIL"} world ${world}: ground at ${c.at} = ${g.toFixed(2)} m (want ${c.lo}-${c.hi})`);
    if (!ok) bad++;
}
process.exit(bad ? 1 : 0);
