/**
 * WORLD-LAYOUT (docs/ark/world-layout/PLAN.md §1.2, §3.1): the wild island's biomes measured on a layout, the same probe
 * for v2 and v3 so the two can be read side by side. No WebGL: the generator's fields only.
 *
 *   ARK_WORLD=v3 npx tsx scripts/ark-wild-layout-measure.mts [out.json] [map.png]
 *
 * Land per zone (2 m grid), cold (the polar zone, or snow ground: over 52 m, the v2 probe's rule, and v3's own drawn
 * rule `snowGroundV3`), every cold cell's distance to the nearest hot-zone cell (desert, grassland, rainforest), the
 * steepest temperature fall over 10 m on land, the peak, the volcano's offset from the spine, the jungle's area, the
 * falls' drop, the ecotone widths.
 */

import {writeFileSync} from "node:fs";
import sharp from "sharp";
import {measureWildLayout} from "../src/ark-scene/islands/wild/layout-measure";

const world = process.env.ARK_WORLD ?? "v1";
const out = process.argv[2] ?? `/tmp/wild-${world}-measure.json`;
const png = process.argv[3] ?? `/tmp/wild-${world}-map.png`;
const report = await measureWildLayout(out, png, (path, text) => writeFileSync(path, text), async (raw, n, path) => {
    await sharp(raw, {raw: {width: n, height: n, channels: 3}}).png().toFile(path);
});
console.log(JSON.stringify(report, null, 2));
console.log(`map: ${png}`);
