/**
 * The environment layer's scene chunk (lane ark-env-scene2; ~/AnimalDex-work/ark-env/DESIGN.md §2.4, §3.4, §5, §12, §13):
 * loaded with a dynamic import only when the page first hands the scene an environment moment, which the live log does
 * only with the app switch `ark_environment` on (`index.ts` setEnvLevels / envRows). Everything the drought, the wildfire,
 * the blooms and the swarms draw is reached from here, so the scene's first chunk and the Ark page's static JavaScript carry
 * none of it (`src/lib/ark-env-lazy.test.ts`).
 *
 *   - the drought (`drought.ts`, `drought-look.ts`): straw grass, cracked ground, shrunk pools, dust, no rain over it, the
 *     rains' return and the green flush;
 *   - the wildfire (`wildfire-scene.ts`, `wildfire-look.ts`): the flame front, sparks, smoke, the scar and the flush; the
 *     fire's glow on the ground and the animals near it at night, the smoke's pall over the sun;
 *   - blooms (`bloom.ts`, `bloom-look.ts`): a mast year's nuts, a forest's general flowering then its fruit, a desert's
 *     superbloom then its seed heads;
 *   - emergences (`emergence-look.ts`): termite alates rising from the mounds, mayflies over the water, birds hawking them.
 * Everything is a function of the record's shared state and the shared Ark clock: every viewer sees the same.
 */

import {Color, type DirectionalLight, type HemisphereLight, type Scene} from "three";
import {DroughtRecord, decodeDroughtLevels, droughtRows, droughtWeather} from "@/ark-scene/drought";
import {SceneDrought, type SceneDroughtTargets} from "@/ark-scene/drought-look";
import {decodeFireLevels, fireWeather} from "@/ark-scene/wildfire-scene";
import {FireScene, nightOf} from "@/ark-scene/wildfire-look";
import {BloomRecord, bloomRows, decodeBloomLevels} from "@/ark-scene/bloom";
import {SceneBloom} from "@/ark-scene/bloom-look";
import {SceneSwarms} from "@/ark-scene/emergence-look";
import {ARK_DAYLIGHT, ARK_RIM, ARK_WIND} from "@/ark-scene/glsl";
import type {ArkSnapshot} from "@/ark-scene/types";

export {FIRE_AGENT_LENGTH} from "@/ark-scene/wildfire-scene";

export type EnvLayerOptions = {
    scene: Scene;
    targets: SceneDroughtTargets;
    heightAt: (x: number, z: number) => number;
    /** The shared Ark day now (every viewer the same), or NaN without the voyage's start. */
    arkDay: () => number;
    /** The scene's sun and sky light (`lighting.ts`): the fire's glow and the smoke's pall nudge them. */
    lights: {sun: DirectionalLight; fill: HemisphereLight};
    /** The animals' model slugs aboard (the termite kinds' raised mounds, where alates rise). */
    slugs?: () => readonly string[];
};

/** The weather the environment layer reads and writes at the view (the liveliness layer's environment). */
type EnvWeather = {rain: number; wetness: number; puddles?: number; storm: number; cloud: number; wind: number; fog: number; dust?: number; smoke?: number};

const FIRE_LIGHT = new Color(1.0, 0.46, 0.16);
const SMOKE_SUN = new Color(1.0, 0.52, 0.26);

/** The record's environment, drawn. */
export class EnvLayer {
    private readonly droughtRecord = new DroughtRecord();
    private readonly bloomRecord = new BloomRecord();
    private drought: SceneDrought | null = null;
    private fire: FireScene | null = null;
    private bloom: SceneBloom | null = null;
    private swarms: SceneSwarms | null = null;
    private pin: number | null = null;
    private smokeHere = 0;
    // The lights as the scene set them, and what this layer wrote over them (so its nudge never builds up frame on frame).
    private readonly base = {ground: new Color(), rim: new Color(), sun: new Color(), sunIntensity: 0};
    private readonly wrote = {ground: new Color(-1, -1, -1), rim: new Color(-1, -1, -1), sun: new Color(-1, -1, -1), sunIntensity: Number.NaN};

    constructor(private readonly options: EnvLayerOptions) {}

    /**
     * A vegetation read (raw, as `/api/ark/vegetation` answers): its droughts, fires, crops and emergences. `pin.arkDay`
     * (development): the Ark day the looks are drawn at, instead of the shared clock's.
     */
    setLevels(raw: unknown, pin?: {arkDay?: number | null} | null): void {
        if (pin && "arkDay" in pin) this.pin = typeof pin.arkDay === "number" && Number.isFinite(pin.arkDay) ? pin.arkDay : null;
        const drought = decodeDroughtLevels(raw);
        this.droughtRecord.setLevels(drought);
        if (drought.zones.size) this.drought ??= new SceneDrought(this.options.targets);
        const fires = decodeFireLevels(raw);
        if (fires.length || this.fire) {
            this.fire ??= new FireScene({scene: this.options.scene, targets: this.options.targets, heightAt: this.options.heightAt});
            this.fire.setLevels(fires);
        }
        this.bloomRecord.setLevels(decodeBloomLevels(raw));
        this.update();
    }

    /** A page of the record's rows: the drought's ends (the rains' front after the read lets a zone go), the crops' and swarms' days. */
    addRows(raw: unknown, snapshot: Pick<ArkSnapshot, "animals"> | null): void {
        const dry = droughtRows(raw, snapshot);
        if (dry.length) {
            this.droughtRecord.addRows(dry);
            this.drought ??= new SceneDrought(this.options.targets);
        }
        this.bloomRecord.addRows(bloomRows(raw, snapshot));
        this.update();
    }

