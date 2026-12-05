/**
 * PERF (2026-12-06, coordinator 70: the unported list): the falls' mist, the crater's steam vents and the falls' spray
 * (`islands/wild/render/falls.ts`) were ShaderMaterials the node renderer left out. Their ports ("effects:falls-mist",
 * "effects:falls-spray", `gpu/webgpu/ports/effects/falls.ts`) keep the scene's uniform objects and place each puff as a
 * world position (so the Ark's air fogs it); the spray's points become quads over the Points' own arrays.
 */
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import "./ark-webgpu-test-globals";
import {BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Texture, Vector2, Vector3} from "three/webgpu";
import {effectsFallsMist, effectsFallsSpray} from "@/ark-scene/gpu/webgpu/ports/effects/falls";
import {effectsMotes, effectsPropsMist, effectsPropsPoints} from "@/ark-scene/gpu/webgpu/ports/effects/props";
import {effectsIconTokens} from "@/ark-scene/gpu/webgpu/ports/effects/icons";
import {effectsSpiderWebs} from "@/ark-scene/gpu/webgpu/ports/effects/webs";
import {gpuPortNames} from "@/ark-scene/gpu/ports";
import "@/ark-scene/gpu/webgpu/ports/effects/register";

const shared = () => ({uFallsTime: {value: 0}, uDaylight: {value: 1}, uSun: {value: new Vector3(0, 1, 0)}, uGlint: {value: new Color(1, 1, 1)}, uWind: {value: new Vector2()}});

test("the mist keeps the scene's uniforms, is fogged, and is placed and coloured by nodes", () => {
    const uniforms = {...shared(), uStrike: {value: new Vector3()}, uWidth: {value: 4}, uDensity: {value: 0.3}, uVent: {value: 0}, uHug: {value: 1}};
    const source = new ShaderMaterial({uniforms, transparent: true, depthWrite: false, fog: true});
    const material = effectsFallsMist(source, {window: 600}) as unknown as {uniforms: unknown; fog: boolean; transparent: boolean; depthWrite: boolean; positionNode: unknown; colorNode: unknown; fragmentNode: unknown; vertexNode: unknown};
    assert.equal(material.uniforms, uniforms, "the very uniform objects the scene writes");
    assert.equal(material.fog, true);
    assert.equal(material.transparent, true);
    assert.equal(material.depthWrite, false);
    assert.ok(material.positionNode && material.colorNode, "placed through positionNode, coloured through colorNode");
    assert.equal(material.fragmentNode, null, "no fragment node: three would leave it unfogged");
    assert.equal(material.vertexNode, null);
});

test("the spray becomes quads over the Points' arrays, its drawn count the Points' range", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(30), 3));
    const seeds = new BufferAttribute(new Float32Array(40), 4);
    geometry.setAttribute("aSeed", seeds);
    geometry.setDrawRange(0, 6);
    const points = new Points(geometry, new ShaderMaterial({uniforms: {...shared(), uStrike: {value: new Vector3()}, uWidth: {value: 4}, uPixel: {value: 900}}, transparent: true, depthWrite: false, fog: true}));
    points.visible = false;
    const mesh = effectsFallsSpray(points, {window: 600});
    assert.equal((mesh.geometry.getAttribute("aSeed") as BufferAttribute).array, seeds.array, "the seeds' own array");
    assert.equal(mesh.visible, true, "drawn by its count, whatever the tier first was");
    mesh.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
    assert.equal((mesh.geometry as unknown as {instanceCount: number}).instanceCount, 6);
    assert.equal((mesh.material as unknown as {fog: boolean}).fog, true);
});

test("the falls name their ports where their materials are made", () => {
    assert.ok(gpuPortNames().includes("effects:falls-mist") && gpuPortNames().includes("effects:falls-spray"));
    const falls = readFileSync(path.join(process.cwd(), "src/ark-scene/islands/wild/render/falls.ts"), "utf8");
    assert.equal(falls.match(/gpuPort\("effects:falls-mist", new ShaderMaterial\(\{vertexShader: MIST_VERTEX/g)?.length, 2, "the falls' mist and each vent");
    assert.match(falls, /group\.add\(gpuObject<Points, Mesh>\("effects:falls-spray", spray, \{window: WINDOW\}\)\);/);
    const register = readFileSync(path.join(process.cwd(), "src/ark-scene/gpu/webgpu/register.ts"), "utf8");
    assert.match(register, /import "@\/ark-scene\/gpu\/webgpu\/ports\/effects\/register";/);
});

test("the props' particle fields become quads over the Points' seeds, drawn and placed by nodes", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(12), 3));
    const seeds = new BufferAttribute(new Float32Array(4), 1);
    geometry.setAttribute("seed", seeds);
    geometry.setDrawRange(0, 3);
    const uniforms = {arkTime: {value: 0}, pixelRatio: {value: 2}, opacity: {value: 0}, tint: {value: new Color()}, wind: {value: new Float32Array([0.5, 0.2])}, box: {value: new Vector3(4, 1, 4)}, speed: {value: 1}, size: {value: 0.05}, sun: {value: new Vector3(0, 1, 0)}};
    for (const vertex of ["smoke", "moth", "dew", "drift"] as const) {
        for (const fragment of ["soft", "glint"] as const) {
            const points = new Points(geometry, new ShaderMaterial({uniforms, transparent: true, depthWrite: false}));
            const mesh = effectsPropsPoints(points, {vertex, fragment});
            assert.equal((mesh.geometry.getAttribute("seed") as BufferAttribute).array, seeds.array);
            const material = mesh.material as unknown as {fog: boolean; vertexNode: unknown; fragmentNode: unknown};
            assert.ok(material.vertexNode && material.fragmentNode, `${vertex}/${fragment}`);
            assert.equal(material.fog, false, "unfogged, as the GLSL");
            mesh.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);
            assert.equal((mesh.geometry as unknown as {instanceCount: number}).instanceCount, 3);
        }
    }
});

