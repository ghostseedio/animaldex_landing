import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry, DataTexture, ShaderChunk, ShaderLib} from "three";
import {animalMaterial, fallbackHeadSpan, type AnimalMaterialOptions} from "@/ark-scene/animal-material";
import {speciesLook} from "@/ark-scene/animal-look";

/**
 * The animals' shader as the lanes compose it (release integration, 2026-11-11): the material's own motion and
 * idle, the rig, the rig's head look on its bones (rig lane), the reactive head look (`arkLook`, intelligence), the
 * animal-look pass (`arkCoat`, eyes, fur shells) and the per-instance variation (`arkVary`, liveliness). Two lanes
 * once named different attributes `arkLook`, which no WebGL compiler accepts. This composes every variant the scene
 * builds from three's real templates and checks that every global the lanes declare is declared once. (The golden
 * shots compile it on a GPU; this catches a clash without one.)
 */

/** Three's `#include <chunk>` expanded, as `WebGLProgram` does before compiling. */
function resolveIncludes(source: string): string {
    return source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, name: string) => resolveIncludes((ShaderChunk as Record<string, string>)[name] ?? ""));
}

/** Every global attribute, uniform and varying declaration (name → how many times). */
function declarations(source: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const match of Array.from(source.matchAll(/^[ \t]*(?:attribute|uniform|varying)\s+(?:(?:highp|mediump|lowp)\s+)?\w+\s+(\w+)\s*(?:\[[^\]]*\])?\s*;/gm))) {
        counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
    }
    return counts;
}

/** The ark-specific ones only (three's own chunks declare theirs under #ifdef branches). */
const ours = (name: string) => /^(ark|vArk|motion|look|shell)/i.test(name);

function compose(options: Partial<AnimalMaterialOptions>) {
    const material = animalMaterial({map: null, behaviour: null, minY: 0, maxY: 1, animated: true, ...options});
    const shader = {vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, {value: unknown}>, defines: material.defines};
    (material.onBeforeCompile as (s: typeof shader, r: unknown) => void)(shader, null);
    return {vertex: resolveIncludes(shader.vertexShader), fragment: resolveIncludes(shader.fragmentShader), uniforms: shader.uniforms};
}

const bones = new DataTexture(new Float32Array(16), 2, 2);
const chain = {neck: 3, head: 4, neckPivot: [0, 0.5, 0.4] as [number, number, number], headPivot: [0, 0.6, 0.6] as [number, number, number], yaw: 1, up: 0.5, down: 0.6, neckShare: 0.4};
const fox = speciesLook("red-fox", "quadruped", 0, new BoxGeometry(0.4, 0.4, 1)) ?? undefined;

const VARIANTS: Array<[string, Partial<AnimalMaterialOptions>]> = [
    ["far, plain", {animated: false, level: "far"}],
    ["near, plain", {}],
    ["near with the look pass", {look: fox, level: "near"}],
    ["near fur shells", {look: fox, level: "near", shell: true, shellLength: 0.02}],
    ["rigged, look chain, look pass", {rig: bones, lookChain: chain, look: fox, level: "near"}],
    ["rigged, no head bone", {rig: bones, lookChain: null, look: fox, level: "near"}],
    ["rigged, bound in another stance than the near model's (BIG-CATS)", {rig: bones, lookChain: chain, look: fox, level: "near", restRow: 1}]
];

