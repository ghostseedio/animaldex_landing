import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {IDLE_UNIFORMS, INSTANCE_LISTS, INSTANCE_SLOTS, INSTANCE_TEXTURE_WIDTH, instanceTexel} from "@/ark-scene/gpu/webgpu/ports/rig/instance-layout";
import {motionUniforms} from "@/lib/talking-models/behaviour";
import {L2_BODY_NONE} from "@/ark-scene/locomotion/swim";

// WEBGPU, lane RIG-FIX: the animal material's TSL port ("rig:animal"). Its pictures are checked against WebGL's by the
// harness (gpu/webgpu/ports/rig/README.md) and the parity script; here, what three-free code can check.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

test("every per-instance list the WebGL animal shader reads has its slot in the instance texture, and an instance never splits across a row", () => {
    const material = read("src/ark-scene/index.ts") + read("src/ark-scene/animal-look.ts") + read("src/ark-scene/ark-variation.ts") + read("src/ark-scene/far-walk.ts") + read("src/ark-scene/rig-player.ts");
    for (const name of INSTANCE_LISTS) assert.ok(material.includes(`"${name}"`) || name === "arkVary", `${name} is set somewhere`);
    assert.deepEqual([...INSTANCE_SLOTS], [...INSTANCE_LISTS, "arkM0", "arkM1", "arkM2", "arkM3"]);
    assert.equal(INSTANCE_TEXTURE_WIDTH % INSTANCE_SLOTS.length, 0);
    assert.ok(INSTANCE_TEXTURE_WIDTH <= 4096);
    // Instance i's last slot is on the same row as its first.
    for (const i of [0, 1, 511, 512, 513, 5000]) {
        const first = instanceTexel(i, 0);
        const last = instanceTexel(i, (INSTANCE_SLOTS.length - 1) as 9);
        assert.equal(Math.floor(first / INSTANCE_TEXTURE_WIDTH), Math.floor(last / INSTANCE_TEXTURE_WIDTH), String(i));
        assert.equal(first, i * INSTANCE_SLOTS.length);
    }
});

test("the near level's motion reads every motion uniform the material makes (the model's, lane L2's, the look's and the tail's)", () => {
    const motion = motionUniforms({motion: {kind: "swim", axis: "x", amplitude: 0.1, frequency: 1, waves: 1}, extent: {min: [-0.3, 0, -1], max: [0.3, 0.5, 1]}, tail: {base: [0, 0.2, -0.6], length: 0.4}} as never)!;
    assert.ok(motion);
    const made = new Set([...Object.keys(motion), ...Object.keys(L2_BODY_NONE), "arkDroop", "arkHeadFloor", "arkTailHabit", "arkTailBaseY", "arkTailWag", "arkClock"]);
    assert.deepEqual([...IDLE_UNIFORMS].sort(), Array.from(made).sort());
    // And the material makes each of them (its uniforms by name).
    const source = read("src/ark-scene/animal-material.ts");
    for (const name of ["arkDroop", "arkHeadFloor", "arkTailHabit", "arkTailBaseY", "arkTailWag"]) assert.match(source, new RegExp(`\\b${name}: \\{value`), name);
    assert.match(source, /\barkClock: ARK_CLOCK,/);
});

test("the animal material hands itself to the port, and the WebGPU build registers it", () => {
    const material = read("src/ark-scene/animal-material.ts");
    assert.match(material, /return gpuPort\("rig:animal", material, options\);/);
    assert.match(read("src/ark-scene/gpu/webgpu/register.ts"), /import "@\/ark-scene\/gpu\/webgpu\/ports\/rig\/animal";/);
    // Its planar and contact shadows (A4) too, on the body's own posed point; its shadow-map depth is the material's own
    // positionNode (no GLSL depth material in the node build).
    assert.match(material, /gpuPort\("rig:planar", planar, \{source: material, contact\}\)/);
    assert.match(read("src/ark-scene/gpu/webgpu/register.ts"), /import "@\/ark-scene\/gpu\/webgpu\/ports\/rig\/planar";/);
    assert.match(material, /if \(gpuNodes\(\)\) return null;/);
    // The port reads its instance lists from the texture, never as attributes (WebGPU's 8 vertex buffers).
    const port = ["animal", "rig-skin", "idle", "jaw", "defence", "vary", "planar"].map((n) => read(`src/ark-scene/gpu/webgpu/ports/rig/${n}.ts`)).join("\n");
    for (const name of INSTANCE_LISTS) assert.doesNotMatch(port, new RegExp(`attribute\\("${name}"`), name);
    // (r170 writes an int uniform as a float's bits: the look masks go as float halves.)
    assert.doesNotMatch(port, /uniform\([^)]*"int"\)/);
    // Once a material: ported twice, its nodes wrap themselves (the coat's hue turned twice; the harness's 12-05 drift).
    assert.match(read("src/ark-scene/gpu/webgpu/ports/rig/animal.ts"), /if \(material\.userData\.arkRigNodes\) return material;/);
});