test("the props' mist keeps the scene's uniforms and is drawn by a fragment node", () => {
    const uniforms = {arkTime: {value: 0}, opacity: {value: 0}, tint: {value: new Color()}, centre: {value: new Vector3()}, radius: {value: 9}};
    const material = effectsPropsMist(new ShaderMaterial({uniforms, transparent: true, depthWrite: false})) as unknown as {uniforms: unknown; transparent: boolean; depthWrite: boolean; fragmentNode: unknown};
    assert.equal(material.uniforms, uniforms);
    assert.ok(material.transparent && !material.depthWrite && material.fragmentNode);
});

test("the props name their ports where their materials and points are made, and draw what stands in", () => {
    assert.ok(gpuPortNames().includes("effects:props-points") && gpuPortNames().includes("effects:props-mist"));
    const effects = readFileSync(path.join(process.cwd(), "src/ark-scene/props/effects.ts"), "utf8");
    assert.match(effects, /gpuObject<Points, Object3D>\("effects:props-points", points, kind\)/);
    assert.match(effects, /gpuPort\(\s*"effects:props-mist",\s*new ShaderMaterial\(\{\s*vertexShader: MIST_VERTEX/);
    assert.match(effects, /group\.add\(f\.shown\)/);
    assert.equal(effects.match(/\.points\.visible = /g)?.length, 1, "shown and hidden together (show())");
});

test("the pollen motes become quads over their seeds, and the scene adds what stands in", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
    geometry.setAttribute("seed", new BufferAttribute(new Float32Array(3), 1));
    const mesh = effectsMotes(new Points(geometry, new ShaderMaterial({uniforms: {arkTime: {value: 0}, pixelRatio: {value: 1}, tint: {value: new Color()}}, transparent: true, depthWrite: false})));
    const material = mesh.material as unknown as {fog: boolean; vertexNode: unknown; fragmentNode: unknown};
    assert.ok(material.vertexNode && material.fragmentNode && !material.fog);
    assert.ok(gpuPortNames().includes("effects:motes"));
    const life = readFileSync(path.join(process.cwd(), "src/ark-scene/life.ts"), "utf8");
    assert.match(life, /const drawn = gpuObject<Points, Object3D>\("effects:motes", points\);/);
    assert.match(life, /points: drawn,/);
});

test("the webs keep the scene's uniforms, one pass both sides, drawn by their own nodes", () => {
    const uniforms = {uBuilt: {value: [1, 1]}, uFade: {value: [0, 0]}, uShake: {value: [0, 0]}, uShakeDir: {value: [new Vector3(0, 0, 1), new Vector3(0, 0, 1)]}, uTime: {value: 0}, uRes: {value: new Vector2(1, 1)}, uPx: {value: 0.6}, uSun: {value: new Vector3(0, 1, 0)}, uDay: {value: 1}, uDew: {value: 0}, uGlint: {value: new Color()}, uDebug: {value: 0}};
    const material = effectsSpiderWebs(new ShaderMaterial({uniforms, transparent: true, depthWrite: false, forceSinglePass: true})) as unknown as {uniforms: unknown; side: number; forceSinglePass: boolean; fog: boolean; vertexNode: unknown; fragmentNode: unknown};
    assert.equal(material.uniforms, uniforms);
    assert.ok(material.forceSinglePass && material.side === 2 && !material.fog);
    assert.ok(material.vertexNode && material.fragmentNode);
    assert.ok(gpuPortNames().includes("effects:spider-webs"));
    const webs = readFileSync(path.join(process.cwd(), "src/ark-scene/spider-webs-draw.ts"), "utf8");
    assert.match(webs, /this\.material = gpuPort\("effects:spider-webs", new ShaderMaterial\(\{/);
});

test("the far animals' icon tokens keep the scene's uniforms, fogged, placed and coloured by nodes", () => {
    const uniforms = {atlas: {value: new Texture()}, daylight: {value: 1}, worldPerPixel: {value: 0.01}, minPixels: {value: 24}, maxPixels: {value: 46}, dimTint: {value: new Color()}, mineRing: {value: new Color()}, selectedRing: {value: new Color()}};
    const material = effectsIconTokens(new ShaderMaterial({uniforms, transparent: true, depthWrite: false, fog: true})) as unknown as {uniforms: unknown; fog: boolean; positionNode: unknown; colorNode: unknown; fragmentNode: unknown};
    assert.equal(material.uniforms, uniforms);
    assert.ok(material.fog && material.positionNode && material.colorNode && material.fragmentNode === null);
    assert.ok(gpuPortNames().includes("effects:icon-tokens"));
    const icons = readFileSync(path.join(process.cwd(), "src/ark-scene/icons.ts"), "utf8");
    assert.match(icons, /material\.uniforms\.daylight = ARK_DAYLIGHT;[\s\S]{0,120}this\.material = gpuPort\("effects:icon-tokens", material\);/);
});