test("every lane's animal-shader globals are declared once (no attribute clash), in every variant the scene builds", () => {
    assert.ok(fox, "the red fox has a look (animal-look.json)");
    for (const [label, options] of VARIANTS) {
        const {vertex, fragment} = compose(options);
        for (const [stage, source] of [["vertex", vertex], ["fragment", fragment]] as const) {
            const twice = Array.from(declarations(source).entries()).filter(([name, n]) => n > 1 && ours(name));
            assert.deepEqual(twice, [], `${label}, ${stage}: declared more than once: ${twice.map(([name, n]) => `${name}×${n}`).join(", ")}`);
        }
        assert.ok(!/#include\s*</.test(vertex) && !/#include\s*</.test(fragment), `${label}: an include left unexpanded`);
    }
});

test("the head look (arkLook, vec4: w is lane L2's body channel) and the coat (arkCoat, vec2) are separate attributes, and the variation's arkVary is there", () => {
    const {vertex} = compose({rig: bones, lookChain: chain, look: fox, level: "near"});
    const attributes = Array.from(vertex.matchAll(/^[ \t]*attribute\s+(\w+)\s+(\w+)\s*;/gm)).map((m) => `${m[1]} ${m[2]}`);
    assert.ok(attributes.includes("vec4 arkLook"), attributes.join(", "));
    assert.ok(attributes.includes("vec2 arkCoat"), attributes.join(", "));
    assert.ok(attributes.some((a) => a.endsWith(" arkVary")), attributes.join(", "));
    assert.equal(attributes.filter((a) => a.endsWith(" arkLook")).length, 1);
});

test("the attribute slots stay within WebGL's 16 with every pass on (rig, look chain, fur shell, L2's body wave)", () => {
    // Three's own: position, normal, uv (1 each) and instanceMatrix (4). Ours: one slot each (a vec4 is one slot, so
    // widening arkLook to vec4 for L2's body channel costs none).
    const swimmer = {motionHead: 0.1, motionPower: 2, motionTip: 0.1, motionLift: 0, motionStretch: 0, motionFin: 0, motionWavesL2: 0.9, motionAxisL2: 0};
    for (const [label, options] of [
        ["rigged fur shell with a body wave", {rig: bones, lookChain: chain, look: fox, level: "near" as const, shell: true, shellLength: 0.02, bodyMotion: swimmer}],
        ["near fur shell with a body wave", {look: fox, level: "near" as const, shell: true, shellLength: 0.02, bodyMotion: swimmer}]
    ] as const) {
        const {vertex} = compose(options);
        const ours = Array.from(new Set(Array.from(vertex.matchAll(/^[ \t]*attribute\s+(\w+)\s+(\w+)\s*;/gm)).map((m) => m[2])));
        const slots = 3 + 4 + ours.length;
        assert.ok(slots <= 16, `${label}: ${slots} slots (${ours.join(", ")})`);
        assert.ok(/arkLook\.w >= 1\.0/.test(vertex), `${label}: the body channel is read`);
    }
});

test("a bird with no body motion turns and droops its head and bill whole (the great white pelican's bill bent mid-way)", () => {
    // The live great white pelican's model file: plan bird, no motion, no tail, still_z -0.0707, box height ±0.5656.
    const pelican = {plan: "bird", still_z: -0.0707, extent: {min: [-0.2001, -0.5656, -0.5], max: [0.2028, 0.5656, 0.5]}};
    const span = fallbackHeadSpan(pelican as never, -0.5656, 0.5656);
    assert.equal(span.still, -0.0707);
    assert.equal(span.rear, -0.5);
    // ... and only above the body's middle height: the breast and the feet, as far forward as the head, stay put.
    assert.ok(span.floor[0] > -0.01 && span.floor[1] < 0.2);   // below the bill tip (y 0.21), above the feet
    assert.equal(span.floor[2], -0.0707);   // the look's pivot in the neck
    // The shader's look ramp ends 0.12 of the body back from still, the droop starts 0.14 back: both behind the bill's
    // base (z about 0.05 on this model), so every bill vertex takes the same turn.
    const run = span.still - span.rear;
    assert.ok(span.still - 0.12 * run < 0.05 && span.still - 0.14 * run < 0.05);
    // Before: the box's height stood in for z, and the look's ramp ran from z 0.23 to 0.43, mid-bill.
    const old = {still: 0.5656, rear: -0.5656};
    assert.ok(old.still - 0.12 * (old.still - old.rear) > 0.4);
    // Every other plan keeps what it had.
    assert.deepEqual(fallbackHeadSpan({plan: "mammal", still_z: 0.29} as never, -0.39, 0.39), {still: 0.39, rear: -0.39, floor: [-1e4, -1e4 + 1, 0]});
    assert.deepEqual(fallbackHeadSpan(null, -0.3, 0.4), {still: 0.4, rear: -0.3, floor: [-1e4, -1e4 + 1, 0]});
    const material = animalMaterial({map: null, behaviour: pelican as never, minY: -0.5656, maxY: 0.5656, animated: true} as AnimalMaterialOptions);
    assert.ok(material);
});
