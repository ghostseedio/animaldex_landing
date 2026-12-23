// The apps' Ark panel's big scripts, brotli'd once at quality 11 beside themselves (`<name>.br`), for the server to send
// as they are (src/lib/ark-static-server.ts). Only in the image's build (ARK_STAMP_EMBED=1): quality 11 takes some 15 s
// of one core per big script. Anywhere else a leftover `.br` is removed, so it can never outlive its script.
import {readFile, rm, writeFile} from "node:fs/promises";
import path from "node:path";
import {promisify} from "node:util";
import {brotliCompress, brotliDecompress, constants} from "node:zlib";

export const ARK_PRECOMPRESSED = ["ark-scene.js", "ark-ui.js", "ark-prebuild-places-worker.js", "ark-town-worker.js"];

export async function precompressArk(dir, on) {
    await Promise.all(ARK_PRECOMPRESSED.map(async (name) => {
        const file = path.join(dir, name);
        await rm(`${file}.br`, {force: true});
        if (!on) return;
        const plain = await readFile(file);
        const packed = await promisify(brotliCompress)(plain, {params: {[constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: plain.length}});
        if (!plain.equals(await promisify(brotliDecompress)(packed))) throw new Error(`ark-precompress: ${name}.br does not decompress to ${name}`);
        await writeFile(`${file}.br`, packed);
        console.log(`public/ark/${name}.br: ${(packed.length / 1024).toFixed(0)} KB (from ${(plain.length / 1024).toFixed(0)} KB)`);
    }));
}