// PERF's first view (a0a14e4e1): the animal materials share one node build per key (`userData.arkSharedBuild`). A shared
// build draws every species of its key, so nothing in it may hold one material's values: each is read as it is drawn.
test("the animal ports read every material value per draw and key every choice they make while building", () => {
    const animal = read("src/ark-scene/gpu/webgpu/ports/rig/animal.ts");
    const skin = read("src/ark-scene/gpu/webgpu/ports/rig/rig-skin.ts");
    const planar = read("src/ark-scene/gpu/webgpu/ports/rig/planar.ts");
    const look = read("src/ark-scene/gpu/webgpu/ports/look/animal-look.ts");
    const drawn = read("src/ark-scene/gpu/webgpu/ports/rig/drawn.ts");
    // (onRenderUpdate is once a render: a per-material value must be onObjectUpdate.)
    assert.doesNotMatch(skin, /\.onRenderUpdate\(/);
    assert.match(drawn, /\.onObjectUpdate\(/);
    assert.doesNotMatch(drawn, /\.onRenderUpdate\(/);
    // The animal port's own: only `track` itself (kept for the shared scene uniforms) may use onRenderUpdate.
    const body = animal.slice(animal.indexOf('registerGpuPort<AnimalMaterialOptions>("rig:animal"'));
    assert.doesNotMatch(body, /\btrack\(|\.onRenderUpdate\(/);
    assert.match(body, /shareBuild\(material, options\);/);
    // A build holding values of its own is never shared (coats, the hen's map, the feather, a reflection).
    assert.match(animal, /const own = Boolean\(options\.petCoat \|\| options\.petPaint \|\| options\.sexCoat \|\| options\.feather \|\| options\.reflect\);/);
    assert.match(animal, /material\.userData\.arkSharedBuild = !own;/);
    // The look chain changes the graph and was not in WebGL's key.
    assert.match(animal, /options\.rig && options\.lookChain \? "-chain" : ""/);
    // The twins: their source's values and key, shared as their source.
    assert.match(planar, /material\.userData\.arkRigSource = source;/);
    assert.match(planar, /\$\{key\(\)\}\|\$\{source\.customProgramCacheKey\(\)\}/);
    assert.match(planar, /material\.userData\.arkSharedBuild = sharesBuild\(source\);/);
    // LOOK's uniforms and the shut lids' skin map: the drawn material's.
    const liveFn = look.slice(look.indexOf("function live("), look.indexOf("function uniformsOf("));
    assert.doesNotMatch(liveFn, /\.onRenderUpdate\(/);
    assert.match(look, /texture\(options\.map, uv\(\)\)\.onObjectUpdate/);
});

// (RIG-FIX, 12-06, the flip's live tour and SURFACES' high tier: a reflected animal's pipeline had 17 inter-stage
// variables, WebGPU's limit 16, and every frame after it failed validation.)
test("the animal port keeps its varyings within WebGPU's 16: the rest point and the dim in one, no defence on a reflection", () => {
    const port = readFileSync(path.join(process.cwd(), "src/ark-scene/gpu/webgpu/ports/rig/animal.ts"), "utf8");
    assert.match(port, /varying\(vec4\(positionGeometry, instance\.y\), "vArkVaryPos"\)/);
    assert.doesNotMatch(port, /"vArkDim"/);
    assert.match(port, /const defence = options\.reflect \? null : \(varyingProperty\("vec2", "vArkDefence"\)/);
});
