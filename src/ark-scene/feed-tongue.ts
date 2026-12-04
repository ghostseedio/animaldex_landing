/**
 * EATING gap D (owner 12-05, lane RIG-FIX): the feeders that catch with the tongue show it. Before, a toad's `tongue`
 * hunt act drew its prey to the mouth with no tongue, a frog only lunged, the chameleon and the agamids did nothing at
 * their food, and the pangolin and the echidna rooted with the snout.
 *
 * Styles (who by name: `feedTongueOf`):
 * - **flip**, frogs and toads: the tongue is flipped out of the front of the mouth by its own inertia (Nishikawa 1999,
 *   Phil. Trans. R. Soc. B 354:941), its sticky pad on the prey, and back. A gape cycle of 80-150 ms (Nishikawa & Cannatella
 *   1991, the tailed frog); the pad's touch about 40 ms (39 +- 20 ms, Kleinteich & Gorb 2014, Sci. Rep. 4:5225). Reach:
 *   about 2 cm on a ~10 cm toad (Bufo, Nishikawa & Cannatella 1991), so 0.2 of its length; taken the same for frogs.
 *   Not the African clawed frog: a pipid has no tongue and eats with its hands in the water.
 * - **shot**, chameleons: ballistic, off the hyoid, out to 1.5 snout-vent lengths on average (to 2.5; Anderson 2016, Sci.
 *   Rep. 6:18625), out in a few hundredths of a second; drawn back slower (chosen, no measurement read: 0.3 s).
 * - **lick**, insect-eating agamids and the land salamanders: the tongue's tip touches the prey just past the jaws
 *   (lingual prehension, Schwenk & Throckmorton 1989, J. Zool. 219:153), slower than a frog's (chosen: 60 ms out, 100 back).
 * - **probe**, the echidna and the pangolin: a long thin sticky tongue in and out of the ground or a nest, about 100 times a
 *   minute (the echidna, Nicol 2015; taken for the pangolin), out to 18 cm on the echidna's ~40 cm (0.45 of its length).
 *
 * When: at a forage peck beat (a feeding pick), now and then sitting still for the sit-and-wait feeders (flip, shot), and
 * at a hunt's strike to its prey. Never asleep, walking, steered, far, or with reduced motion: the scene decides.
 * Drawn as one instanced tube and one instanced pad (`FeedTongues`), coloured by style.
 */
import {Color, CylinderGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, Vector3} from "three";

export const FEED_TONGUE_STYLES = ["flip", "shot", "lick", "probe"] as const;
export type FeedTongueStyle = (typeof FEED_TONGUE_STYLES)[number];

/** A strike's timing (s), its reach (of the body's length), how often (s) at a forage pick and sitting still (0: never), its look. */
export type TongueStyle = {out: number; touch: number; back: number; reach: number; forage: number; wait: number; root: number; pad: number; colour: number};

export const TONGUE_STYLES: Readonly<Record<FeedTongueStyle, TongueStyle>> = {
    flip: {out: 0.035, touch: 0.04, back: 0.075, reach: 0.2, forage: 3.5, wait: 30, root: 0.05, pad: 0.07, colour: 0xd88a8c},
    shot: {out: 0.04, touch: 0.05, back: 0.3, reach: 0.75, forage: 12, wait: 40, root: 0.025, pad: 0.05, colour: 0xd77d8a},
    lick: {out: 0.06, touch: 0.05, back: 0.1, reach: 0.07, forage: 4, wait: 0, root: 0.025, pad: 0.03, colour: 0xd9868c},
    // (Probing: one flick is the whole slot, 0.6 s at ~100 a minute; `out` and `back` its halves.)
    probe: {out: 0.3, touch: 0, back: 0.3, reach: 0.45, forage: 0.6, wait: 0, root: 0.008, pad: 0, colour: 0xc9767c}
};

const ANURAN = /(^|-)(frog|toad|bullfrog|treefrog|toadlet|froglet)(-|$)/;
const NO_TONGUE = /clawed-frog|surinam-toad|dwarf-clawed|pipa/;
const CHAMELEON = /chameleon/;
const PROBE = /pangolin|echidna|anteater|tamandua|aardvark|numbat/;
// Insect-eating agamids and anoles' kin that pick with the tongue, and the land salamanders (not the giant or the axolotl:
// they feed by suction in the water; not the newts: mostly in the water).
const LICK = /bearded-dragon|garden-lizard|forest-lizard|(^|-)agama(-|$)|water-dragon|red-backed-salamander|fire-salamander|tiger-salamander|spotted-salamander|marbled-salamander|slimy-salamander/;

