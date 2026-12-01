/**
 * WORLD-LAYOUT: the wild island's layout measured (`scripts/ark-wild-layout-measure.mts` prints it and draws its map).
 * One module so a script's loader holds one copy of the scene's modules (an ESM entry importing several of them directly
 * can load `world.ts` twice).
 */

import {arkWorld} from "@/ark-scene/world";
import {sampleWildGround, wildZoneAt} from "@/ark-scene/islands/wild/ground";
import {SPINE, LAKE} from "@/ark-scene/islands/wild/fields";
import {CRATER} from "@/ark-scene/islands/wild/crater";
import {FALLS_LIP, FALLS_X, POOL} from "@/ark-scene/islands/wild/falls";
import {JUNGLE} from "@/ark-scene/islands/wild/jungle";
import {WILD_HALF} from "@/ark-scene/islands/wild/frame";
import {ecotoneWidths} from "@/ark-scene/islands/wild/summary";
import {habitatBandOf} from "@/ark-scene/islands/wild/habitat";

export async function measureWildLayout(out: string, png: string, write: (path: string, text: string) => void, toPng: (raw: Buffer, n: number, path: string) => Promise<void>): Promise<Record<string, unknown>> {
    const STEP = 2;
    const HALF = WILD_HALF;
    const N = Math.floor((HALF * 2) / STEP);
    const HOT = new Set(["desert", "grassland", "rainforest"]);
    const zoneGrid: string[] = new Array(N * N);
    const bandGrid: string[] = new Array(N * N);
    const tGrid = new Float32Array(N * N);
    const hGrid = new Float32Array(N * N);
    const area: Record<string, number> = {};
    const bands: Record<string, number> = {};
    const cell = (STEP * STEP) / 10000;
    let land = 0;
    let peak = {h: -Infinity, x: 0, z: 0};
    for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
            const x = -HALF + (i + 0.5) * STEP;
            const z = -HALF + (j + 0.5) * STEP;
            const s = sampleWildGround(x, z);
            const k = j * N + i;
            hGrid[k] = s.height;
            tGrid[k] = s.temperature;
            if (s.land < 0.5 && s.ice < 0.5) {
                zoneGrid[k] = "sea";
                continue;
            }
            land += cell;
            const zone = wildZoneAt(s);
            zoneGrid[k] = zone;
            area[zone] = (area[zone] ?? 0) + cell;
            const band = habitatBandOf(s, x, z);
            bandGrid[k] = band;
            bands[band] = (bands[band] ?? 0) + cell;
            if (s.height > peak.h) peak = {h: s.height, x, z};
        }
    }

    /** The distance (m) from every cell to the nearest cell of a set: a two-pass chamfer transform (3-4). */
    function distanceTo(inSet: (k: number) => boolean): Float32Array {
        const d = new Float32Array(N * N);
        for (let k = 0; k < N * N; k++) d[k] = inSet(k) ? 0 : 1e9;
        const a = 1;
        const b = Math.SQRT2;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const k = j * N + i;
            if (i > 0) d[k] = Math.min(d[k], d[k - 1] + a);
            if (j > 0) d[k] = Math.min(d[k], d[k - N] + a);
            if (i > 0 && j > 0) d[k] = Math.min(d[k], d[k - N - 1] + b);
            if (i < N - 1 && j > 0) d[k] = Math.min(d[k], d[k - N + 1] + b);
        }
        for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) {
            const k = j * N + i;
            if (i < N - 1) d[k] = Math.min(d[k], d[k + 1] + a);
            if (j < N - 1) d[k] = Math.min(d[k], d[k + N] + a);
            if (i < N - 1 && j < N - 1) d[k] = Math.min(d[k], d[k + N + 1] + b);
            if (i > 0 && j < N - 1) d[k] = Math.min(d[k], d[k + N - 1] + b);
        }
        for (let k = 0; k < N * N; k++) d[k] *= STEP;
        return d;
    }
    const toHot = distanceTo((k) => HOT.has(zoneGrid[k]));
    const COLD_BANDS = new Set(["snowfield", "glacier", "tundra", "polar_shore", "ice"]);
    const coldRules = {
        "polar zone": (k: number) => zoneGrid[k] === "polar",
        "snow over 52 m": (k: number) => zoneGrid[k] !== "sea" && hGrid[k] > 52,
        "cold band (v3 drawn)": (k: number) => COLD_BANDS.has(bandGrid[k])
    };
    const hotCold: Record<string, {cells: number; ha: number; nearest: number; under120: number; under40: number; where: {x: number; z: number} | null; hot: {x: number; z: number; zone: string} | null}> = {};
    for (const [name, rule] of Object.entries(coldRules)) {
        let cells = 0;
        let nearest = Infinity;
        let under120 = 0;
        let under40 = 0;
        let where: {x: number; z: number} | null = null;
        for (let k = 0; k < N * N; k++) {
            if (!rule(k)) continue;
            cells++;
            if (toHot[k] < nearest) {
                nearest = toHot[k];
                where = {x: -HALF + ((k % N) + 0.5) * STEP, z: -HALF + (Math.floor(k / N) + 0.5) * STEP};
            }
            if (toHot[k] < 120) under120++;
            if (toHot[k] < 40) under40++;
        }
        // (The hot cell nearest to that cold one, and its zone.)
        let hot: {x: number; z: number; zone: string} | null = null;
        if (where) {
            let best = Infinity;
            for (let k = 0; k < N * N; k++) {
                if (!HOT.has(zoneGrid[k])) continue;
                const hx = -HALF + ((k % N) + 0.5) * STEP;
                const hz = -HALF + (Math.floor(k / N) + 0.5) * STEP;
                const d = Math.hypot(hx - where.x, hz - where.z);
                if (d < best) {
                    best = d;
                    hot = {x: hx, z: hz, zone: zoneGrid[k]};
                }
            }
        }
        hotCold[name] = {cells, ha: +(cells * cell).toFixed(2), nearest: +nearest.toFixed(1), under120, under40, where, hot};
    }

    // The steepest temperature fall over 10 m on land.
    let steepest = {dT: 0, x: 0, z: 0};
    for (let j = 5; j < N - 5; j++) {
        for (let i = 5; i < N - 5; i++) {
            const k = j * N + i;
            if (zoneGrid[k] === "sea" || zoneGrid[k + 5] === "sea" || zoneGrid[k + 5 * N] === "sea") continue;
            const dT = Math.max(Math.abs(tGrid[k] - tGrid[k + 5]), Math.abs(tGrid[k] - tGrid[k + 5 * N]));
            if (dT > steepest.dT) steepest = {dT, x: -HALF + (i + 0.5) * STEP, z: -HALF + (j + 0.5) * STEP};
        }
    }

    function toSpine(x: number, z: number): number {
        let best = Infinity;
        for (let i = 1; i < SPINE.length; i++) {
            const [ax, az] = SPINE[i - 1];
            const [bx, bz] = SPINE[i];
            const dx = bx - ax;
            const dz = bz - az;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
            best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
        }
        return best;
    }

    const report = {
        world: arkWorld(),
        half: HALF,
        landHa: +land.toFixed(2),
        zonesHa: Object.fromEntries(Object.entries(area).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +v.toFixed(2)])),
        bandsHa: Object.fromEntries(Object.entries(bands).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, +v.toFixed(2)])),
        hotCold,
        steepestTemperatureFall10m: {dT: +steepest.dT.toFixed(3), x: steepest.x, z: steepest.z},
        peak: {h: +peak.h.toFixed(1), x: peak.x, z: peak.z},
        volcano: {x: CRATER.x, z: CRATER.z, offSpine: +toSpine(CRATER.x, CRATER.z).toFixed(1)},
        falls: {x: FALLS_X, lip: FALLS_LIP, pool: POOL.level, drop: +(FALLS_LIP - POOL.level).toFixed(1)},
        lake: LAKE,
        jungleStand: JUNGLE,
        ecotones: ecotoneWidths(6).map((e) => `${e.a}/${e.b} ${e.width.toFixed(0)} m (${e.samples})`)
    };
    write(out, JSON.stringify(report, null, 2) + "\n");

    // The map: 1 px = 2 m, each cell its band's colour (its zone's where the band is the zone's own), shaded by height.
    const COLOURS: Record<string, [number, number, number]> = {
        sea: [40, 86, 140], jungle: [22, 96, 38], rainforest: [30, 110, 45], cloud_forest: [44, 120, 92], dry_forest: [150, 150, 70],
        savanna: [206, 186, 100], grassland: [190, 190, 96], desert: [226, 160, 84], woodland: [104, 150, 70], temperate: [104, 150, 70],
        montane: [70, 112, 70], alpine: [160, 168, 128], scree: [150, 146, 140], snowfield: [244, 246, 250], glacier: [214, 232, 244],
        tundra: [170, 184, 160], polar_shore: [196, 214, 222], ice: [230, 240, 246], polar: [210, 226, 232], mountains: [150, 140, 120],
        seashore: [226, 214, 160], river_lake: [70, 140, 200], wetland: [90, 140, 110], mangrove: [60, 110, 80], volcanic: [70, 60, 60],
        caldera: [80, 150, 200]
    };
    const img = Buffer.alloc(N * N * 3);
    for (let k = 0; k < N * N; k++) {
        const key = zoneGrid[k] === "sea" ? "sea" : bandGrid[k] ?? zoneGrid[k];
        const c = COLOURS[key] ?? COLOURS[zoneGrid[k]] ?? [255, 0, 255];
        const shade = zoneGrid[k] === "sea" ? 1 : 0.78 + 0.22 * Math.min(Math.max(hGrid[k] / 100, 0), 1);
        img[k * 3] = Math.min(255, c[0] * shade);
        img[k * 3 + 1] = Math.min(255, c[1] * shade);
        img[k * 3 + 2] = Math.min(255, c[2] * shade);
    }
    await toPng(img, N, png);
        return report;
}
