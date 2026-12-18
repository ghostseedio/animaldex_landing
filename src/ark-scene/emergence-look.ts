/**
 * Insect emergences drawn (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §13.2): the record's emergence nights
 * (`bloom.ts` BloomRecord.swarms, behind the app switch `ark_environment`) as swarms near the camera, every viewer the same
 * (the sites are the world's own mounds and water, chosen by hash; the motion is the shared clock's):
 *   - termite alates (grassland, woodland, rainforest, desert): shimmering columns rising from the termite mounds (the
 *     savanna's and the desert's edge's, `mounds.ts`; in the forests, from hashed spots on the forest floor, where their
 *     nests are underground), spiralling up and drifting downwind, wings glinting in the low sun; swallows, bee-eaters and
 *     a kite hawking through them (Dial & Vaughan 1987: many vertebrates feast at once);
 *   - mayflies (river and lake, wetland): clouds dancing over the water (the males' rise-and-fall swarming flight, Edmunds,
 *     Jensen & Berner 1976), swallows skimming through, bats at night (Stepanian et al. 2020: radar-visible swarms).
 * A night's swarm is its pulse's share (the engine's), stronger in the low light of dusk and dark, still visible by day.
 * Budgeted: at most SITES sites (the nearest to the camera within REACH), fixed particle and bird counts, one draw each.
 *
 * Lazy: built on the first emergence shown. With the switch off nothing here is ever made.
 */

import {BufferAttribute, BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial, Vector2, Vector4, type Scene} from "three";
import {ARK_DAYLIGHT, ARK_TIME} from "@/ark-scene/glsl";
import {envWeights, type Weights} from "@/ark-scene/drought-look";
import {droughtHash, smoothstep} from "@/ark-scene/drought";
import {TERMITE_MOUNDS, moundTop, raisedMounds, savannaMounds} from "@/ark-scene/mounds";
import {EMERGENCE_ZONES, type EmergenceType} from "@/ark-scene/bloom";
import type {ArkZone} from "@/ark-scene/types";

/** Swarm sites drawn at once (the nearest), their reach from the camera (m), insects per site, birds per site. */
export const SWARM_SITES = 6;
export const SWARM_REACH = 240;
const PER_SITE = 560;
/** Haze cards per site: the swarm read as a cloud from afar (a shimmer of wings too small to draw one by one). */
const HAZE_PER_SITE = 3;
const BIRDS_PER_SITE = 8;

/** A place a swarm can rise: the ground (or water) under it, and its top (a mound's, the water's). */
export type SwarmSite = {x: number; y: number; z: number; zone: ArkZone; type: EmergenceType; top: number; /** A termite mound's (drawn first: a flight from a mound is the one people know). */ mound?: boolean};

/**
 * Every place a swarm can rise on the wild island, by zone: alates from each mound in an alate zone (its top), and in an
 * alate zone without mounds' cover from hashed spots of its ground (one in about 25 texels where the zone is the ground's
 * own); mayflies from hashed spots over the fresh water of their zones. Pure but for the world: the same on every page.
 */
export function swarmSites(weights: Weights, heightAt: (x: number, z: number) => number, mounds: ReadonlyArray<{x: number; y: number; z: number; top: number}> = drawnMounds([])): SwarmSite[] {
    const out: SwarmSite[] = [];
    const zoneAtTexel = (i: number): ArkZone | null => {
        let best: ArkZone | null = null;
        let bestW = 0.5;
        weights.zones.forEach((w, zone) => {
            if (w[i] > bestW) {
                bestW = w[i];
                best = zone;
            }
        });
        return best;
    };
    const texelOf = (x: number, z: number) => {
        const col = Math.floor(((x - weights.minX) / weights.span) * weights.size);
        const row = Math.floor(((z - weights.minZ) / weights.span) * weights.size);
        return col < 0 || row < 0 || col >= weights.size || row >= weights.size ? -1 : row * weights.size + col;
    };
    for (const m of mounds) {
        const i = texelOf(m.x, m.z);
        const zone = i >= 0 ? zoneAtTexel(i) : null;
        if (zone && EMERGENCE_ZONES[zone] === "alates") out.push({x: m.x, y: m.y, z: m.z, zone, type: "alates", top: m.top, mound: true});
    }
    for (let i = 0; i < weights.size * weights.size; i++) {
        const zone = zoneAtTexel(i);
        if (!zone) continue;
        const type = EMERGENCE_ZONES[zone];
        if (!type) continue;
        const col = i % weights.size;
        const row = (i - col) / weights.size;
        const x = weights.minX + ((col + 0.3 + 0.4 * droughtHash(`swarm-x|${i}`)) / weights.size) * weights.span;
        const z = weights.minZ + ((row + 0.3 + 0.4 * droughtHash(`swarm-z|${i}`)) / weights.size) * weights.span;
        const water = weights.fresh[i] >= 0.5;
        if (type === "mayflies") {
            if (!water || droughtHash(`mayfly|${i}`) > 0.16) continue;
            out.push({x, y: weights.freshLevel[i], z, zone, type, top: weights.freshLevel[i]});
        } else {
            if (water || droughtHash(`alate|${i}`) > 0.025) continue;
            const y = heightAt(x, z);
            if (y < 0.2) continue;
            out.push({x, y, z, zone, type, top: y});
        }
    }
    return out;
}