/** Its tongue-feeding style, by its kind's name; null: it does not feed with its tongue. */
export function feedTongueOf(slug: string): FeedTongueStyle | null {
    if (NO_TONGUE.test(slug)) return null;
    if (CHAMELEON.test(slug)) return "shot";
    if (PROBE.test(slug)) return "probe";
    if (ANURAN.test(slug)) return "flip";
    if (LICK.test(slug)) return "lick";
    return null;
}

/** A hash of a strike's slot and the animal's seed (0-1). */
export function hash01(n: number, seed: number): number {
    const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return s - Math.floor(s);
}

/** What it is doing now, for its tongue: at a feeding pick, sitting still, or striking at a hunt's prey. */
export type TongueMode = "forage" | "wait" | "strike";

/** A strike now: how far out (0 in the mouth, 1 at its target) and the strike's slot (its seeded aim). */
export type TongueStrike = {out: number; slot: number};

/**
 * The tongue now, for a style and mode at `t` (s) with the animal's `seed` (0-1). At a hunt's strike it is out at the
 * prey. Otherwise strikes start at a seeded moment in each slot of the style's period (forage or wait): out fast (eased
 * out), held on the food, back (eased in). Probing is a steady in and out, each flick its own slot.
 */
export function tongueStrikeAt(style: FeedTongueStyle, mode: TongueMode, t: number, seed: number): TongueStrike | null {
    if (mode === "strike") return style === "probe" ? null : {out: 1, slot: -1};
    const s = TONGUE_STYLES[style];
    const every = mode === "forage" ? s.forage : s.wait;
    if (!(every > 0)) return null;
    const t0 = t + seed * 61.3;
    const slot = Math.floor(t0 / every);
    if (style === "probe") {
        const u = t0 / every - slot;
        // In and out, a little dwell at the full reach: sin^2 shaped.
        const out = Math.sin(Math.PI * u);
        return {out: out * out * (0.75 + 0.25 * hash01(slot, seed)), slot};
    }
    const bout = s.out + s.touch + s.back;
    const start = slot * every + hash01(slot, seed) * Math.max(every - bout, 0);
    const k = t0 - start;
    if (k < 0 || k > bout) return null;
    if (k < s.out) {
        const v = k / s.out;
        return {out: 1 - (1 - v) * (1 - v), slot};
    }
    if (k < s.out + s.touch) return {out: 1, slot};
    const v = (k - s.out - s.touch) / s.back;
    return {out: 1 - v * v, slot};
}

/**
 * Where a strike reaches (world): from its mouth `root` (the mouth's front) along its heading `f` (unit, the mouth's
 * forward), to the food: on the ground (`floor`) a reach ahead, a seeded little to one side; a perched chameleon's out
 * ahead and a little down; a probe down into the ground before its snout (its tip under it); a hunt's at its prey.
 * Returns the target and the length to it (m) when fully out.
 */
export function tongueTarget(style: FeedTongueStyle, root: {x: number; y: number; z: number}, f: {x: number; y: number; z: number}, length: number, floor: number | null, slot: number, seed: number, prey: {x: number; y: number; z: number} | null): {x: number; y: number; z: number; length: number} {
    const s = TONGUE_STYLES[style];
    const reach = s.reach * length;
    if (prey) {
        const d = Math.hypot(prey.x - root.x, prey.y - root.y, prey.z - root.z);
        // (Out to its prey, as far as a tongue reaches: a frog's lunge closes the rest.)
        const L = Math.min(d, reach * 1.6);
        const k = d > 1e-6 ? L / d : 0;
        return {x: root.x + (prey.x - root.x) * k, y: root.y + (prey.y - root.y) * k, z: root.z + (prey.z - root.z) * k, length: L};
    }
    // Its heading on the level, turned a seeded little to one side (+-0.3 rad; a probe +-0.15).
    let hx = f.x, hz = f.z;
    const hl = Math.hypot(hx, hz);
    if (hl < 1e-6) {
        hx = 0;
        hz = 1;
    } else {
        hx /= hl;
        hz /= hl;
    }
    const turn = (hash01(slot + 0.5, seed) - 0.5) * (style === "probe" ? 0.3 : 0.6);
    const c = Math.cos(turn), sn = Math.sin(turn);
    const ax = hx * c + hz * sn, az = -hx * sn + hz * c;
    let down: number;
    if (style === "probe") {
        // Down into the ground or the nest before its snout, its tip a quarter of its reach under the surface.
        down = 0.75;
    } else if (floor === null || root.y - floor > reach * 0.95) {
        // Off the ground (a chameleon on its branch): out ahead and a little down.
        down = 0.3;
    } else {
        // To a point on the ground a reach from its mouth.
        down = Math.asin(Math.min(Math.max((root.y - floor - 0.002) / reach, 0), 0.95));
    }
    const cd = Math.cos(down), sd = Math.sin(down);
    return {x: root.x + ax * cd * reach, y: root.y - sd * reach, z: root.z + az * cd * reach, length: reach};
}