    /** The Ark day the environment is looked at: the pin, else the shared clock's, else the record's. */
    day(): number {
        if (this.pin !== null) return this.pin;
        const shared = this.options.arkDay();
        return Number.isFinite(shared) ? shared : (this.droughtRecord.state().day ?? this.bloomRecord.day() ?? Number.NaN);
    }

    /** The slow looks (every couple of seconds, before the weather reads them): the drought's map, the blooms' map. */
    update(): void {
        const day = this.day();
        this.drought?.update(this.droughtRecord.state(), day);
        if (!Number.isFinite(day)) return;
        const looks = this.bloomRecord.looks(day);
        if (looks.size) this.bloom ??= new SceneBloom(this.options.targets);
        this.bloom?.update(looks);
    }

    /** Every frame: the fire's line and smoke, the swarms, the lights' nudge. `eye` the camera, `target` what it looks at. */
    frame(viewHeight: number, fov: number, eye: {x: number; z: number}, target: {x: number; z: number}): void {
        const day = this.day();
        this.fire?.frame(day, viewHeight, fov, eye);
        if (Number.isFinite(day)) {
            const swarms = this.bloomRecord.swarms(day);
            if (swarms.size) this.swarms ??= new SceneSwarms({scene: this.options.scene, heightAt: this.options.heightAt, slugs: this.options.slugs});
            const wind = ARK_WIND.value;
            const length = Math.hypot(wind.x, wind.y) || 1;
            this.swarms?.frame(swarms, eye, {x: wind.x / length, z: wind.y / length}, viewHeight, fov);
        }
        this.light(this.fire?.glowAt() ?? 0, this.fire ? this.fire.smokeAt(target.x, target.z) : 0);
    }

    /**
     * The fire's light on what is near it (the sky light's ground colour: the undersides lit orange from below; the animals'
     * rim light, orange), most at night; the smoke's pall on the sun (dimmer and redder). Relative to what the scene last
     * set, so it never builds up; nothing written while there is none (and the scene's own values come back at once).
     */
    private light(glow: number, smoke: number): void {
        const {sun, fill} = this.options.lights;
        if (!fill.groundColor.equals(this.wrote.ground)) this.base.ground.copy(fill.groundColor);
        if (!ARK_RIM.value.equals(this.wrote.rim)) this.base.rim.copy(ARK_RIM.value);
        if (!sun.color.equals(this.wrote.sun)) this.base.sun.copy(sun.color);
        if (sun.intensity !== this.wrote.sunIntensity) this.base.sunIntensity = sun.intensity;
        this.smokeHere = smoke;
        if (glow <= 0.001 && smoke <= 0.001) {
            if (this.wrote.sunIntensity === this.wrote.sunIntensity) {
                fill.groundColor.copy(this.base.ground);
                ARK_RIM.value.copy(this.base.rim);
                sun.color.copy(this.base.sun);
                sun.intensity = this.base.sunIntensity;
                this.wrote.sunIntensity = Number.NaN;
                this.wrote.ground.setRGB(-1, -1, -1);
                this.wrote.rim.setRGB(-1, -1, -1);
                this.wrote.sun.setRGB(-1, -1, -1);
            }
            return;
        }
        const night = nightOf(ARK_DAYLIGHT.value);
        const lit = glow * (0.2 + 0.8 * night);
        fill.groundColor.copy(this.base.ground).lerp(FIRE_LIGHT, Math.min(0.85, lit * 0.9)).multiplyScalar(1 + lit * 1.6);
        ARK_RIM.value.copy(this.base.rim).lerp(FIRE_LIGHT, Math.min(0.9, lit)).multiplyScalar(1 + lit * 2.2);
        sun.color.copy(this.base.sun).lerp(SMOKE_SUN, Math.min(0.6, smoke * 0.6));
        sun.intensity = this.base.sunIntensity * (1 - 0.45 * smoke);
        this.wrote.ground.copy(fill.groundColor);
        this.wrote.rim.copy(ARK_RIM.value);
        this.wrote.sun.copy(sun.color);
        this.wrote.sunIntensity = sun.intensity;
    }

    /** D-ENV-1 (c): the engine's hazards over the calendar's weather at (x, z): the drought's rain, rains and dust; a fire's smoke. */
    weather<E extends EnvWeather>(env: E, nowMs: number, at: {x: number; z: number}): E {
        const dry = this.drought ? droughtWeather(env, this.drought.here(at.x, at.z), nowMs, "wild") : env;
        return (this.fire ? fireWeather(dry, this.fire.smokeAt(at.x, at.z)) : dry) as E;
    }

    /** The fires' flames as the reactive layer's chasers (what is near the line runs from it). */
    chasers(): Array<{x: number; z: number; yaw: number}> {
        return this.fire?.chasers() ?? [];
    }

    /** What is drawn (tests, the golden page). */
    state() {
        return {day: this.day(), drought: this.drought?.current() ?? null, fire: Boolean(this.fire), bloom: Boolean(this.bloom), swarms: this.swarms?.drawn() ?? [], smoke: this.smokeHere};
    }

    dispose(): void {
        this.drought?.dispose();
        this.fire?.dispose();
        this.bloom?.dispose();
        this.swarms?.dispose();
    }
}