/**
 * The termite mounds drawn (`mounds.ts`): the savanna's standing old mounds (always there; a slumped one, long abandoned, has
 * no colony to fly) and the mounds raised for the termite kinds aboard (`slugs`: the snapshot's model slugs), each with its
 * drawn top.
 */
export function drawnMounds(slugs: readonly string[]): Array<{x: number; y: number; z: number; top: number}> {
    const termites = slugs.filter((slug) => slug in TERMITE_MOUNDS || /termite/.test(slug));
    return [...savannaMounds(), ...raisedMounds(termites)].filter((m) => m.form !== "slumped").map((m) => ({x: m.x, y: m.y, z: m.z, top: m.y + moundTop(m)}));
}

const INSECT_VERTEX = `
attribute float aIdx;
uniform vec4 uSites[${SWARM_SITES}];
uniform vec4 uSiteInfo[${SWARM_SITES}];
uniform vec2 uWind;
uniform float uScale;
uniform float arkTime;
varying float vA;
varying float vGlint;
varying float vKind;
float sh(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
    float site = floor(aIdx / ${PER_SITE}.0);
    vec4 s = uSites[int(site)];
    vec4 info = uSiteInfo[int(site)];
    float s1 = sh(aIdx + 0.31);
    float s2 = sh(aIdx + 4.17);
    float s3 = sh(aIdx + 9.73);
    vec3 p;
    float kind = info.x;
    if (kind < 0.5) {
        // Alates: out of the mound's top and up in a loose spiral, fluttering slowly; thick over the mound (most climb
        // a few metres and scatter), thinning as the stronger fliers climb on and drift downwind.
        float period = 9.0 + 10.0 * s1;
        float t = fract(arkTime / period + s2);
        float a = s3 * 6.2831853 + t * (4.0 + 5.0 * s1);
        float r = 0.3 + t * (1.5 + 3.5 * s2) + 0.35 * sin(arkTime * 2.0 + s1 * 20.0);
        float up = 0.3 + pow(t, 1.6) * (6.0 + 34.0 * s3 * s3);
        p = vec3(s.x, info.y, s.z) + vec3(cos(a) * r, up, sin(a) * r) + vec3(uWind.x, 0.0, uWind.y) * t * t * 10.0;
        p += vec3(sin(arkTime * 13.0 + s1 * 40.0), sin(arkTime * 11.0 + s2 * 40.0), cos(arkTime * 12.0 + s3 * 40.0)) * 0.1;
        vA = s.w * smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.75, 1.0, t));
    } else {
        // Mayflies: a cloud over the water, each one rising and falling in its dance, the cloud drifting slowly.
        float dance = 0.5 + 0.5 * sin(arkTime * (0.9 + 0.8 * s1) + s2 * 6.2831853);
        float reach = 3.0 + 7.0 * s3 * s3;
        float around = s1 * 6.2831853;
        vec2 spot = vec2(cos(around), sin(around)) * reach * sqrt(s2) + vec2(sin(arkTime * 0.07 + s3 * 9.0), cos(arkTime * 0.06 + s1 * 9.0)) * 3.0;
        p = vec3(s.x + spot.x, info.y + 0.4 + dance * (1.5 + 3.5 * s3), s.z + spot.y);
        p += vec3(sin(arkTime * 9.0 + s1 * 40.0), 0.0, cos(arkTime * 8.0 + s2 * 40.0)) * 0.12;
        vA = s.w;
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = vA > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = clamp((kind < 0.5 ? 0.16 : 0.1) * uScale / max(-mv.z, 0.5), 2.0, 9.0);
    // Wings catching the light: a glint now and then as each turns.
    vGlint = pow(max(sin(arkTime * (18.0 + 14.0 * s1) + s2 * 60.0), 0.0), 10.0);
    vKind = kind;
}`;