/** One frame's tongue: its root (world), its target (world), how far out (0-1), its style and the body's length (m). */
export type FeedTongueDraw = {x: number; y: number; z: number; tx: number; ty: number; tz: number; out: number; style: FeedTongueStyle; length: number};

/** Every near tongue feeder's tongue: one instanced tapered tube and one instanced sticky pad. */
export class FeedTongues {
    readonly tube: InstancedMesh;
    readonly pad: InstancedMesh;
    private capacity = 0;
    private readonly m = new Matrix4();
    private readonly a = new Vector3();
    private readonly b = new Vector3();
    private readonly c = new Vector3();
    private readonly colour = new Color();

    constructor() {
        // A tube one unit long along +z from its root, a unit wide there, tapering to 0.7.
        const tube = new CylinderGeometry(0.35, 0.5, 1, 8, 1, false);
        tube.rotateX(Math.PI / 2);
        tube.translate(0, 0, 0.5);
        const material = new MeshStandardMaterial({color: 0xffffff, roughness: 0.3, metalness: 0});
        this.tube = new InstancedMesh(tube, material, 1);
        this.pad = new InstancedMesh(new SphereGeometry(0.5, 10, 8), material, 1);
        for (const mesh of [this.tube, this.pad]) {
            mesh.frustumCulled = false;
            mesh.count = 0;
        }
        this.grow(16);
    }

    private grow(capacity: number) {
        this.capacity = capacity;
        for (const mesh of [this.tube, this.pad]) {
            const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
            matrices.setUsage(DynamicDrawUsage);
            mesh.instanceMatrix = matrices;
            mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
        }
    }

    set(list: readonly FeedTongueDraw[]) {
        if (list.length > this.capacity) this.grow(Math.max(list.length, this.capacity * 2));
        let n = 0;
        let p = 0;
        for (const t of list) {
            if (t.out <= 0.001) continue;
            const s = TONGUE_STYLES[t.style];
            const f = this.a.set(t.tx - t.x, t.ty - t.y, t.tz - t.z);
            const full = f.length();
            if (full < 1e-5) continue;
            f.divideScalar(full);
            const len = full * t.out;
            // Two axes across it.
            const r = this.b.set(0, 1, 0).cross(f);
            if (r.lengthSq() < 1e-8) r.set(1, 0, 0);
            r.normalize();
            const u = this.c.crossVectors(f, r).normalize();
            const w = s.root * t.length;
            this.m.set(r.x * w, u.x * w, f.x * len, t.x, r.y * w, u.y * w, f.y * len, t.y, r.z * w, u.z * w, f.z * len, t.z, 0, 0, 0, 1);
            this.colour.setHex(s.colour);
            this.tube.setMatrixAt(n, this.m);
            this.tube.setColorAt(n, this.colour);
            n++;
            if (s.pad > 0) {
                const d = s.pad * t.length;
                this.m.set(r.x * d, u.x * d * 0.7, f.x * d * 0.8, t.x + f.x * len, r.y * d, u.y * d * 0.7, f.y * d * 0.8, t.y + f.y * len, r.z * d, u.z * d * 0.7, f.z * d * 0.8, t.z + f.z * len, 0, 0, 0, 1);
                this.pad.setMatrixAt(p, this.m);
                this.pad.setColorAt(p, this.colour);
                p++;
            }
        }
        this.tube.count = n;
        this.pad.count = p;
        for (const mesh of [this.tube, this.pad]) {
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
    }
}
