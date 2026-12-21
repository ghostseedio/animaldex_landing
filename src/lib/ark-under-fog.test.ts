import assert from "node:assert/strict";
import test from "node:test";
import {Color, Fog, FogExp2, ShaderChunk} from "three";
import "@/ark-scene/air";
import {installOneFog, makeUnderFog, ONE_FOG_FACTOR, UnderFog, underFogShared} from "@/ark-scene/under-fog";

test("ARK-SLOW 12-21: the underwater haze is a linear fog to three (one program), its density kept as before", () => {
    assert.ok(installOneFog(), "three's fog chunk was patched");
    assert.ok(ShaderChunk.fog_fragment.includes(ONE_FOG_FACTOR), "the fog chunk works either curve out");
    assert.ok(!ShaderChunk.fog_fragment.includes("float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );"), "no bare linear factor left");
    // (Still after the air, as before: `ark-air.test.ts`.)
    assert.ok(ShaderChunk.fog_fragment.indexOf("arkAirAmount") < ShaderChunk.fog_fragment.indexOf("fogFactor"));
    for (const line of ShaderChunk.fog_fragment.split("\n")) assert.ok(!/\S\s*#(if|endif|else)/.test(line), `a directive mid-line: ${line}`);

    const under = makeUnderFog(new Color("#2b6f78"), 0.058);
    assert.ok(under instanceof UnderFog && under instanceof Fog && !(under instanceof FogExp2), "three keys it as the linear fog (no FOG_EXP2 programs)");
    assert.ok((under as unknown as {isFog: boolean}).isFog && !(under as unknown as {isFogExp2?: boolean}).isFogExp2);
    assert.ok(underFogShared(under), "no fog variants to warm");
    assert.ok(Math.abs(under.density - 0.058) < 1e-12);
    under.density = 0.16;
    assert.ok(Math.abs(under.density - 0.16) < 1e-12);
    assert.ok((under as UnderFog).near < 0, "carried as a negative near");
    assert.ok(!underFogShared(new FogExp2(0xffffff, 0.1)) && !underFogShared(new Fog(0xffffff, 10, 100)));
});

test("ARK-SLOW 12-21: the one fog factor is three's exp2 curve under the water and its linear curve above it", () => {
    // (The GLSL factor evaluated as written, for the uniforms three hands each fog.)
    const factor = (near: number, far: number, z: number) => (near < 0 ? 1 - Math.exp(-near * near * z * z) : smoothstep(near, far, z));
    const smoothstep = (a: number, b: number, x: number) => {
        const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
        return t * t * (3 - 2 * t);
    };
    const under = new UnderFog(0x2b6f78, 0.058);
    const exp2 = new FogExp2(0x2b6f78, 0.058);
    const air = new Fog(0xffffff, 60, 900);
    for (const z of [0, 1, 5, 12, 30, 80, 400]) {
        assert.ok(Math.abs(factor(under.near, under.far, z) - (1 - Math.exp(-exp2.density * exp2.density * z * z))) < 1e-12, `under the water at ${z} m`);
        assert.equal(factor(air.near, air.far, z), smoothstep(air.near, air.far, z), `in the air at ${z} m`);
    }
});
