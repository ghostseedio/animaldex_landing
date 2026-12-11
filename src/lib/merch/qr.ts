/**
 * Minimal QR Code encoder (byte mode, versions 1–40, all four ECC levels, automatic mask choice).
 * Written for the T-shirt print generator so the repo needs no new dependency. Follows ISO/IEC 18004
 * (the same structure as Project Nayuki's reference encoder). Returns the module matrix without a quiet zone.
 */

export type QrEcc = "L" | "M" | "Q" | "H";

const ECC_FORMAT_BITS: Record<QrEcc, number> = {L: 1, M: 0, Q: 3, H: 2};
const ECC_INDEX: Record<QrEcc, number> = {L: 0, M: 1, Q: 2, H: 3};

// [ecc][version] — codewords per block for error correction, and number of blocks.
const ECC_CODEWORDS_PER_BLOCK: number[][] = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
];
const NUM_ERROR_CORRECTION_BLOCKS: number[][] = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
];

function numRawDataModules(ver: number): number {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
        const numAlign = Math.floor(ver / 7) + 2;
        result -= (25 * numAlign - 10) * numAlign - 55;
        if (ver >= 7) result -= 36;
    }
    return result;
}

function numDataCodewords(ver: number, ecc: QrEcc): number {
    const e = ECC_INDEX[ecc];
    return Math.floor(numRawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[e][ver] * NUM_ERROR_CORRECTION_BLOCKS[e][ver];
}

function gfMultiply(x: number, y: number): number {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >>> 7) * 0x11d);
        z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xff;
}

function rsDivisor(degree: number): number[] {
    const result: number[] = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
        for (let j = 0; j < result.length; j++) {
            result[j] = gfMultiply(result[j], root);
            if (j + 1 < result.length) result[j] ^= result[j + 1];
        }
        root = gfMultiply(root, 0x02);
    }
    return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
    const result: number[] = divisor.map(() => 0);
    for (const b of data) {
        const factor = b ^ (result.shift() as number);
        result.push(0);
        divisor.forEach((coef, i) => {
            result[i] ^= gfMultiply(coef, factor);
        });
    }
    return result;
}

