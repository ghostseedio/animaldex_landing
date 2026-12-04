/**
 * The colony's own bees round a home near the camera (not Ark animals: the guards, the traffic, the giant honey bees'
 * curtain and its shimmering wave, the waggle dancers), drawn by the town's and the wild's bee homes. Pure in the home,
 * the role, the index and the clock: the same for every viewer. Sources: `bee-colonies.ts`.
 */
import {hashString, rng, type BeeHome, type BeeHomeForm} from "@/ark-scene/bee-colonies";

/** The colony's own bees drawn round a home near the camera (not Ark animals): how many by form. */
export const COLONY_BEES: Readonly<Record<BeeHomeForm, {guards: number; traffic: number; curtain: number; dancers: number}>> = {
    hives: {guards: 6, traffic: 10, curtain: 0, dancers: 0},
    open_comb: {guards: 0, traffic: 14, curtain: 420, dancers: 6},
    cavity: {guards: 5, traffic: 8, curtain: 0, dancers: 0},
    resin_hollow: {guards: 3, traffic: 6, curtain: 0, dancers: 0},
    bores: {guards: 0, traffic: 3, curtain: 0, dancers: 0}
};

/**
 * One of the colony's own bees now (world frame) and its heading: `guards` stand on an entrance's landing facing out;
 * `traffic` go out and come in along the entrance's line, a few metres out and back; the giant honey bees' `curtain`
 * covers the comb's face several deep, a shimmering wave running across it now and then (each bee's abdomen flips up
 * as the wave passes it: drawn as a lift off the comb); `dancers` waggle on the comb's open face (a straight run
 * waggling side to side, then a return loop to alternate sides: von Frisch 1967).
 */
export function colonyBee(home: BeeHome, role: "guard" | "traffic" | "curtain" | "dancer", index: number, epoch: number): {x: number; y: number; z: number; yaw: number; lift: number} {
    const r = rng(hashString(`${home.island}|${home.slug}|${role}|${index}`));
    const door = home.entrances[Math.floor(r() * home.entrances.length)];
    const facing = Math.atan2(door.nx, door.nz);
    if (role === "guard") {
        const side = (r() - 0.5) * 0.12;
        const out = 0.02 + r() * 0.05;
        return {x: door.x + door.nx * out - door.nz * side, y: door.y, z: door.z + door.nz * out + door.nx * side, yaw: facing + (r() - 0.5) * 0.8 + 0.15 * Math.sin(epoch * 1.3 + index), lift: 0};
    }
    if (role === "traffic") {
        // Out along the entrance's line and back, each on its own 9–15 s loop, curving off to one side.
        const period = 9 + r() * 6;
        const u = (((epoch + r() * period) % period) + period) % period / period;
        const reach = 1.5 + r() * 3;
        const d = reach * Math.sin(Math.PI * u);
        const turn = (r() - 0.5) * 1.6;
        const a = facing + turn * u;
        return {x: door.x + Math.sin(a) * d, y: door.y + 0.4 * d * (0.3 + r() * 0.5), z: door.z + Math.cos(a) * d, yaw: u < 0.5 ? a : a + Math.PI, lift: 0};
    }
    const comb = home.comb;
    if (!comb) return {x: door.x, y: door.y, z: door.z, yaw: facing, lift: 0};
    // A point on the comb's face (a half-disc hung from its top edge): across (−1…1) and down (0…1).
    const across = role === "dancer" ? (r() - 0.5) * 0.6 : (r() * 2 - 1) * Math.sqrt(1 - Math.pow(r(), 2) * 0.2);
    const down = role === "dancer" ? 0.25 + r() * 0.35 : Math.min(Math.sqrt(Math.max(1 - across * across, 0)) * (0.1 + r() * 0.9), 0.98);
    const tx = comb.nz;
    const tz = -comb.nx;
    let x = comb.x + tx * across * comb.half;
    let y = comb.y - down * comb.drop;
    let z = comb.z + tz * across * comb.half;
    const layer = r() * 0.03;
    // (Out of the comb's sheet, `bee-homes-draw.ts` openCombGeometry: 5 cm at its middle.)
    const out = 0.05 * Math.sqrt(Math.max(1 - across * across - down * down, 0)) + 0.008 + layer;
    x += comb.nx * out;
    z += comb.nz * out;
    if (role === "dancer") {
        // The waggle run (about 1 s, 13 waggles a second) up the comb at the angle of the food from the sun, then the
        // return loop: one dance cycle about 2.5 s (von Frisch 1967; Seeley 1995).
        const angle = (r() - 0.5) * 1.4;
        const cycle = 2.5;
        const u = (((epoch + r() * cycle) % cycle) + cycle) % cycle / cycle;
        const run = 0.04;
        let a = 0;
        let b = 0;
        if (u < 0.4) {
            const v = u / 0.4;
            a = run * v;
            b = 0.004 * Math.sin(epoch * 2 * Math.PI * 13);
        } else {
            const v = (u - 0.4) / 0.6;
            const sideOf = Math.floor((epoch + r() * cycle) / cycle) % 2 ? 1 : -1;
            a = run * (1 - v);
            b = sideOf * 0.02 * Math.sin(Math.PI * v);
        }
        const ux = Math.sin(angle);
        const uy = Math.cos(angle);
        x += tx * (ux * a + uy * b);
        y += uy * a - ux * b;
        z += tz * (ux * a + uy * b);
        return {x, y, z, yaw: Math.atan2(comb.nx, comb.nz), lift: 0};
    }
    // The shimmering wave: every 12–20 s a wave runs across the curtain from one side in about 0.8 s (Kastberger et al.
    // 2008: waves of 0.5–1 m/s); a bee's abdomen is up while the wave passes it.
    const every = 16;
    const wave = Math.floor(epoch / every);
    const from = rng(hashString(`${home.slug}#wave#${wave}`))() < 0.5 ? -1 : 1;
    const since = epoch - wave * every - 2;
    const front = from * (-1 + since * 2.5);
    const lift = since > 0 && since < 1.2 ? Math.max(0, 1 - Math.abs(across - front) / 0.25) : 0;
    return {x, y, z, yaw: Math.atan2(comb.nx, comb.nz), lift};
}
