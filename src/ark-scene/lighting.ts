/**
 * The light of the hour (`lib/ark-daylight.ts`, from the viewer's clock):
 * three's physically based Sky as the backdrop, the same sky turned into
 * image-based light (PMREM) so every material picks it up, a sun (the moon at
 * night) with soft shadows fitted to what the camera sees, and a hemisphere
 * fill. The haze colour follows the sky's horizon, so the far sea melts into
 * it. At night a dome of deep blue with stars is laid over the sky.
 *
 * At 17:00 it is the v1 Ark's golden hour exactly. The sky's light is a picture
 * of the sky, made again only when the sun has moved a degree or a few; between
 * pictures its strength follows the sun (`sky-light.ts`), so the light never
 * steps: through dusk and dawn the sky dims by a third every three degrees.
 */

import {
    BackSide,
    Color,
    DataUtils,
    DirectionalLight,
    HalfFloatType,
    HemisphereLight,
    MathUtils,
    Matrix3,
    Mesh,
    PMREMGenerator,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    SRGBColorSpace,
    Vector3,
    type Fog,
    type Texture,
    type WebGLRenderer
} from "three";
import {Sky} from "three/examples/jsm/objects/Sky.js";
import {SHAFT_SUN} from "@/ark-scene/light-shafts";
import {NIGHT_FRAGMENT, starFrameAt, yearShare} from "@/ark-scene/night-sky";
import {ArkRainbowMesh, rainbowAt} from "@/ark-scene/rainbow";
import {moonAt} from "@/lib/ark-clock";
import {readUntilIn} from "@/ark-scene/model-files";
import {RGBELoader} from "three/examples/jsm/loaders/RGBELoader.js";

/** The CC0 sky (docs/ark-credits.md): where its sun is, as a bearing round y (atan2(z, x)), to turn it onto the scene's sun. */
const HDRI_SUN_BEARING = 0.59;
import {cloudGlowAt} from "@/ark-scene/cloud-glow";
import {ARK_DAYLIGHT, ARK_ENV, ARK_GLINT, ARK_LIGHTNING, ARK_RIM, ARK_SKY_HORIZON, ARK_SKY_ZENITH, ARK_SUN, ARK_TIME, ARK_WIND, NOISE_GLSL} from "@/ark-scene/glsl";
import {daylightAt, type ArkDaylight} from "@/lib/ark-daylight";
import {equirectSkyLight, generatedSkyLight, type Rgb} from "@/ark-scene/sky-light";
import {ARK_SUN_SHADOW, sunSpread} from "@/ark-scene/shadow-soft";
import {ARK_PLANAR} from "@/ark-scene/planar-shadows";
import {ARK_AIR, airAt, setAir} from "@/ark-scene/air";
import {DAY as DAY_GRADE, GRADE_IN_LIGHTS, gradeAt, setGrade} from "@/ark-scene/grade";
import {setLowGrade} from "@/ark-scene/grade-low";
import {ArkSunGlowMesh, sunGlowAt} from "@/ark-scene/sun-glow";
import {gpuPort} from "@/ark-scene/gpu/ports";

const SKY_SETTINGS = {turbidity: 3.2, rayleigh: 1.8, mieCoefficient: 0.003, mieDirectionalG: 0.82};
/**
 * Lane LOOK (coordinator 70, 12-04: "gorgeous sunsets, as games do it"): with the sun low the sky's air is thicker on its
 * long path (more scattering, more haze), so the generated sky goes the deep orange-to-pink of a real sunset instead of a
 * pale peach. The same settings make the sky's light (`generatedSkyLight`), so the land is lit by the sky it is under.
 */
export function skySettingsAt(elevation: number): typeof SKY_SETTINGS {
    // (Development: __arkGradeOff is the lane's whole "before": the sky as it was too.)
    if (process.env.NODE_ENV !== "production" && (globalThis as {__arkGradeOff?: boolean}).__arkGradeOff === true) return SKY_SETTINGS;
    const low = (1 - MathUtils.smoothstep(elevation, 2, 16)) * MathUtils.smoothstep(elevation, -8, -2);
    return {turbidity: SKY_SETTINGS.turbidity + 4.5 * low, rayleigh: SKY_SETTINGS.rayleigh + 1.7 * low, mieCoefficient: SKY_SETTINGS.mieCoefficient + 0.004 * low, mieDirectionalG: SKY_SETTINGS.mieDirectionalG};
}
/**
 * Where the photographed sky takes over from the generated one, by the sun's height (degrees): under `from` the
 * generated sky alone, over `to` the photographed one alone, and between them one picture of both, the photographed
 * sky laid over the generated one more and more (a real cross-fade of the light, not a swap).
 */
const HANDOVER = {from: 9, to: 15};
/**
 * The photographed sky's own strength on the scene's sky light. (1.15 on three's own conversion of the picture, which
 * reads the picture's sun at a quarter of the resolution and came out a ninth brighter than the picture is; the same
 * light from the dome's picture of it, which the cross-fade needs, is 1.29: measured on four views, within 1/255.)
 */