function alignmentPositions(ver: number): number[] {
    if (ver === 1) return [];
    const numAlign = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result = [6];
    for (let pos = ver * 4 + 10; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
}

/** Encode text (UTF-8, byte mode). Returns rows of booleans (true = dark), no quiet zone. */
export function encodeQr(text: string, ecc: QrEcc = "M"): boolean[][] {
    const bytes = Array.from(new TextEncoder().encode(text));

    let version = 1;
    for (; version <= 40; version++) {
        const ccBits = version <= 9 ? 8 : 16;
        const needed = 4 + ccBits + bytes.length * 8;
        if (needed <= numDataCodewords(version, ecc) * 8) break;
    }
    if (version > 40) throw new Error("qr_data_too_long");

    // Bit stream.
    const bits: number[] = [];
    const push = (val: number, len: number) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    push(0x4, 4);
    push(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) push(b, 8);
    const capacityBits = numDataCodewords(version, ecc) * 8;
    push(0, Math.min(4, capacityBits - bits.length));
    push(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);
    const dataCodewords: number[] = [];
    for (let i = 0; i < bits.length; i += 8) {
        let v = 0;
        for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
        dataCodewords.push(v);
    }

    // Error correction + interleave.
    const e = ECC_INDEX[ecc];
    const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[e][version];
    const blockEccLen = ECC_CODEWORDS_PER_BLOCK[e][version];
    const rawCodewords = Math.floor(numRawDataModules(version) / 8);
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);
    const divisor = rsDivisor(blockEccLen);
    const blocks: number[][] = [];
    for (let i = 0, k = 0; i < numBlocks; i++) {
        const dat = dataCodewords.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
        k += dat.length;
        const eccBytes = rsRemainder(dat, divisor);
        if (i < numShortBlocks) dat.push(0);
        blocks.push(dat.concat(eccBytes));
    }
    const allCodewords: number[] = [];
    for (let i = 0; i < blocks[0].length; i++) {
        blocks.forEach((block, j) => {
            if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) allCodewords.push(block[i]);
        });
    }

    // Matrix.
    const size = version * 4 + 17;
    const modules: boolean[][] = Array.from({length: size}, () => new Array<boolean>(size).fill(false));
    const isFunction: boolean[][] = Array.from({length: size}, () => new Array<boolean>(size).fill(false));
    const setFn = (x: number, y: number, dark: boolean) => {
        modules[y][x] = dark;
        isFunction[y][x] = true;
    };

    for (let i = 0; i < size; i++) {
        setFn(6, i, i % 2 === 0);
        setFn(i, 6, i % 2 === 0);
    }
    const finder = (x: number, y: number) => {
        for (let dy = -4; dy <= 4; dy++) {
            for (let dx = -4; dx <= 4; dx++) {
                const dist = Math.max(Math.abs(dx), Math.abs(dy));
                const xx = x + dx;
                const yy = y + dy;
                if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, dist !== 2 && dist !== 4);
            }
        }
    };
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    const align = alignmentPositions(version);
    const n = align.length;
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
            if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
            for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) setFn(align[i] + dx, align[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
            }
        }
    }

    const drawFormat = (mask: number) => {
        const data = (ECC_FORMAT_BITS[ecc] << 3) | mask;
        let rem = data;
        for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        const fbits = ((data << 10) | rem) ^ 0x5412;
        const bit = (i: number) => ((fbits >>> i) & 1) !== 0;
        for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
        setFn(8, 7, bit(6));
        setFn(8, 8, bit(7));
        setFn(7, 8, bit(8));
        for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
        for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
        for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
        setFn(8, size - 8, true);
    };
    drawFormat(0); // reserve

    if (version >= 7) {
        let rem = version;
        for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const vbits = (version << 12) | rem;
        for (let i = 0; i < 18; i++) {
            const dark = ((vbits >>> i) & 1) !== 0;
            const a = size - 11 + (i % 3);
            const b = Math.floor(i / 3);
            setFn(a, b, dark);
            setFn(b, a, dark);
        }
    }

    // Data placement (zigzag).
    let idx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            for (let j = 0; j < 2; j++) {
                const x = right - j;
                const upward = ((right + 1) & 2) === 0;
                const y = upward ? size - 1 - vert : vert;
                if (!isFunction[y][x] && idx < allCodewords.length * 8) {
                    modules[y][x] = ((allCodewords[idx >>> 3] >>> (7 - (idx & 7))) & 1) !== 0;
                    idx++;
                }
            }
        }
    }

    const maskFn = (mask: number, x: number, y: number): boolean => {
        switch (mask) {
            case 0: return (x + y) % 2 === 0;
            case 1: return y % 2 === 0;
            case 2: return x % 3 === 0;
            case 3: return (x + y) % 3 === 0;
            case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
            case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
            case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
            default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
        }
    };
    const applyMask = (mask: number) => {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                if (!isFunction[y][x] && maskFn(mask, x, y)) modules[y][x] = !modules[y][x];
            }
        }
    };

    const penalty = (): number => {
        let result = 0;
        const runPenalty = (line: boolean[]) => {
            let score = 0;
            let runColor = line[0];
            let run = 1;
            for (let i = 1; i <= line.length; i++) {
                if (i < line.length && line[i] === runColor) {
                    run++;
                } else {
                    if (run >= 5) score += 3 + (run - 5);
                    if (i < line.length) {
                        runColor = line[i];
                        run = 1;
                    }
                }
            }
            // Finder-like patterns 1:1:3:1:1 with 4 light on either side.
            const pat = [true, false, true, true, true, false, true];
            for (let i = 0; i + 7 <= line.length; i++) {
                if (pat.every((v, k) => line[i + k] === v)) {
                    const before = i >= 4 && [1, 2, 3, 4].every((k) => !line[i - k]);
                    const after = i + 11 <= line.length && [7, 8, 9, 10].every((k) => !line[i + k]);
                    if (before || after) score += 40;
                }
            }
            return score;
        };
        for (let y = 0; y < size; y++) result += runPenalty(modules[y]);
        for (let x = 0; x < size; x++) result += runPenalty(modules.map((row) => row[x]));
        for (let y = 0; y < size - 1; y++) {
            for (let x = 0; x < size - 1; x++) {
                const c = modules[y][x];
                if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
            }
        }
        let dark = 0;
        for (const row of modules) for (const m of row) if (m) dark++;
        const total = size * size;
        const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
        result += Math.max(0, k) * 10;
        return result;
    };

    let bestMask = 0;
    let bestPenalty = Infinity;
    for (let mask = 0; mask < 8; mask++) {
        applyMask(mask);
        drawFormat(mask);
        const p = penalty();
        if (p < bestPenalty) {
            bestPenalty = p;
            bestMask = mask;
        }
        applyMask(mask); // undo (XOR)
    }
    applyMask(bestMask);
    drawFormat(bestMask);
    return modules;
}

/** SVG path data for the dark modules, one unit per module, offset by `quiet` modules. */
export function qrPath(modules: boolean[][], quiet = 0): string {
    const parts: string[] = [];
    modules.forEach((row, y) => {
        let x = 0;
        while (x < row.length) {
            if (!row[x]) {
                x++;
                continue;
            }
            const start = x;
            while (x < row.length && row[x]) x++;
            parts.push(`M${start + quiet} ${y + quiet}h${x - start}v1h${start - x}z`);
        }
    });
    return parts.join("");
}
