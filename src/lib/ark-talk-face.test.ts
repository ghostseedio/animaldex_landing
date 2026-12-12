/**
 * TALKING ANIMALS (lane C34-TALES, owner 12-12): the face and gesture performance layer (`talk-face.ts`) and its jaw
 * style in the shader (`animal-material.ts` JAW_VERTEX, the WebGPU port `ports/rig/jaw.ts`).
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CHEW_STYLES, chewChannel} from "@/ark-scene/chew";
import {TRUNK_STYLE_INDEX, trunkChannel} from "@/ark-scene/trunk-feed";
import {TALK_STYLE_INDEX, blinkTimes, headTurnTo, jawFromEnvelope, performAt, talkChannel, talkGape, type Line} from "@/ark-scene/talk-face";

test("the talking jaw is its own style after the chews and the trunk, and never collides with them", () => {
    assert.equal(TALK_STYLE_INDEX, TRUNK_STYLE_INDEX + 1);
    assert.equal(TRUNK_STYLE_INDEX, CHEW_STYLES.length);
    assert.equal(talkChannel(0), 0);
    for (const g of [0.01, 0.3, 0.7, 1, 1.4]) {
        const w = talkChannel(g);
        const k = -w - 1;
        assert.equal(Math.floor(k), TALK_STYLE_INDEX, `style of ${g}`);
        assert.ok(Math.abs((k - Math.floor(k)) / 0.99 - Math.min(g, 1)) < 1e-9, `gain of ${g}`);
        for (const s of CHEW_STYLES) assert.ok(chewChannel(s, 1) > w, `${s} below talk`);
        assert.ok(trunkChannel(1) > w);
    }
});

test("both shaders open the jaw by the gain for the talk style (no rhythm), checked before the trunk", () => {
    const gl = readFileSync("src/ark-scene/animal-material.ts", "utf8");
    const at = gl.indexOf("if (chewStyle > 6.5)");
    assert.ok(at > 0 && at < gl.indexOf("chewStyle > 5.5"), "talk before the trunk in GLSL");
    assert.match(gl.slice(at, at + 1200), /float drop = chewGain \* jawIn \* 0\.45;/);
    const gpu = readFileSync("src/ark-scene/gpu/webgpu/ports/rig/jaw.ts", "utf8");
    const g = gpu.indexOf("chewStyle.greaterThan(6.5)");
    assert.ok(g > 0 && g < gpu.indexOf("chewStyle.greaterThan(5.5)"), "talk before the trunk in TSL");
    assert.match(gpu.slice(g, g + 600), /chewGain\.mul\(jawIn\)\.mul\(0\.45\)/);
});

test("the open mouth is tinted only on the talk path: zero for every other style, a dark red under the opening", () => {
    const gl = readFileSync("src/ark-scene/animal-material.ts", "utf8");
    const talk = gl.indexOf("if (chewStyle > 6.5)");
    const trunk = gl.indexOf("chewStyle > 5.5");
    let writes = 0;
    for (let i = gl.indexOf("vArkMouth = "); i >= 0; i = gl.indexOf("vArkMouth = ", i + 1)) writes++;
    assert.equal(writes, 2, "reset once, set once");
    assert.ok(gl.indexOf("vArkMouth = 0.0;") < gl.indexOf("${JAW_VERTEX}"), "reset before the jaw runs");
    const set = gl.indexOf("vArkMouth = smoothstep(0.3, 0.75, chewGain) * jawIn");
    assert.ok(set > talk && set < trunk, "set inside the talk branch only");
    assert.match(gl, /diffuseColor\.rgb = mix\(diffuseColor\.rgb, mix\(vec3\(0\.33, 0\.22, 0\.22\), vec3\(0\.11, 0\.07, 0\.07\), vArkMouthBack\), clamp\(vArkMouth \* 1\.6, 0\.0, 0\.7\)\);/);
    // (round 3: a dusky mouth, darker toward the throat, seen only with a real gape)
    assert.ok(gl.indexOf("vArkMouthBack = 0.0;") < gl.indexOf("${JAW_VERTEX}"), "the depth is reset before the jaw runs too");
});

test("the face hook is development only and never set by the live world", () => {
    const src = readFileSync("src/ark-scene/index.ts", "utf8");
    const sets = src.match(/forcedFaces\.set\(/g) ?? [];
    assert.equal(sets.length, 1, "set only by the debug hook");
    const hook = src.indexOf("forceFace: (id: string");
    const debugAt = src.indexOf('if (process.env.NODE_ENV !== "production") (window as unknown as {__arkDebug?: unknown}).__arkDebug = {');
    assert.ok(debugAt > 0 && hook > debugAt, "inside the development-only __arkDebug");
    // (every read of it in the live loop is gated on the map being non-empty: with no actors, nothing changes)
    const reads = src.match(/forcedFaces\.(has|get)\(/g) ?? [];
    const gated = src.match(/forcedFaces\.size && [^;\n]*forcedFaces\.(has|get)\(/g) ?? [];
    assert.ok(reads.length >= 4 && gated.length === reads.length, `every read gated (${gated.length}/${reads.length})`);
    // (an actor is neither startled off its mark nor eased off a scene partner: the wary-distance push skips it)
    const apart = src.indexOf("e.apart = undefined;\n                continue;");
    assert.ok(apart > 0 && src.lastIndexOf("forcedFaces.has(e.animal.id)", apart) > apart - 400, "the keep-apart push skips actors");
});

test("the jaw follows the voice: shut in silence, open on loud syllables, closing between them, within the kind's gape", () => {
    const fps = 30;
    // (silence, then 4 syllables of 0.2 s with 0.1 s dips, then silence)
    const rms: number[] = [];
    for (let i = 0; i < 15; i++) rms.push(0.001);
    for (let s = 0; s < 4; s++) {
        for (let i = 0; i < 6; i++) rms.push(0.2);
        for (let i = 0; i < 3; i++) rms.push(0.02);
    }
    for (let i = 0; i < 20; i++) rms.push(0.0005);
    const jaw = jawFromEnvelope(rms, {fps, gape: 0.55});
    assert.equal(jaw.length, rms.length);
    assert.ok(jaw.slice(0, 15).every((v) => v === 0), "shut before it speaks");
    assert.ok(Math.max(...jaw) > 0.4 && Math.max(...jaw) <= 0.55 + 1e-9, "opens, within a beak's gape");
    assert.ok(jaw[jaw.length - 1] < 0.02, "shut again after");
    // closes between syllables: the frame after each dip is lower than the syllable's peak
    const peak = Math.max(...jaw.slice(15, 21));
    assert.ok(jaw[23] < peak * 0.6, `dips between syllables (${jaw[23]} vs ${peak})`);
    assert.equal(talkGape("flying_bird", "common-raven"), 0.55);
    assert.equal(talkGape("quadruped", "brown-bear"), 1);
});

const lines: Line[] = [
    {who: "bear", to: "leopard", t0: 0.4, t1: 2.4, emotion: "indignant", gesture: "paw_lift"},
    {who: "leopard", to: "bear", t0: 2.9, t1: 4.6, emotion: "smug", gesture: "toss"},
    {who: "bear", to: "leopard", t0: 4.4, t1: 6.2, emotion: "surprised"}
];
const jaws = {bear: Array.from({length: 240}, (_, f) => (lines.some((l) => l.who === "bear" && f / 30 >= l.t0 && f / 30 < l.t1) ? 0.6 : 0)), leopard: Array.from({length: 240}, (_, f) => (f / 30 >= 2.9 && f / 30 < 4.6 ? 0.5 : 0))};
const input = {cast: ["bear", "leopard"], lines, jaws, fps: 30, duration: 8};

test("the speaker looks at whom it talks to and the listener at the speaker; its line's gesture is cued", () => {
    const f = performAt(input, 1.0);
    assert.equal(f.bear.look, "leopard");
    assert.equal(f.leopard.look, "bear");
    assert.equal(f.bear.jaw, 0.6);
    assert.equal(f.leopard.jaw, 0);
    assert.equal(f.bear.cue?.name, "paw_lift");
    // a smug line: half lids and chin up on the speaker; the listener's eye-roll a beat in (head up and aside)
    const g = performAt(input, 4.0);
    assert.ok(g.leopard.lids >= 0.3, `smug lids ${g.leopard.lids}`);
    assert.ok(g.bear.pitch > 0.05 && g.bear.yaw > 0.05, `eye-roll ${g.bear.pitch} ${g.bear.yaw}`);
});

test("a surprise gets a double-take with wide eyes; every amount stays within a real head's range", () => {
    let away = 0;
    for (let t = 0; t < 8; t += 1 / 30) {
        const f = performAt(input, t);
        for (const id of input.cast) {
            const x = f[id];
            assert.ok(Math.abs(x.yaw) <= 0.45 && Math.abs(x.pitch) <= 0.35, `${id} at ${t}: ${x.yaw} ${x.pitch}`);
            assert.ok(x.lids >= 0 && x.lids <= 1 && x.jaw >= 0 && x.jaw <= 1);
        }
        if (t > 4.4 && t < 6.2) away = Math.max(away, Math.abs(f.leopard.yaw));
    }
    assert.ok(away > 0.2, `double-take ${away}`);
});

test("blinks every few seconds and at each turn, the same every render", () => {
    const b = blinkTimes("bear", 30, [5.05, 12.3]);
    assert.deepEqual(b, blinkTimes("bear", 30, [5.05, 12.3]));
    for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1]);
    assert.ok(b.length >= 5 && b.length <= 14, `${b.length} blinks in 30 s`);
    assert.ok(b.some((t) => Math.abs(t - 12.35) < 0.61));
});

test("the head turn to a target: left is +yaw, clamped to the head's limits", () => {
    // facing +z (yaw 0): a target at +x is at a larger heading, to its left
    const left = headTurnTo({x: 0, y: 1, z: 0, yaw: 0}, {x: 1, y: 1, z: 1});
    assert.ok(Math.abs(left.yaw - Math.PI / 4) < 1e-9);
    const right = headTurnTo({x: 0, y: 1, z: 0, yaw: 0}, {x: -1, y: 1, z: 1});
    assert.ok(right.yaw < 0);
    const behind = headTurnTo({x: 0, y: 1, z: 0, yaw: 0}, {x: 0.1, y: 1, z: -5});
    assert.equal(behind.yaw, 1.2);
    const up = headTurnTo({x: 0, y: 1, z: 0, yaw: 0}, {x: 0, y: 3, z: 1});
    assert.equal(up.pitch, 0.5);
});

test("round 2: a cat talks with a small gape and a level chin; a mustelid's small mouth opens wide", async () => {
    const {talkGape, chinCap} = await import("@/ark-scene/talk-face");
    assert.equal(talkGape("quadruped", "leopard"), 0.4);
    assert.equal(talkGape("quadruped", "amur-leopard"), 0.4);
    assert.equal(talkGape("quadruped", "domestic-cat"), 0.4);
    assert.equal(talkGape("quadruped", "honey-badger"), 1);
    assert.equal(talkGape("quadruped", "brown-bear"), 1);
    assert.ok(chinCap("leopard") < 0.1 && chinCap("brown-bear") > chinCap("leopard"));
});