const DAY_SKY_GAIN = 1.29;
/**
 * SHADOWS lane (2026-12-01): a clear day's shade. The sky's light and the hemisphere fill were most of the light on
 * open ground: an animal's shadow on sunlit sand was 1.0-1.6:1 against the sand beside it in linear light (the same
 * pixels with and without the sun's shadow), so every shadow read as a faint smudge, and a tree's shade 1.9-2.4:1. Under
 * a clear sky with the sun more than 14 degrees up the sky and fill give way, the sun takes some of it up, and what fill
 * is left leans to the clear sky's blue (shade is lit by the blue sky). Measured on the same pixels: an animal's shadow
 * on sand 1.9-3.6:1, a tree's shade on grass about 8:1 (three stops, as a photograph shows it; its mean a third of the
 * sunlit grass's, its texture kept). {sky 0.88, fill 0.95} took the open shadows to 4:1 but crushed the woods' shade to
 * 30-50:1, near black (the ground there is lit by the sky term almost alone); the coordinator's eye caught it. Cloud
 * brings the soft light back (an overcast day has no hard shadows) and the sun's last 14 degrees hand it back too
 * (dawn, dusk). `docs/ark/shadows/README.md` milestone 2.
 */
/** SHADOWS lane round 2: how much a planar shadow darkens the ground on a clear day (`planar-shadows.ts`, multiplied). */
const PLANAR_DEPTH = 0.55;
const CLEAR_SHADE: {sky: number; fill: number; sun: number; blue?: number} = {sky: 0.65, fill: 0.8, sun: 1.4, blue: 1};
/** SHADOWS lane: of the light scattered in clear water under a clear sky, the sun's share (the rest the sky's). */
const WATER_SUN_SHARE = 0.6;
/** A clear sky's own colour (the light in shade is the blue sky's): the fill's sky colour leans to it under a clear sky. */
const CLEAR_SKY_BLUE = new Color("#6d9ae6");
/** A sky that arrives late (the photographed sky's file, after the first frames) comes in over this long (s). */
const ARRIVAL_SECONDS = 2.5;

const UP = new Vector3(0, 1, 0);

/** The photographed sky as a dome in the picture the sky's light is made from (an equirectangular map, as it lies: the scene turns the picture so its sun is ours). */
const DAY_DOME_FRAGMENT = `
uniform sampler2D map;
uniform float gain;
uniform float weight;
varying vec3 vDirection;
void main() {
    vec3 d = normalize(vDirection);
    vec2 uv = vec2(atan(d.z, d.x) * 0.15915494309189535 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.3183098861837907 + 0.5);
    gl_FragColor = vec4(texture2D(map, uv).rgb * gain, weight);
}`;

/** The night: a deep blue dome, lighter at the horizon, with stars that twinkle a little. Faded in with `night`. */
const NIGHT_VERTEX = `
varying vec3 vDirection;
void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w;
}`;
/**
 * Clouds (graphics pass, batch 2): a dome of drifting fbm clouds over the sky, lit from the sun (or moon) with a
 * silver edge toward it, thicker with the weather's cloud cover, dim and blue at night. Drawn after the sky.
 */
