import island from "@/data/one-ark-island.json";
import {writeDots} from "@/components/ark-week/picture";

/**
 * Where a place of the island (in metres, as the server says it) lies on the island's picture: the numbers of the camera that took the picture
 * and how high the ground is, the same file as in the apps (one-ark-island.json).
 */
const {heights, matrix: m, w, h} = island;
const ground = Buffer.from(heights.data, "base64");

function height(x: number, z: number): number {
    const step = (metres: number) => {
        const along = Math.min(Math.max((metres - heights.from) / heights.step, 0), heights.n - 1), index = Math.min(Math.floor(along), heights.n - 2);
        return [index, along - index];
    };
    const [i, u] = step(x), [j, v] = step(z), at = (a: number, b: number) => (ground[b * heights.n + a] ?? 0) * heights.unit;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

export function onPicture(x: number, z: number): [number, number] {
    const y = height(x, z), d = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / d + 1) / 2) * w, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / d) / 2) * h];
}

/**
 * The server's `at` (two bytes each: a byte times `step`, plus `from`, is metres) as the page's dots. They come in steps of four metres and would
 * stand in rows, so each one stands somewhere in its own step, and always at the same point of it.
 */
export function dotsOf(at: string, from: number, step: number): string {
    const bytes = Buffer.from(at, "base64"), count = Math.floor(bytes.length / 2), dots = new Float32Array(count * 2);
    for (let i = 0, again = 0; i < count; i += 1) {
        const a = bytes[i * 2], b = bytes[i * 2 + 1];
        again = i > 0 && a === bytes[i * 2 - 2] && b === bytes[i * 2 - 1] ? again + 1 : 0;
        const seed = ((a * 73_856_093) ^ (b * 19_349_663) ^ (again * 83_492_791)) >>> 0, somewhere = (shift: number) => ((seed >>> shift) % 97) / 96 - 0.5;
        dots.set(onPicture(from + step * (a + somewhere(3)), from + step * (b + somewhere(11))), i * 2);
    }
    return Buffer.from(writeDots(dots, count)).toString("base64");
}
