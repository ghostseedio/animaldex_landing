/**
 * The owner 12-04 (lane SURFACES, coordinator 70): "the black patch on that boulder" by the leopard gecko was its den,
 * the crack in its rock (`props/burrows.ts` rockFissure), drawn (0, 0, 0): the hole's shader had no bottom and its sky
 * fell to nothing a few half-widths in. A rock's crack and den now end `ROCK_HOLE_BOTTOM` half-widths in and keep the
 * light a crack in stone has; a burrow dug in the ground keeps its tunnel into black.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {ShaderLib, UniformsUtils} from "three";
import {burrowMaterial, ROCK_HOLE_BOTTOM, ROCK_HOLE_LIGHT} from "@/ark-scene/props/burrows";

function compiled(rock: boolean): {key: string; fragment: string} {
    const material = burrowMaterial(rock);
    const lib = ShaderLib.standard;
    const shader = {uniforms: UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader};
    material.onBeforeCompile(shader as never, null as never);
    return {key: material.customProgramCacheKey(), fragment: shader.fragmentShader};
}

test("a rock's crack has a bottom and its own stone's light; a dug burrow's tunnel is as it was", () => {
    const rock = compiled(true);
    const ground = compiled(false);
    assert.notEqual(rock.key, ground.key, "two programs");
    assert.ok(ROCK_HOLE_BOTTOM > 0.5 && ROCK_HOLE_BOTTOM < 3, `${ROCK_HOLE_BOTTOM}`);
    assert.ok(ROCK_HOLE_LIGHT >= 1, `${ROCK_HOLE_LIGHT}`);
    assert.match(rock.fragment, new RegExp(`if \\(holeLam \\* holeDown > ${ROCK_HOLE_BOTTOM.toFixed(2)}\\)`));
    assert.match(rock.fragment, /holeFloor > 1\.5 \? vec3\(0\.0, 1\.0, 0\.0\)/);
    assert.match(rock.fragment, new RegExp(`holeSky = ${ROCK_HOLE_LIGHT.toFixed(2)} \\*`));
    assert.doesNotMatch(rock.fragment, /\/ \(1\.0 \+ 1\.5 \* holeDeep \* holeDeep\)/);
    // The ground's burrow: no bottom, its sky into black.
    assert.doesNotMatch(ground.fragment, /holeLam \* holeDown >/);
    assert.match(ground.fragment, /holeSky = holeDark \* \(0\.42 \+ 0\.4 \* clamp\(holeN\.y \* 1\.6 \+ 0\.3, 0\.0, 1\.0\)\) \/ \(1\.0 \+ 1\.5 \* holeDeep \* holeDeep\);/);
});