const CLOUD_FRAGMENT = `
uniform float arkTime;
uniform vec2 arkWind;
uniform vec3 sunDirection;
uniform vec3 sunColour;
uniform vec3 skyTint;
uniform float cover;
uniform float daylight;
uniform vec3 realSun;
uniform vec3 glow;
uniform float glowStrength;
uniform vec4 lightning;
varying vec3 vDirection;
${NOISE_GLSL}
void main() {
    vec3 d = normalize(vDirection);
    if (d.y < 0.0) discard;
    // Onto a flat cloud deck: far clouds bunch toward the horizon.
    vec2 p = d.xz / (d.y + 0.12) * 1.6 + arkWind * arkTime * 0.004;
    float base = arkFbm(p * 0.55) * 0.65 + arkFbm(p * 1.7 + 3.0) * 0.35;
    float thresh = mix(0.68, 0.36, cover);
    float density = smoothstep(thresh, thresh + 0.22, base);
    // Lit side: brighter where the sun is behind the cloud's edge.
    float toward = max(dot(d, normalize(sunDirection)), 0.0);
    float edge = density * (1.0 - smoothstep(thresh + 0.05, thresh + 0.3, base));
    vec3 lit = mix(skyTint * 0.75, sunColour, 0.55 + 0.45 * smoothstep(thresh, thresh + 0.4, arkFbm(p * 0.55 + vec2(0.06, 0.04))));
    vec3 colour = lit * mix(0.82, 1.0, 1.0 - density * cover) + sunColour * edge * pow(toward, 6.0) * 0.8;
    colour *= mix(0.16, 1.0, daylight);
    // LOOK 5 (cloud-glow.ts): a low sun lights the deck from below: the thick middles take its orange, then the pink of
    // the afterglow once it is under the horizon (realSun, the sun's own way: sunDirection is the moon's after dusk), most
    // on the sun's side of the sky, some all round. Over the darkening, so dusk keeps it.
    if (glowStrength > 0.0) {
        float side = dot(normalize(d.xz + vec2(1e-4)), normalize(realSun.xz + vec2(1e-4)));
        float around = 0.3 + 0.7 * (0.5 + 0.5 * side) * (0.5 + 0.5 * side);
        float under = density * (0.4 + 0.6 * smoothstep(thresh, thresh + 0.4, base));
        float s = glowStrength * under * around;
        colour = colour * (1.0 - 0.55 * s) + glow * s * 0.95;
    }
    float fade = smoothstep(0.0, 0.12, d.y);
    float alpha = density * fade * mix(0.55, 0.95, cover);
    // LOOK brief 3: lightning lights the cloud from inside where it struck (ARK_LIGHTNING: the thunder's bearing; a near
    // one high and wide, a far one a low glow on the horizon), the thick cloud most, the thin a little.
    if (lightning.w > 0.0) {
        float reach = mix(0.16, 0.95, lightning.y);
        float off = acos(clamp(dot(d, lightning.xyz), -1.0, 1.0)) / reach;
        float lit = lightning.w * exp(-off * off * 2.0) * smoothstep(-0.02, 0.06, d.y);
        float inside = 0.35 + 0.65 * smoothstep(thresh - 0.1, thresh + 0.3, base);
        colour += vec3(0.78, 0.82, 1.0) * lit * inside * 2.4;
        alpha = max(alpha, lit * inside * 0.75 * fade);
    }
    gl_FragColor = vec4(colour, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

/**
 * Lane LOOK (coordinator 70, 12-04): the sky's lowest few degrees fade into the air's own haze (`air.ts`: the hour's haze
 * colour, the sun's light toward it), the colour the far sea and land go to: the horizon a soft meeting of sea and sky
 * rather than a hard line where the sea's haze met a brighter sky. The sun's disc stays. Only on the sky seen, not the
 * copy the sky's light is made from (the light is as it was).
 */
export function hazeTheHorizon(material: ShaderMaterial) {
    material.uniforms.arkAir = ARK_AIR;
    const at = "gl_FragColor = vec4( retColor, 1.0 );";
    if (!material.fragmentShader.includes(at) || material.fragmentShader.includes("arkHorizonHaze")) return;
    material.fragmentShader = "uniform vec4 arkAir[ 6 ];\n" + material.fragmentShader.replace(
        at,
        [
            "vec3 arkHorizonHaze = arkAir[ 0 ].rgb + arkAir[ 1 ].rgb * pow( max( dot( direction, normalize( arkAir[ 2 ].xyz ) ), 0.0 ), 8.0 );",
            "float arkHorizonBand = arkAir[ 0 ].w * 0.7 * ( 1.0 - smoothstep( -0.004, 0.035, direction.y ) );",
            // (Toward the sun the sky's own glow is the horizon: a sunset's red band is kept.)
            "arkHorizonBand *= 1.0 - 0.85 * pow( max( dot( direction, normalize( arkAir[ 2 ].xyz ) ), 0.0 ), 3.0 );",
            "arkHorizonBand *= 1.0 - 0.85 * smoothstep( sunAngularDiameterCos - 0.00004, sunAngularDiameterCos, cosTheta );",
            "retColor = mix( retColor, arkHorizonHaze, arkHorizonBand );",
            at
        ].join("\n")
    );
    material.needsUpdate = true;
}

export class ArkLighting {
    readonly sky: Sky;
    readonly sun: DirectionalLight;
    readonly fill: HemisphereLight;
    /**
     * V2 replay (`replay/shot.ts`): the recorder's own fill, as a gain on the light that falls from the sky (the
     * hemisphere's and the sky picture's), so a night's act reads; 1, the Ark as it is. The night's colours, its moon and
     * its stars are not touched. Takes hold at the next `setHours`.
     */
    lift = 1;
    environment: Texture;
    /** The haze at the horizon, for the fog. */
    readonly horizon = new Color("#d9c9b4");
    private readonly direction = new Vector3();
    private readonly nightDome: Mesh;
    private readonly nightMaterial: ShaderMaterial;
    private readonly pmrem: PMREMGenerator;
    private readonly skyScene = new Scene();
    private readonly skyCopy = new Sky();
    private readonly nightCopy: Mesh;
    /** What the sky's light was last made for (the sun's height in steps, and how much of the photographed sky is in it). */
    private builtFor: string | null = null;
    /** The light of the sky in that picture (`sky-light.ts`), per unit of strength. */
    private builtLight = 0;
    /** The photographed sky's light at its own strength (`DAY_SKY_GAIN`), the same measure (0 until it is loaded). */
    private dayLight = 0;
    /** The sky light's strength for this hour, before a late sky's ease. */
    private skyStrength = 0.75;
    /** A sky arrived late, in a world already drawn: when (s), and when its share was last drawn into the picture. */
    private arrival: {at: number; applied: number} | null = null;
    /** A frame has been drawn (`step` runs once a frame). */
    private drawn = false;
    private readonly nightHorizon = new Color();
    private readonly gradeBalance = new Color();
    private readonly nightZenith = new Color();
    /** The photographed sky's own picture, kept for the cross-fade (256 × 128, a quarter of a megabyte), and its dome. */
    private dayPicture: Texture | null = null;
    private readonly dayDome: Mesh;
    private readonly dayDomeMaterial: ShaderMaterial;
    private current: ArkDaylight;
    /** The photographed sky's light (batch 1), used while the sun is well up; the generated sky's at dusk, dawn and night. */
    private dayEnvironment: Texture | null = null;
    /** Under the sea: much less light reaches the bed (graphics pass). */
    private underwater = false;
    private readonly clouds: Mesh;
    private readonly cloudMaterial: ShaderMaterial;
    /** Lane LOOK brief 3: the share of the year (the stars' turn by season) and the moon's lit share, from `setSkyDate`. */
    private skyYear = 0;
    private moonIllumination = 1;
    /** Lane LOOK: the glow round the sun (`sun-glow.ts`). */
    private readonly sunGlow = new ArkSunGlowMesh();
    /** Lane LOOK brief 3: the rainbow after rain (`rainbow.ts`). */
    private readonly rainbow = new ArkRainbowMesh();
    private readonly rainbowLight = new Color();

    constructor(private readonly renderer: WebGLRenderer, private readonly scene: Scene, hours = 17) {
        this.current = daylightAt(hours);
        this.sky = new Sky();
        this.sky.scale.setScalar(4500);
        Object.assign(this.sky.material.uniforms.turbidity, {value: SKY_SETTINGS.turbidity});
        this.sky.material.uniforms.rayleigh.value = SKY_SETTINGS.rayleigh;
        this.sky.material.uniforms.mieCoefficient.value = SKY_SETTINGS.mieCoefficient;
        this.sky.material.uniforms.mieDirectionalG.value = SKY_SETTINGS.mieDirectionalG;
        this.sky.frustumCulled = false;
        this.sky.renderOrder = -10;
        hazeTheHorizon(this.sky.material);
        // (The node renderer's sky: three's TSL sky, fed from these uniforms, the horizon haze on it.)
        this.sky.material = gpuPort("look:sky", this.sky.material, {haze: true});

        this.nightMaterial = gpuPort("look:night-dome", new ShaderMaterial({
            vertexShader: NIGHT_VERTEX,
            fragmentShader: NIGHT_FRAGMENT,
            uniforms: {horizon: {value: new Color()}, zenith: {value: new Color()}, night: {value: 0}, arkTime: ARK_TIME, moonDirection: ARK_SUN, realSun: {value: new Vector3(0, -1, 0)}, moonPhase: {value: 0.5}, moonLight: {value: 1}, cover: ARK_ENV.cloud, starFrame: {value: new Matrix3()}},
            side: BackSide,
            transparent: true,
            depthWrite: false,
            fog: false
        }));
        this.nightDome = new Mesh(new SphereGeometry(4000, 32, 16), this.nightMaterial);
        this.cloudMaterial = gpuPort("look:cloud-dome", new ShaderMaterial({
            vertexShader: NIGHT_VERTEX,
            fragmentShader: CLOUD_FRAGMENT,
            uniforms: {arkTime: ARK_TIME, arkWind: ARK_WIND, sunDirection: ARK_SUN, sunColour: {value: new Color("#fff4e0")}, skyTint: {value: new Color("#9fb6cc")}, cover: ARK_ENV.cloud, daylight: ARK_DAYLIGHT, realSun: {value: new Vector3(0, 1, 0)}, glow: {value: new Color()}, glowStrength: {value: 0}, lightning: ARK_LIGHTNING},
            side: BackSide,
            transparent: true,
            depthWrite: false,
            fog: false
        }));
        this.clouds = new Mesh(new SphereGeometry(3800, 32, 16), this.cloudMaterial);
        this.clouds.frustumCulled = false;
        this.clouds.renderOrder = -8;
        this.nightDome.frustumCulled = false;
        this.nightDome.renderOrder = -9;

        // The copies the sky's light is made from.
        this.skyCopy.scale.setScalar(4500);
        this.skyCopy.material.uniforms.turbidity.value = SKY_SETTINGS.turbidity;
        this.skyCopy.material.uniforms.rayleigh.value = SKY_SETTINGS.rayleigh;
        this.skyCopy.material.uniforms.mieCoefficient.value = SKY_SETTINGS.mieCoefficient;
        this.skyCopy.material.uniforms.mieDirectionalG.value = SKY_SETTINGS.mieDirectionalG;
        this.skyCopy.material = gpuPort("look:sky", this.skyCopy.material, {haze: false});
        this.nightCopy = new Mesh(this.nightDome.geometry, this.nightMaterial);
        this.dayDomeMaterial = gpuPort("look:day-dome", new ShaderMaterial({
            vertexShader: NIGHT_VERTEX,
            fragmentShader: DAY_DOME_FRAGMENT,
            uniforms: {map: {value: null}, gain: {value: DAY_SKY_GAIN}, weight: {value: 0}},
            side: BackSide,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            fog: false,
            toneMapped: false
        }));
        this.dayDome = new Mesh(this.nightDome.geometry, this.dayDomeMaterial);
        this.dayDome.frustumCulled = false;
        this.dayDome.renderOrder = 10;
        this.dayDome.visible = false;
        this.skyScene.add(this.skyCopy, this.nightCopy, this.dayDome);
        this.pmrem = new PMREMGenerator(renderer);

        this.sun = new DirectionalLight(new Color("#ffd9a8"), 2.6);
        this.sun.castShadow = false;
        this.sun.shadow.bias = -0.0004;
        this.sun.shadow.normalBias = 0.04;
        this.sun.shadow.camera.near = 1;
        this.sun.shadow.camera.far = 900;
        this.fill = new HemisphereLight(new Color("#c9dbe8"), new Color("#6f6248"), 0.55);

        this.environment = this.pmrem.fromScene(this.skyScene, 0, 0.1, 6000).texture;
        scene.add(this.sky, this.nightDome, this.clouds, this.sunGlow.mesh, this.rainbow.mesh, this.sun, this.sun.target, this.fill);
        scene.environment = this.environment;
        scene.environmentIntensity = 0.75;
        this.apply(this.current, null);
    }

    /** Disposed: the day sky is not read again. */
    private gone = false;

    /** Load the photographed day sky (once); it takes over the image-based light while the sun is up. */
    loadDaySky(url: string) {
        // (Read until it is in: a dropped request left the generated sky's light for the whole visit.)
        void readUntilIn("day sky", () => new RGBELoader().loadAsync(url), () => !this.gone).then((texture) => {
            // How much light it gives (`sky-light.ts`), and its picture kept for the cross-fade with the generated sky.
            const {data, width, height} = texture.image as unknown as {data: Uint16Array | Float32Array; width: number; height: number};
            const half = texture.type === HalfFloatType;
            this.dayLight = equirectSkyLight((index) => (half ? DataUtils.fromHalfFloat(data[index]) : data[index]), width, height, data.length / (width * height)) * DAY_SKY_GAIN;
            this.dayPicture = texture;
            this.dayDomeMaterial.uniforms.map.value = texture;
            // Its light for the day: the dome alone, unturned (the scene turns it with the sun), made the way the
            // cross-fade's pictures are, so the two meet exactly where one hands over to the other.
            this.skyCopy.visible = false;
            this.nightCopy.visible = false;
            this.dayDome.visible = true;
            this.dayDome.rotation.set(0, 0, 0);
            this.dayDome.updateMatrixWorld();
            this.dayDomeMaterial.uniforms.weight.value = 1;
            this.dayDomeMaterial.uniforms.gain.value = 1;
            this.dayEnvironment = this.pmrem.fromScene(this.skyScene, 0, 0.1, 6000).texture;
            this.dayDomeMaterial.uniforms.gain.value = DAY_SKY_GAIN;
            this.dayDome.visible = false;
            // In a world already drawn (a slow link) it joins the sky's light over a few seconds, laid over the generated
            // sky by a growing share as in the hand-over; before the first frame, at once.
            this.arrival = this.drawn ? {at: performance.now() / 1000, applied: -1} : null;
            this.builtFor = null;
            this.apply(this.current, null);
        }).catch(() => undefined);
    }

    /** How much of the photographed sky is in yet, 0–1 (1 unless it arrived late and is still coming in). */
    private arrived(): number {
        if (!this.arrival) return 1;
        const t = (performance.now() / 1000 - this.arrival.at) / ARRIVAL_SECONDS;
        // (A clock set back or far on, as the visual tests' frozen clocks are: in.)
        return t < 0 || t >= 1 ? 1 : MathUtils.smoothstep(t, 0, 1);
    }

    /** Every frame: a late sky brought in, a picture every eighth of a second (nothing otherwise). */
    step(now: number) {
        this.drawn = true;
        if (!this.arrival) return;
        const t = now - this.arrival.at;
        if (t < 0 || t >= ARRIVAL_SECONDS) {
            this.arrival = null;
            this.builtFor = null;
            this.apply(this.current, null);
        } else if (now - this.arrival.applied > 0.125) {
            this.arrival.applied = now;
            this.apply(this.current, null);
        }
    }

    get daylight(): ArkDaylight {
        return this.current;
    }

    /** The light for this hour; the sky's light is built again only when the sun has moved enough. */
    /**
     * Lane LOOK brief 3: the world's date for the night sky: the moon's phase (`moonAt`) and the stars' place in the year.
     * Takes hold at the next `setHours`.
     */
    setSkyDate(ms: number) {
        const moon = moonAt(ms);
        this.skyYear = yearShare(ms);
        this.moonIllumination = moon.illumination;
        this.nightMaterial.uniforms.moonPhase.value = moon.phase;
        this.nightMaterial.uniforms.moonLight.value = moon.illumination;
    }

    setHours(hours: number, fog: Fog | null) {
        this.apply(daylightAt(hours), fog);
    }

    /** Under the sea: the sky and the night dome are hidden (the water is all round). */
    setUnderwater(under: boolean) {
        this.underwater = under;
        this.sky.visible = !under;
        this.nightDome.visible = !under;
        this.clouds.visible = !under;
        this.apply(this.current, null);
    }

    private apply(day: ArkDaylight, fog: Fog | null) {
        this.current = day;
        const sunDirection = new Vector3().setFromSphericalCoords(1, MathUtils.degToRad(90 - day.elevation), MathUtils.degToRad(day.azimuth));
        this.direction.setFromSphericalCoords(1, MathUtils.degToRad(90 - day.light.elevation), MathUtils.degToRad(day.light.azimuth));
        // The water glints toward the light that is up: the sun, or the moon.
        ARK_SUN.value.copy(this.direction);
        SHAFT_SUN.elevation = day.elevation; // Lane LOOK item 6: the light shafts' sun (`light-shafts.ts`)
        // (The glint fades out and in with the light where the sun hands over to the moon, 2° under the horizon.)
        ARK_GLINT.value.set(day.light.color).multiplyScalar((day.elevation > -2 ? 1 : 0.6) * MathUtils.smoothstep(Math.abs(day.elevation + 2), 0, 3));
        ARK_SKY_HORIZON.value.set(day.horizon);
        ARK_SKY_ZENITH.value.set(day.zenith);
        ARK_DAYLIGHT.value = day.daylight;
        ARK_RIM.value.setRGB(1.0, 0.82, 0.6).multiplyScalar(day.rim);

        this.sky.material.uniforms.sunPosition.value.copy(sunDirection);
        this.skyCopy.material.uniforms.sunPosition.value.copy(sunDirection);
        const skySettings = skySettingsAt(day.elevation);
        for (const sky of [this.sky, this.skyCopy]) {
            sky.material.uniforms.turbidity.value = skySettings.turbidity;
            sky.material.uniforms.rayleigh.value = skySettings.rayleigh;
            sky.material.uniforms.mieCoefficient.value = skySettings.mieCoefficient;
        }
        // Under water the domes stay hidden (setUnderwater): else the sky shows past the terrain's edge as a white band.
        this.sky.visible = day.night < 0.995 && !this.underwater;
        this.nightMaterial.uniforms.horizon.value.set(day.horizon);
        this.nightMaterial.uniforms.zenith.value.set(day.zenith);
        this.nightMaterial.uniforms.night.value = day.night;
        // LOOK brief 3: the stars turned for the hour and the season, the moon lit from the sun (night-sky.ts).
        (this.nightMaterial.uniforms.realSun.value as Vector3).copy(sunDirection);
        starFrameAt(day.hours, this.skyYear, this.nightMaterial.uniforms.starFrame.value as Matrix3);
        this.nightDome.visible = day.night > 0.005 && !this.underwater;
        this.nightCopy.visible = day.night > 0.005;
        this.skyCopy.visible = day.night < 0.995;

        this.sun.color.set(day.light.color);
        const shade = this.clearShade(day);
        // SHADOWS lane round 2: the planar shadows' depth (`planar-shadows.ts`): the sun's share of the light on the ground,
        // a clear day's with the sun up, none at night, under water or under a full overcast.
        ARK_PLANAR.arkPlanarShade.value = this.underwater || day.night > 0.5 ? 0 : PLANAR_DEPTH * MathUtils.smoothstep(day.elevation, 2, 14) * (1 - MathUtils.smoothstep(ARK_ENV.cloud.value, 0.15, 0.8));
        // SHADOWS lane: how much of clear water's own light is the sun's (scattered in it), so how dark a shadow on it is.
        this.waterSun = WATER_SUN_SHARE * shade;
        const tune: {sky: number; fill: number; sun: number; blue?: number} = (globalThis as {__arkShade?: typeof CLEAR_SHADE}).__arkShade ?? CLEAR_SHADE;
        // LOOK brief 3: the moon's light follows its phase, gently (a new moon's night a fifth darker, the animals still read).
        this.sun.intensity = day.light.intensity * (1 - 0.35 * ARK_ENV.cloud.value) * (this.underwater ? 0.5 : 1) * (1 + tune.sun * shade) * (1 - 0.2 * day.night * (1 - this.moonIllumination));
        (this.cloudMaterial.uniforms.sunColour.value as Color).set(day.light.color).lerp(new Color("#ffffff"), 0.35);
        (this.cloudMaterial.uniforms.skyTint.value as Color).set(day.zenith).lerp(new Color(day.horizon), 0.5);
        // LOOK 5: the sunset and afterglow on the clouds (cloud-glow.ts), by the sun's true elevation.
        const glow = cloudGlowAt(day.elevation);
        (this.cloudMaterial.uniforms.realSun.value as Vector3).copy(sunDirection);
        (this.cloudMaterial.uniforms.glow.value as Color).setRGB(...glow.rgb, SRGBColorSpace);
        this.cloudMaterial.uniforms.glowStrength.value = glow.strength;
        // Moonlight casts softer, lighter shadows than the sun (batch 1: the night stays readable in the shade).
        this.sun.shadow.intensity = 1 - 0.5 * day.night;
        this.fill.color.set(day.fill.sky).lerp(CLEAR_SKY_BLUE, (tune.blue ?? 0) * shade);
        this.fill.groundColor.set(day.fill.ground);
        this.fill.intensity = day.fill.intensity * this.lift * (1 - tune.fill * shade);
        // LOOK brief 4: an overcast on the low tier. Where the sun casts shadows, a clear sky's shade (above) is what cloud
        // takes away; low has none, so under cloud it kept a noon's hard light (a phone's overcast read as noon). There, as
        // the cover thickens, the direct light goes to the sky's: the sun two thirds down, the fill up.
        if (!this.sun.castShadow && !this.underwater) {
            const overcast = MathUtils.smoothstep(ARK_ENV.cloud.value, 0.3, 0.9) * (1 - day.night);
            this.sun.intensity *= 1 - 0.65 * overcast;
            this.fill.intensity *= 1 + 0.9 * overcast;
        }
        // Lane LOOK: the hour's colour grade (`grade.ts`): the post chain's pass reads it; the low tier, with no pass, takes its
        // white balance in the lights.
        // (Development: __arkGradeOff for a before and after in one page: the day's grade at every hour, as before.)
        const grade = process.env.NODE_ENV !== "production" && (globalThis as {__arkGradeOff?: boolean}).__arkGradeOff === true ? DAY_GRADE : gradeAt(day, ARK_ENV.cloud.value);
        setGrade(grade);
        // LOOK brief 4: and the rest of it (colour, contrast, split tones) where low's materials tone-map (`grade-low.ts`).
        // (Development: __arkLowGradeOff for a before and after.)
        setLowGrade(GRADE_IN_LIGHTS.on && !(process.env.NODE_ENV !== "production" && (globalThis as {__arkLowGradeOff?: boolean}).__arkLowGradeOff === true) ? grade : null);
        // (Its white balance went into the lights' colours here before: the tone curve muted it, an olive wash at golden hour.
        // With the development switch off, as it was.)
        if (GRADE_IN_LIGHTS.on && (globalThis as {__arkLowGradeOff?: boolean}).__arkLowGradeOff === true) {
            const [r, g, b] = grade.balance;
            this.sun.color.multiply(this.gradeBalance.setRGB(r, g, b));
            this.fill.color.multiply(this.gradeBalance);
            this.fill.groundColor.multiply(this.gradeBalance);
        }
        this.horizon.set(day.fog);
        if (fog) fog.color.copy(this.horizon);
        // Lane LOOK: the air between the eye and the far land, coloured by this hour's sky and sun (`air.ts`); none under the sea.
        setAir(this.underwater ? null : airAt(day, ARK_ENV.cloud.value), sunDirection, this.renderer.toneMappingExposure, 0, GRADE_IN_LIGHTS.on && (globalThis as {__arkLowGradeOff?: boolean}).__arkLowGradeOff === true ? grade.balance : undefined);
        this.sunGlow.set(this.underwater ? null : sunGlowAt(day, ARK_ENV.cloud.value), sunDirection);
        // LOOK brief 3: the rainbow after rain, opposite the sun, in its light.
        this.rainbow.set(this.underwater ? 0 : rainbowAt(ARK_ENV.rainbow.value, day.elevation), sunDirection, this.rainbowLight.set(day.light.color));

        // The sky's light. By day the photographed sky: real clouds and sky, turned so its sun is ours. At dusk, dawn and
        // night the generated sky, a picture of it made again each degree the sun moves while it is low (its colours turn
        // fast there), every three degrees otherwise. Between pictures the strength follows the sky's own light
        // (`sky-light.ts`): a picture kept for three degrees was a step of a fifth to a third of the scene's brightness
        // every twelve minutes through dusk and dawn. Where one sky hands over to the other (the sun 9° to 15° up) the
        // picture is of both, the photographed sky laid over the generated one by its share: swapped in one frame they
        // were a jump of a quarter of the picture's brightness (the photographed sky lights the ground twice as much).
        this.nightHorizon.set(day.horizon);
        this.nightZenith.set(day.zenith);
        const generated = generatedSkyLight(day.elevation, day.night, this.nightHorizon.toArray() as Rgb, this.nightZenith.toArray() as Rgb, skySettings);
        const arrived = this.arrived();
        const share = this.dayPicture ? MathUtils.smoothstep(day.elevation, HANDOVER.from, HANDOVER.to) * arrived : 0;
        const turn = Math.PI / 2 - MathUtils.degToRad(day.azimuth) - HDRI_SUN_BEARING;
        if (this.dayEnvironment && share >= 1) {
            this.builtFor = null;
            this.builtLight = this.dayLight / DAY_SKY_GAIN;
            this.scene.environment = this.dayEnvironment;
            this.scene.environmentRotation.set(0, turn, 0);
            this.skyStrength = day.environment * DAY_SKY_GAIN;
        } else {
            // (With the photographed sky in the picture, the picture is turned as the day's own is: the dome unturned, so
            // its sun falls on the same texels in every picture and the light it gives never wavers from one to the next,
            // and the generated sky made turned back by as much.)
            this.scene.environmentRotation.set(0, share > 0 ? turn : 0, 0);
            const light = generated + (this.dayLight - generated) * share;
            const low = day.elevation > -16 && day.elevation < HANDOVER.from;
            // (In the cross-fade a picture every eighth of a degree, about half a minute: each is a small step of its own,
            // the two skies' light falling differently on the ground and on walls.)
            const key = share > 0 ? `both ${Math.round(day.elevation * 8)} ${Math.round(arrived * 20)}` : low ? `low ${Math.round(day.elevation)}` : `${Math.round(day.elevation / 3)}`;
            if (this.builtFor !== key || this.builtLight <= 0 || this.scene.environment === this.dayEnvironment) {
                this.builtFor = key;
                this.builtLight = light;
                this.dayDome.visible = share > 0;
                this.dayDomeMaterial.uniforms.weight.value = share;
                if (share > 0) this.skyCopy.material.uniforms.sunPosition.value.copy(sunDirection).applyAxisAngle(UP, -turn);
                const next = this.pmrem.fromScene(this.skyScene, 0, 0.1, 6000).texture;
                this.scene.environment = next;
                if (this.environment !== this.dayEnvironment) this.environment.dispose();
                this.environment = next;
            }
            this.skyStrength = day.environment * MathUtils.clamp(light / this.builtLight, 0.4, 2.5);
        }
        this.scene.environmentIntensity = this.skyStrength * this.lift * (1 - tune.sky * shade);
    }

    /** SHADOWS lane: how much of a clear day's shade (`CLEAR_SHADE`) is in now: 1 a clear sky with the sun 14° up or more. */
    private clearShade(day: ArkDaylight): number {
        if (this.underwater || day.night > 0.5 || !this.sun.castShadow) return 0;
        return MathUtils.smoothstep(day.elevation, 2, 14) * (1 - MathUtils.smoothstep(ARK_ENV.cloud.value, 0.15, 0.8));
    }

    /** Soft shadows from a map this many texels wide; 0 for none. */
    setShadows(renderer: WebGLRenderer, size: number) {
        renderer.shadowMap.enabled = size > 0;
        const was = this.sun.castShadow;
        this.sun.castShadow = size > 0;
        // (SHADOWS lane: a clear day's shade only where the sun casts shadows; the low tier keeps its light as it was.)
        if (was !== this.sun.castShadow) this.apply(this.current, null);
        if (size > 0 && this.sun.shadow.mapSize.x !== size) {
            this.sun.shadow.mapSize.set(size, size);
            this.sun.shadow.map?.dispose();
            this.sun.shadow.map = null;
        }
        // SHADOWS lane (`shadow-soft.ts`): the high tier's map is filtered as the sun's disc softens a shadow with distance
        // (the penumbra's growth, set with the box in `fitShadow`); the medium tier keeps PCFSoft. (Three's PCFSoft never
        // read this radius: the 3 and 2 it was set to did nothing.)
        this.soft = size >= 2048;
        this.sun.shadow.radius = 1.25;
    }

    /** SHADOWS lane: contact-hardening soft shadows (the high tier). */
    private soft = false;
    private waterSun = 0;
    private readonly coverPoint = new Vector3();

    /** The shadow's box follows what the camera looks at, wide enough for the view. */
    /**
     * SHADOWS lane (far stand-ins): how much the sun's map draws the shadows at a point (1 inside its box, 0 outside,
     * the box's last 6% between, as the shader fades it), and the way a shadow falls from there (x, z, toward the ground
     * away from the sun) and how far per metre of height (1 / tan elevation, capped).
     */
    shadowCover(x: number, y: number, z: number): number {
        if (!this.sun.castShadow || !this.sun.shadow.map) return 0;
        const p = this.coverPoint.set(x, y, z).applyMatrix4(this.sun.shadow.matrix);
        const edge = Math.min(p.x, 1 - p.x, p.y, 1 - p.y);
        return edge <= 0 ? 0 : MathUtils.smoothstep(edge, 0, 0.06);
    }

    shadowFall(): {x: number; z: number; perHeight: number} {
        const len = Math.hypot(this.direction.x, this.direction.z) || 1;
        const up = Math.max(this.direction.y, 0.08);
        return {x: -this.direction.x / len, z: -this.direction.z / len, perHeight: Math.min(len / up, 6)};
    }

    fitShadow(target: Vector3, viewDistance: number, least = 14) {
        const half = MathUtils.clamp(viewDistance * 0.85, least, 170);
        const camera = this.sun.shadow.camera;
        // Whole texels, so the edges don't crawl as the view moves.
        const texel = (half * 2) / Math.max(this.sun.shadow.mapSize.x, 1);
        const cx = Math.round(target.x / texel) * texel;
        const cz = Math.round(target.z / texel) * texel;
        // (102e2fb6 replaced this line by mistake: the shadow camera looked at the world's origin and missed the view.)
        this.sun.target.position.set(cx, 0, cz);
        // (The owner, 2026-12-01: a garden fence striped and flickering, its own shadow on it: the offset that keeps a
        // surface out of its own shadow was 4 cm at every view while a texel of the map is up to 17 cm wide. It scales with
        // the texel now (a texel and a bit), never under the 4 cm it was close in.)
        // (A tighter box than the page's own, `least`: by its texel alone.)
        this.sun.shadow.normalBias = Math.max(least < 14 ? 0.004 : 0.04, texel * 1.2);
        if (this.soft) this.sun.shadow.radius = sunSpread(camera.far - camera.near, this.sun.shadow.mapSize.x, half * 2);
        // SHADOWS lane: the same map for the water (`ARK_SUN_SHADOW`); none until the renderer has drawn one.
        const map = this.sun.castShadow ? this.sun.shadow.map?.texture ?? null : null;
        ARK_SUN_SHADOW.arkSunShadowMap.value = map;
        ARK_SUN_SHADOW.arkSunShadowMatrix.value = this.sun.shadow.matrix;
        ARK_SUN_SHADOW.arkSunShadowSize.value.copy(this.sun.shadow.mapSize);
        ARK_SUN_SHADOW.arkSunShadowStrength.value = map ? this.waterSun : 0;
        this.sun.position.set(cx, 0, cz).addScaledVector(this.direction, 400);
        if (camera.right !== half) {
            camera.left = -half;
            camera.right = half;
            camera.top = half;
            camera.bottom = -half;
            camera.updateProjectionMatrix();
        }
        this.sun.target.updateMatrixWorld();
    }

    dispose() {
        this.gone = true;
        this.environment.dispose();
        this.clouds.geometry.dispose();
        this.cloudMaterial.dispose();
        this.sunGlow.dispose();
        this.rainbow.dispose();
        this.sky.geometry.dispose();
        this.sky.material.dispose();
        this.skyCopy.geometry.dispose();
        this.skyCopy.material.dispose();
        this.nightDome.geometry.dispose();
        this.nightMaterial.dispose();
        this.pmrem.dispose();
        this.dayPicture?.dispose();
        this.dayDomeMaterial.dispose();
        if (this.dayEnvironment && this.dayEnvironment !== this.environment) this.dayEnvironment.dispose();
        this.sun.shadow.map?.dispose();
    }
}
