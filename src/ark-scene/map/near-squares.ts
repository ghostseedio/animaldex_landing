/**
 * PERF audit 12-05 (phone first animal): "is any point listed so far nearer than the gap?", asked of the points in the
 * 3 × 3 squares about the one asked, not of the whole list. The spreads that ask it (`WaterCells.listFor`,
 * `MapPoints.launch`) took a quarter of the places worker's time on the live island, scanning lists thousands long per
 * cell. The same answer, to the bit: the gaps are never wider than a square, so every point the full scan could find
 * near lies in those squares, and each is tested with the caller's own test.
 */

type At = {x: number; z: number};

export class NearSquares<T extends At> {
    private squares = new Map<number, T[]>();

    /** `size`: the squares' side (m), at least the widest gap asked. */
    constructor(private readonly size: number) {}

    private key(i: number, j: number): number {
        return (i + 32768) * 65536 + (j + 32768);
    }

    add(point: T): void {
        const key = this.key(Math.floor(point.x / this.size), Math.floor(point.z / this.size));
        const square = this.squares.get(key);
        if (square) square.push(point);
        else this.squares.set(key, [point]);
    }

    /** Whether `near(point)` holds for a point added within `gap` (at most the squares' side) of (x, z). */
    any(x: number, z: number, gap: number, near: (point: T) => boolean): boolean {
        if (gap > this.size) throw new Error(`NearSquares: a gap of ${gap} m is wider than its ${this.size} m squares`);
        const i = Math.floor(x / this.size);
        const j = Math.floor(z / this.size);
        for (let di = -1; di <= 1; di++) {
            for (let dj = -1; dj <= 1; dj++) {
                const square = this.squares.get(this.key(i + di, j + dj));
                if (!square) continue;
                for (const point of square) if (near(point)) return true;
            }
        }
        return false;
    }
}