const INSECT_FRAGMENT = `
uniform float daylight;
varying float vA;
varying float vGlint;
varying float vKind;
void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.4, 1.0, r)) * vA;
    if (a < 0.02) discard;
    float lit = 0.2 + 0.8 * clamp(daylight, 0.0, 1.0);
    // Pale wings catching the low light: alates' silver, mayflies' yellowish; a glint gold-white now and then.
    vec3 wing = vKind < 0.5 ? vec3(0.78, 0.76, 0.7) : vec3(0.86, 0.8, 0.5);
    vec3 col = mix(wing * lit, vec3(1.0, 0.94, 0.78), vGlint * 0.9);
    gl_FragColor = vec4(col, min(1.0, a * (0.8 + 0.3 * vGlint)));
}`;

const HAZE_VERTEX = `
attribute float iSite;
attribute float iSeed;
uniform vec4 uSites[${SWARM_SITES}];
uniform vec4 uSiteInfo[${SWARM_SITES}];
uniform float arkTime;
varying vec2 vUv;
varying float vA;
varying float vKind;
varying float vSeed;
void main() {
    vec4 s = uSites[int(iSite)];
    vec4 info = uSiteInfo[int(iSite)];
    // Alates: a tall column over the mound, leaning a little; mayflies: a low, wide cloud over the water.
    vec2 size = info.x < 0.5 ? vec2(6.0 + 3.0 * iSeed, 12.0 + 8.0 * iSeed) : vec2(13.0 + 6.0 * iSeed, 5.0 + 2.0 * iSeed);
    vec3 c = vec3(s.x + (iSeed - 0.5) * 4.0, info.y + (info.x < 0.5 ? size.y * 0.5 : 2.2), s.z + (fract(iSeed * 7.3) - 0.5) * 4.0);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec3 p = c + right * position.x * size.x + up * position.y * size.y;
    vUv = uv;
    vA = s.w;
    vKind = info.x;
    vSeed = iSeed;
    gl_Position = s.w > 0.001 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const HAZE_FRAGMENT = `
