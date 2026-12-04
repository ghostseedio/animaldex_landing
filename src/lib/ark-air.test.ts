import assert from "node:assert/strict";
import test from "node:test";
import {ShaderChunk, ShaderLib, UniformsLib, UniformsUtils} from "three";
import {AIR_START, ARK_AIR, airAt, setAir, toScreen} from "@/ark-scene/air";
import {daylightAt} from "@/lib/ark-daylight";

// Lane LOOK item 1 (coordinator 70, 2026-12-04): aerial perspective from the hour's own sky and sun.

const luma = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

test("noon's air is a soft blue, its sun glow weaker than a low sun's", () => {
    const air = airAt(daylightAt(12), 0.2);
    assert.ok(air.sky[2] > air.sky[0], `blue over red: ${air.sky}`);
    assert.ok(luma(air.sun) < 0.6 * luma(airAt(daylightAt(17.8), 0.2).sun), `sun part ${air.sun}`);
});

test("at sunset the air away from the sun is a dusky purple-blue under the sky, and toward the sun it glows warm", () => {
    const day = daylightAt(17.8);
    const air = airAt(day, 0.2);
    assert.ok(air.sky[2] > air.sky[1], `purple-blue (b over g): ${air.sky}`);
    const noon = airAt(daylightAt(12), 0.2);
    assert.ok(luma(air.sky) < luma(noon.sky), "darker than noon's: ridges read as silhouettes");
    assert.ok(air.sun[0] > air.sun[2] && luma(air.sun) > 0.3 * luma(air.sky), `warm glow: ${air.sun}`);
    // A low sun's air is hazier than a clear midday's.
    assert.ok(air.density > noon.density * 1.5);
});

test("under the moon the air is near black and has no sun in it", () => {
    const air = airAt(daylightAt(22), 0.2);
    assert.ok(luma(air.sky) < 0.03, `night haze ${air.sky}`);
    assert.deepEqual(air.sun, [0, 0, 0]);
});

test("cloud takes the sun's glow away and greys the haze", () => {
    const clear = airAt(daylightAt(17.5), 0);
    const overcast = airAt(daylightAt(17.5), 1);
    assert.ok(luma(overcast.sun) < 0.2 * luma(clear.sun));
    const spread = (c: [number, number, number]) => Math.max(...c) - Math.min(...c);
    assert.ok(spread(overcast.sky) < spread(clear.sky));
});

test("an animal close by is untouched: the air starts tens of metres out", () => {
    assert.ok(AIR_START >= 40);
});

test("the screen colours are three's ACES and sRGB: black stays black, brighter stays brighter, never past white", () => {
    assert.deepEqual(toScreen([0, 0, 0], 0.66).map((c) => Math.round(c * 1000)), [0, 0, 0]);
    const a = toScreen([0.2, 0.2, 0.2], 0.66);
    const b = toScreen([0.6, 0.6, 0.6], 0.66);
    assert.ok(b[0] > a[0]);
    for (const c of toScreen([50, 50, 50], 0.66)) assert.ok(c <= 1);
    // Mid grey: ACES(0.18 * 0.66 / 0.6) is about 0.12 linear, about 0.38 encoded.
    const mid = toScreen([0.18, 0.18, 0.18], 0.66)[1];
    assert.ok(mid > 0.33 && mid < 0.43, `mid grey ${mid}`);
});

test("every fogged material carries the air: the chunks hold it before three's own fog, the uniform is one shared array", () => {
    assert.ok(ShaderChunk.fog_fragment.indexOf("arkAirAmount") < ShaderChunk.fog_fragment.indexOf("fogFactor"));
    assert.ok(ShaderChunk.fog_vertex.includes("vArkAirRay"));
    assert.ok(ShaderChunk.fog_pars_fragment.includes("uniform vec4 arkAir"));
    // Every directive on its own line (three's chunks may have no newline at their ends).
    for (const chunk of [ShaderChunk.fog_fragment, ShaderChunk.fog_vertex, ShaderChunk.fog_pars_vertex, ShaderChunk.fog_pars_fragment]) {
        for (const line of chunk.split("\n")) assert.ok(!/\S\s*#(if|endif|else)/.test(line), `a directive mid-line: ${line}`);
    }
    // three clones a material's uniforms: a typed array stays shared, so one write reaches every material.
    assert.equal(UniformsUtils.clone(ShaderLib.standard.uniforms).arkAir.value, ARK_AIR.value);
    assert.equal(UniformsUtils.merge([UniformsLib.fog]).arkAir.value, ARK_AIR.value);
});

test("setAir writes the air, and turns it off under the sea", () => {
    setAir(airAt(daylightAt(12)), {x: 0, y: 1, z: 0}, 0.66);
    assert.equal(ARK_AIR.value[3], 1);
    assert.ok(ARK_AIR.value[7] > 0);
    setAir(null, {x: 0, y: 1, z: 0}, 0.66);
    assert.equal(ARK_AIR.value[3], 0);
});
