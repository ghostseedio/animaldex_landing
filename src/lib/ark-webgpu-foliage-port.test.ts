import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

// WEBGPU, lane RIG-FIX (12-05, "island_far trees drawn grey"): the foliage material's TSL port ("vegetation:foliage").
// Its pictures are checked against WebGL's by the parity script; here, the wiring and what the GLSL does that it keeps.

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const port = read("src/ark-scene/gpu/webgpu/ports/vegetation/foliage.ts");

test("the foliage material hands itself to the port, and the WebGPU build registers it", () => {
    const vegetation = read("src/ark-scene/vegetation.ts");
    assert.match(vegetation, /return gpuPort\("vegetation:foliage", material, \{windAmount, windHeight, cards\}\);/);
    assert.match(read("src/ark-scene/gpu/webgpu/register.ts"), /import "@\/ark-scene\/gpu\/webgpu\/ports\/vegetation\/foliage";/);
    assert.match(port, /registerGpuPort<FoliagePortOptions>\("vegetation:foliage"/);
    // Once a material (the wrappers and rocks build on the same one).
    assert.match(port, /if \(material\.userData\.arkFoliagePorted\) return material;/);
});

test("the port draws the leaf picture on cards only, tints leaves by their instance and turns the stock vertex colour off", () => {
    // (The grey trees: r170's materialColor carries the map, over every crown; the GLSL multiplies it by vArkCard.)
    assert.doesNotMatch(port.match(/^import \{[^}]*\} from "three\/tsl";/m)![0], /\bmaterialColor\b/);
    assert.match(port, /mix\(vec4\(1\), texture\(map, uv\(\)\), card\)/);
    assert.match(port, /mix\(vec3\(1\), tint, leaf\)/);
    assert.match(port, /material\.vertexColors = false;/);
});

test("the port keeps every wrapper the GLSL foliage has (press, bare rounds, grazing) and reads the plant's frame from the instance texture", () => {
    for (const wrapper of ["withGrassPress", "withGrassClear", "withGrazing"]) assert.match(read("src/ark-scene/vegetation.ts"), new RegExp(`${wrapper}\\(`));
    assert.match(port, /\/-press\\b\/\.test\(key\)/);
    assert.match(port, /\/-clear\\b\/\.test\(key\)/);
    assert.match(port, /defines\?\.ARK_GRAZED/);
    // No extra vertex buffers (WebGPU allows 8): the instance's columns come from the instance texture.
    for (const column of ["arkM0", "arkM1", "arkM2", "arkM3"]) assert.match(port, new RegExp(`list\\("${column}"\\)`));
    assert.doesNotMatch(port, /instanceMatrix|attribute\("arkM/);
});

// The library trees (asset-trees.ts windMaterial), "vegetation:asset-tree": their leaves' cut-out in the picture and the
// shadow (unported, every leaf card drew and cast whole: one solid near-black shadow per crown).
const tree = read("src/ark-scene/gpu/webgpu/ports/vegetation/asset-tree.ts");

test("the library trees' material hands itself to its port, and the WebGPU build registers it", () => {
    assert.match(read("src/ark-scene/asset-trees.ts"), /return gpuPort\("vegetation:asset-tree", material, \{doubleSided, near, conifer\}\);/);
    assert.match(read("src/ark-scene/gpu/webgpu/register.ts"), /import "@\/ark-scene\/gpu\/webgpu\/ports\/vegetation\/asset-tree";/);
    assert.match(tree, /registerGpuPort<AssetTreePortOptions>\("vegetation:asset-tree"/);
    assert.match(tree, /if \(material\.userData\.arkAssetTreePorted\) return material;/);
});

test("the tree port cuts its leaves by the atlas in the picture and in the shadow, as the GLSL and leafDepthMaterial", () => {
    const glsl = read("src/ark-scene/asset-trees.ts");
    // (The GLSL's cut: the same threshold and the same code in the vertex colour's alpha.)
    assert.match(glsl, /arkLeafTexel\.a < \$\{LEAF_CUT\.toFixed\(2\)\}\) discard;/);
    assert.match(glsl, /float arkCode = floor\(color\.a \* 255\.0 \+ 0\.5\);/);
    assert.match(tree, /attribute\("color", "vec4"\)\.w\.mul\(255\)\.add\(0\.5\)/);
    assert.match(tree, /If\(texd\.greaterThan\(0\.5\)\.and\(leafTexel\.a\.lessThan\(LEAF_CUT\)\), \(\) => \{\s*Discard\(\);/);
    assert.match(tree, /material\.shadowNode = cutoutShadow\(/);
    // Opaque: the colour's alpha is the leaf code, never an opacity.
    assert.match(tree, /return vec4\(c, 1\);/);
    assert.match(tree, /material\.vertexColors = false;/);
});

// (RIG-FIX, 12-05, the town's sky 25% darker and blue on WebGPU: SkyMesh's node material fogged by default.)
test("the sky dome's node material keeps its source's fog setting (a ShaderMaterial is unfogged), and the islands give the core their scene", () => {
    assert.match(read("src/ark-scene/gpu/webgpu/ports/look/sky-haze.ts"), /material\.fog = source\.fog === true;/);
    for (const island of ["town", "wild"]) {
        assert.match(read(`src/ark-scene/islands/${island}/entry.ts`), /const scene = new Scene\(\);[\s\S]{0,400}gpuPort\("core:scene", scene\);/);
    }
});

// (RIG-FIX, 12-05, "street trees bare at night" / "distant trees missing": one leaf-cell array node shared by every
// tree material read zeros in the builds after the first, so every leaf sampled the atlas's empty corner and was cut.)
test("the tree port makes its leaf-cell array per material, never one module-level node", () => {
    assert.doesNotMatch(tree, /^const cells = /m);
    assert.match(tree, /const leafCells = \(\): N => \{/);
    assert.match(tree, /const cells = leafCells\(\);\s*const rect = cells\.element\(/);
});

// (RIG-FIX, 12-05, tree stage 2: the relief on the shading normal and the image-based light from overhead.)
test("the tree port bumps its normal as the GLSL (bark relief, each leaf's picture, the near bark) and adds the IBL from straight up", () => {
    const glsl = read("src/ark-scene/asset-trees.ts");
    assert.match(glsl, /vec2 lxy = \(arkLeafTexel\.gb \* 2\.0 - 1\.0\) \* 0\.9;/);
    assert.match(tree, /const lxy = leafP\.yz\.mul\(2\)\.sub\(1\)\.mul\(0\.9\);/);
    assert.match(glsl, /dFdy\(arkBarkRelief\) \* q2\) \* 0\.03;/);
    assert.match(tree, /dFdy\(reliefP\)\.mul\(q2\)\)\)\.mul\(0\.03\);/);
    assert.match(tree, /dFdy\(barkHP\)\.mul\(r2\)\)\)\.mul\(0\.035\);/);
    // (three multiplies the normal node by faceDirection: the port's own flip cancels it.)
    assert.match(tree, /return n\.mul\(faceDirection\);/);
    assert.match(glsl, /arkSky \+= getIBLIrradiance\(arkUp\);/);
    assert.match(tree, /pmremTexture\(env\.value, vec3\(0, 1, 0\), float\(1\)\)/);
    assert.match(tree, /reference\("environmentIntensity", "float", builder\.scene\)/);
});