uniform float daylight;
uniform float arkTime;
varying vec2 vUv;
varying float vA;
varying float vKind;
varying float vSeed;
float fh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float fn(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
    vec2 c = vUv - 0.5;
    float r = length(c * vec2(2.0, 2.0));
    // A soft cloud, stirring, speckled (the shimmer of a thousand wings).
    float n = fn(c * vec2(5.0, 8.0) + vec2(vSeed * 9.0, -arkTime * 0.4)) * 0.6 + fn(c * 23.0 + arkTime * vec2(0.7, -1.1)) * 0.4;
    float lit = 0.15 + 0.85 * clamp(daylight, 0.0, 1.0);
    float a = (1.0 - smoothstep(0.2, 1.0, r)) * (0.45 + 0.75 * n) * vA * 0.16 * (0.5 + 0.5 * lit);
    if (a < 0.004) discard;
    vec3 col = (vKind < 0.5 ? vec3(0.78, 0.74, 0.66) : vec3(0.86, 0.82, 0.6)) * lit;
    gl_FragColor = vec4(col, a);
}`;

const BIRD_VERTEX = `
attribute float iSite;
attribute float iSeed;
uniform vec4 uSites[${SWARM_SITES}];
uniform vec4 uSiteInfo[${SWARM_SITES}];
uniform float arkTime;
varying float vShade;
void main() {
    vec4 s = uSites[int(iSite)];
    vec4 info = uSiteInfo[int(iSite)];
    float kite = step(0.84, iSeed) * step(info.x, 0.5);
    // Its loop through the swarm: an orbit that swells and dips, a kite wider, higher and slower.
    float speed = mix(0.55 + 0.5 * fract(iSeed * 7.3), 0.18, kite);
    float a = arkTime * speed + iSeed * 6.2831853;
    float radius = mix(5.0 + 12.0 * fract(iSeed * 3.1), 26.0, kite) * (0.8 + 0.2 * sin(arkTime * 0.7 + iSeed * 9.0));
    float lift = info.x < 0.5 ? mix(6.0 + 22.0 * fract(iSeed * 5.7), 34.0, kite) : 0.8 + 3.5 * fract(iSeed * 5.7);
    vec3 c = vec3(s.x + cos(a) * radius, info.y + lift + 2.0 * sin(arkTime * 1.3 + iSeed * 11.0), s.z + sin(a * 1.0 + 0.6 * sin(a * 2.0)) * radius);
    // Heading along its path; wings flapping (a kite gliding, beating now and then).
    vec2 fwd = normalize(vec2(-sin(a), cos(a)));
    float span = mix(0.34, 1.5, kite);
    float flap = sin(arkTime * mix(16.0, 4.0, kite) + iSeed * 30.0) * mix(0.75, 0.25, kite);
    vec3 q = position;
    float side = sign(q.x);
    float out_ = abs(q.x);
    q.y += out_ * flap;
    vec3 right = vec3(fwd.y, 0.0, -fwd.x);
    vec3 w = c + right * (side * out_ * span) + vec3(fwd.x, 0.0, fwd.y) * (q.z * span) + vec3(0.0, q.y * span, 0.0);
    gl_Position = s.w > 0.001 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
    vShade = 0.5 + 0.5 * q.y;
}`;

const BIRD_FRAGMENT = `
uniform float daylight;
varying float vShade;
void main() {
    gl_FragColor = vec4(vec3(0.06, 0.06, 0.07) * (0.7 + 0.6 * vShade) * (0.5 + 0.5 * daylight), 1.0);
}`;

/** A bird: a body and two wings, a metre across at scale 1 (each wing's tip x ±0.5, its leading edge forward). */
function birdGeometry(): BufferGeometry {
    const g = new BufferGeometry();
    // Left wing, right wing (swept), the body and tail.
    const p = [
        0, 0, 0.08, -0.5, 0, -0.05, 0, 0, -0.1,
        0, 0, 0.08, 0, 0, -0.1, 0.5, 0, -0.05,
        0, 0, 0.18, -0.05, 0, -0.2, 0.05, 0, -0.2
    ];
    g.setAttribute("position", new Float32BufferAttribute(p, 3));
    return g;
}

/** The island's swarms, drawn. */
export class SceneSwarms {
    private sites: SwarmSite[] | null = null;
    private readonly bases = Array.from({length: SWARM_SITES}, () => new Vector4());
    private readonly info = Array.from({length: SWARM_SITES}, () => new Vector4());
    private readonly insects: Points;
    private readonly insectMaterial: ShaderMaterial;
    private readonly birds: Mesh;
    private readonly birdMaterial: ShaderMaterial;
    private readonly haze: Mesh;
    private readonly hazeMaterial: ShaderMaterial;
    private chosenAt = {x: Infinity, z: Infinity};
    private chosen: SwarmSite[] = [];
    private zonesKey = "";

    constructor(private readonly options: {scene: Scene; heightAt: (x: number, z: number) => number; slugs?: () => readonly string[]}) {
        const n = SWARM_SITES * PER_SITE;
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(n * 3), 3));
        geometry.setAttribute("aIdx", new BufferAttribute(Float32Array.from({length: n}, (_, i) => i), 1));
        this.insectMaterial = new ShaderMaterial({
            vertexShader: INSECT_VERTEX,
            fragmentShader: INSECT_FRAGMENT,
            uniforms: {uSites: {value: this.bases}, uSiteInfo: {value: this.info}, uWind: {value: new Vector2(0.6, 0.3)}, uScale: {value: 600}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            blending: NormalBlending
        });
        this.insects = new Points(geometry, this.insectMaterial);
        this.insects.frustumCulled = false;
        this.insects.renderOrder = 4;
        this.insects.name = "ark-swarms";
        this.insects.visible = false;
        const bird = birdGeometry();
        const birds = new InstancedBufferGeometry();
        birds.setAttribute("position", bird.getAttribute("position"));
        const count = SWARM_SITES * BIRDS_PER_SITE;
        birds.setAttribute("iSite", new InstancedBufferAttribute(Float32Array.from({length: count}, (_, i) => Math.floor(i / BIRDS_PER_SITE)), 1));
        birds.setAttribute("iSeed", new InstancedBufferAttribute(Float32Array.from({length: count}, (_, i) => droughtHash(`swarm-bird|${i}`)), 1));
        birds.instanceCount = count;
        this.birdMaterial = new ShaderMaterial({
            vertexShader: BIRD_VERTEX,
            fragmentShader: BIRD_FRAGMENT,
            uniforms: {uSites: {value: this.bases}, uSiteInfo: {value: this.info}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            side: DoubleSide
        });
        this.birds = new Mesh(birds, this.birdMaterial);
        this.birds.frustumCulled = false;
        this.birds.name = "ark-swarm-birds";
        this.birds.visible = false;
        const card = new PlaneGeometry(1, 1);
        const hazeGeometry = new InstancedBufferGeometry();
        hazeGeometry.index = card.index;
        hazeGeometry.setAttribute("position", card.getAttribute("position"));
        hazeGeometry.setAttribute("uv", card.getAttribute("uv"));
        const cards = SWARM_SITES * HAZE_PER_SITE;
        hazeGeometry.setAttribute("iSite", new InstancedBufferAttribute(Float32Array.from({length: cards}, (_, i) => Math.floor(i / HAZE_PER_SITE)), 1));
        hazeGeometry.setAttribute("iSeed", new InstancedBufferAttribute(Float32Array.from({length: cards}, (_, i) => droughtHash(`swarm-haze|${i}`)), 1));
        hazeGeometry.instanceCount = cards;
        this.hazeMaterial = new ShaderMaterial({
            vertexShader: HAZE_VERTEX,
            fragmentShader: HAZE_FRAGMENT,
            uniforms: {uSites: {value: this.bases}, uSiteInfo: {value: this.info}, arkTime: ARK_TIME, daylight: ARK_DAYLIGHT},
            transparent: true,
            depthWrite: false,
            blending: NormalBlending
        });
        this.haze = new Mesh(hazeGeometry, this.hazeMaterial);
        this.haze.frustumCulled = false;
        this.haze.renderOrder = 3;
        this.haze.name = "ark-swarm-haze";
        this.haze.visible = false;
        options.scene.add(this.haze, this.insects, this.birds);
    }

    /**
     * Every frame: the swarms on now (`swarms`: zone → type and strength), the camera (the nearest sites), the wind (a unit
     * vector toward which it blows), and the view's scale (the insects' size).
     */
    frame(swarms: ReadonlyMap<ArkZone, {type: EmergenceType; strength: number}>, eye: {x: number; z: number}, wind: {x: number; z: number}, viewHeight: number, fov: number): void {
        if (!swarms.size) {
            this.insects.visible = false;
            this.birds.visible = false;
            this.haze.visible = false;
            return;
        }
        this.sites ??= swarmSites(envWeights(), this.options.heightAt, drawnMounds(this.options.slugs?.() ?? []));
        const zonesKey = Array.from(swarms.keys()).sort().join(",");
        if (zonesKey !== this.zonesKey || Math.hypot(eye.x - this.chosenAt.x, eye.z - this.chosenAt.z) > 20) {
            this.zonesKey = zonesKey;
            this.chosenAt = {x: eye.x, z: eye.z};
            this.chosen = this.sites
                .filter((site) => swarms.has(site.zone) && swarms.get(site.zone)!.type === site.type)
                .map((site) => ({site, d: Math.hypot(site.x - eye.x, site.z - eye.z)}))
                .filter((s) => s.d < SWARM_REACH)
                // (A mound's flight before a forest floor's at up to twice the distance.)
                .sort((a, b) => a.d * (a.site.mound ? 0.5 : 1) - b.d * (b.site.mound ? 0.5 : 1) || a.site.x - b.site.x)
                .slice(0, SWARM_SITES)
                .map((s) => s.site);
        }
        // Stronger in the low light (dusk and dark), still there by day.
        const dusk = 0.5 + 0.5 * smoothstep(0.95, 0.5, ARK_DAYLIGHT.value);
        for (let k = 0; k < SWARM_SITES; k++) {
            const site = this.chosen[k];
            const strength = site ? (swarms.get(site.zone)?.strength ?? 0) * dusk : 0;
            this.bases[k].set(site?.x ?? 0, site?.y ?? 0, site?.z ?? 0, strength);
            this.info[k].set(site?.type === "mayflies" ? 1 : 0, site?.top ?? 0, 0, 0);
        }
        this.insectMaterial.uniforms.uScale.value = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
        (this.insectMaterial.uniforms.uWind.value as Vector2).set(wind.x, wind.z);
        const any = this.chosen.length > 0;
        this.insects.visible = any;
        this.birds.visible = any;
        this.haze.visible = any;
    }

    /** The sites drawn now (tests, the golden page). */
    drawn(): readonly SwarmSite[] {
        return this.chosen;
    }

    dispose() {
        this.options.scene.remove(this.insects, this.birds, this.haze);
        this.haze.geometry.dispose();
        this.hazeMaterial.dispose();
        this.insects.geometry.dispose();
        this.insectMaterial.dispose();
        this.birds.geometry.dispose();
        this.birdMaterial.dispose();
    }
}
