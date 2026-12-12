/**
 * Lane C34-TALES: try the film-only skin clean-up (`src/ark-scene/tales-skin.ts`) on a texture dumped from the page,
 * for its before and after.
 *   npx tsx scripts/ark-tales/flatten-skin.ts in.png out.png ['{"amount":0.9}']
 */
import sharp from "sharp";
import {flattenSmears, SKIN_FLATTEN_DEFAULT} from "../../src/ark-scene/tales-skin";

async function main() {
    const [src, dst, opts] = process.argv.slice(2);
    const {data, info} = await sharp(src).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    const share = flattenSmears(data, info.width, info.height, {...SKIN_FLATTEN_DEFAULT, ...(opts ? JSON.parse(opts) : {})});
    await sharp(data, {raw: {width: info.width, height: info.height, channels: 4}}).png().toFile(dst);
    console.log("touched", share.toFixed(3));
}
void main();
