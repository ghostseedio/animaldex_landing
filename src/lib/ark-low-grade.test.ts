import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {ShaderChunk, ShaderLib, UniformsLib} from "three";
import {ARK_LOW_GRADE, setLowGrade} from "@/ark-scene/grade-low";
import {gradeAt} from "@/ark-scene/grade";
import {daylightAt} from "@/lib/ark-daylight";

test("the low tier grades where its materials tone-map; medium and high (no TONE_MAPPING) are untouched", () => {
    assert.match(ShaderChunk.tonemapping_fragment, /#if defined\( TONE_MAPPING \)\n\tgl_FragColor\.rgb = toneMapping\( gl_FragColor\.rgb \);\n[\s\S]*arkLowGrade\[ 0 \]\.w > 0\.0[\s\S]*#endif/);
    assert.match(ShaderChunk.tonemapping_pars_fragment, /uniform vec4 arkLowGrade\[ 3 \];/);
    // Shared (not copied) by every built-in material and every material that takes the fog's uniforms.
    assert.equal((ShaderLib.standard.uniforms as Record<string, unknown>).arkLowGrade, ARK_LOW_GRADE);
    assert.equal((ShaderLib.physical.uniforms as Record<string, unknown>).arkLowGrade, ARK_LOW_GRADE);
    assert.equal((UniformsLib.fog as Record<string, unknown>).arkLowGrade, ARK_LOW_GRADE);
});

test("the hour's grade: a golden hour warmer still (low has no bloom or sun glow), the blue hour as it is; none: zeros", () => {
    const golden = gradeAt(daylightAt(17.4));
    setLowGrade(golden);
    const v = ARK_LOW_GRADE.value;
    assert.ok(v[0] > golden.balance[0] && v[2] < golden.balance[2], "a warm balance squared");
    assert.ok(Math.abs(v[3] - golden.saturation) < 1e-6);
    const blue = gradeAt(daylightAt(18.6));
    setLowGrade(blue);
    assert.ok(Math.abs(v[2] - blue.balance[2]) < 1e-6, "a cool balance as it is");
    setLowGrade(null);
    assert.ok(Array.from(ARK_LOW_GRADE.value).every((x) => x === 0));
});

test("the lighting sets it only on the low tier, and no longer tints the lights", () => {
    const lighting = readFileSync("src/ark-scene/lighting.ts", "utf8");
    assert.match(lighting, /setLowGrade\(GRADE_IN_LIGHTS\.on && !\(/);
    assert.match(lighting, /if \(GRADE_IN_LIGHTS\.on && \(globalThis as \{__arkLowGradeOff\?: boolean\}\)\.__arkLowGradeOff === true\) \{/);
});

test("an overcast on the low tier (no shadows, so no clear-sky shade for cloud to take away): direct light to the sky's", () => {
    const lighting = readFileSync("src/ark-scene/lighting.ts", "utf8");
    assert.match(lighting, /if \(!this\.sun\.castShadow && !this\.underwater\) \{\n\s+const overcast = MathUtils\.smoothstep\(ARK_ENV\.cloud\.value, 0\.3, 0\.9\) \* \(1 - day\.night\);\n\s+this\.sun\.intensity \*= 1 - 0\.65 \* overcast;\n\s+this\.fill\.intensity \*= 1 \+ 0\.9 \* overcast;/);
});
