import "@/lib/ark-world-v2-first";
import assert from "node:assert/strict";
import test from "node:test";
import {setArkWorld} from "@/ark-scene/world";
import {wildGroundArrays, wildGroundBlock, type GroundRange} from "@/ark-scene/islands/wild/render/ground";
import {WILD_CHUNK_SEGMENTS, WILD_SEGMENTS} from "@/ark-scene/islands/wild/frame";

/**
 * WORLD-LAYOUT streaming (a): a block of the wild ground built on its own (`wildGroundBlock`, what a tile is built from
 * when it comes into view) is the whole island's arrays (`wildGroundArrays`) at those vertices, to the bit: positions,
 * normals, uvs, colours (with their occlusion), layers, rock, depth, fresh levels and the fresh bed. On v2 and v3; at the
 * island's corners and edges (the border clamped), inside, and on blocks that are not a chunk.
 */

const KEYS = ["positions", "normals", "uvs", "colors", "layers", "layers2", "rock", "depth", "freshLevels", "freshBed"] as const;

for (const world of ["v2", "v3"] as const) {
    test(`${world}: a ground block is the whole ground's arrays at its vertices, to the bit`, () => {
        setArkWorld(world);
        const whole = wildGroundArrays();
        const size = WILD_SEGMENTS + 1;
        assert.equal(whole.size, size);
        const c = WILD_CHUNK_SEGMENTS;
        const mid = Math.floor(WILD_SEGMENTS / c / 2) * c;
        const ranges: GroundRange[] = [
            {col0: 0, col1: c, row0: 0, row1: c},
            {col0: WILD_SEGMENTS - c, col1: WILD_SEGMENTS, row0: WILD_SEGMENTS - c, row1: WILD_SEGMENTS},
            {col0: mid, col1: mid + c, row0: mid, row1: mid + c},
            {col0: mid - c, col1: mid, row0: mid + c, row1: mid + 2 * c},
            {col0: 1, col1: 7, row0: WILD_SEGMENTS - 2, row1: WILD_SEGMENTS},
            {col0: mid + 5, col1: mid + 17, row0: mid - 9, row1: mid + 2}
        ];
        for (const range of ranges) {
            const block = wildGroundBlock(range);
            const columns = range.col1 - range.col0 + 1;
            assert.equal(block.size, columns);
            assert.equal(block.rows, range.row1 - range.row0 + 1);
            for (const key of KEYS) {
                const a = whole[key];
                const b = block[key];
                const per = a.length / (size * size);
                assert.equal(b.length, per * columns * block.rows, key);
                let differ = 0;
                let first = "";
                for (let row = range.row0; row <= range.row1; row++) {
                    for (let column = range.col0; column <= range.col1; column++) {
                        const i = row * size + column;
                        const j = (row - range.row0) * columns + (column - range.col0);
                        for (let k = 0; k < per; k++) {
                            if (Object.is(a[i * per + k], b[j * per + k])) continue;
                            differ++;
                            first ||= `${key}[${row},${column}][${k}] ${a[i * per + k]} vs ${b[j * per + k]}`;
                        }
                    }
                }
                assert.equal(differ, 0, `${world} ${JSON.stringify(range)}: ${differ} values differ, first ${first}`);
            }
        }
        setArkWorld("v2");
    });
}
