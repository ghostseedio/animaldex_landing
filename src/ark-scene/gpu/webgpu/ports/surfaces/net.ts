/**
 * SURFACES → WebGPU (for CALLS, paused; coordinator 70, 12-05): the zoo's mesh, netting and clear panels
 * (`islands/town/render/index.ts` netMaterial, lane GC) in TSL, "surfaces:net", line for line from its
 * `alphatest_fragment` step, by the channel's tag (`aTag`): 0 welded mesh on a 5 cm grid, 1 an aviary's fine netting on
 * 2.5 cm with its support cables, 2 clear glass (a faint tint, brighter at a grazing angle), 3+ galvanised stock mesh
 * sagging with the panel (the tag's fraction its height). Without it the panels drew solid: the penguins' acrylic hid
 * their beach, every fence a sheet.
 * - The GLSL only scales the colour and sets the alpha: three's vertex-colour step after `colorNode` commutes with that,
 *   so the port wraps whatever colour the material has (the town kit's, with its cutaway).
 * - WGSL takes no derivatives in non-uniform flow: every kind's `fwidth` is taken at the top, before the kit's discard,
 *   and the kinds chosen among by `select`.
 */
import {Fn, abs, attribute, cameraPosition, clamp, cross, dot, float, floor, fract, fwidth, length, materialColor, max, min, mix, normalWorld, normalize, positionWorld, select, sin, smoothstep, sqrt, vec2, vec3, vec4} from "three/tsl";
import type {MeshStandardNodeMaterial, Node, ShaderNodeObject} from "three/webgpu";
import {registerGpuPort} from "@/ark-scene/gpu/ports";

type N = ShaderNodeObject<Node> & any;

function portNet(material: object): void {
    const m = material as MeshStandardNodeMaterial & {isNodeMaterial?: boolean};
    if (!m.isNodeMaterial) return;
    const before = m.colorNode;
    m.colorNode = (Fn(() => {
        const kind = attribute("aTag", "float").toVar() as N;
        const world = (positionWorld as N).toVar();
        const n = normalize(normalWorld as N).toVar();
        const up = vec3(0, 1, 0);
        // Stock mesh (3+): the line wires at 7.5 cm + 0.6 cm more each one up, stays every 15 cm, knots, white rust.
        const sT = normalize(cross(up, n).add(vec3(1e-5, 0, 0)));
        const y = kind.sub(3).toVar();
        const k = sqrt(max(y, 0).mul(0.024).add(0.075 * 0.075)).sub(0.075).div(0.012).toVar();
        const dk = abs(k.sub(floor(k.add(0.5)))).mul(k.mul(0.012).add(0.075)).toVar();
        const x = dot(world, sT).toVar();
        const dx = abs(fract(x.div(0.15).add(0.5)).sub(0.5)).mul(0.15).toVar();
        const sw = vec2(fwidth(dk), fwidth(dx)).add(1e-5).toVar();
        // Mesh and netting (0, 1): the grid on the panel's own plane, and the aviary's cables.
        const mT = select(abs(n.y).greaterThan(0.8), vec3(1, 0, 0), normalize(cross(up, n))).toVar();
        const mB = cross(n, mT).toVar();
        const plane = vec2(dot(world, mT), dot(world, mB)).toVar();
        const cells = select(kind.greaterThan(0.5), float(40), float(20));
        const uv = plane.mul(cells).toVar();
        const mw = max(fwidth(uv), vec2(1e-4)).toVar();
        const cuv = plane.div(0.6).toVar();
        const cw = max(fwidth(cuv), vec2(1e-4)).toVar();

        const colour = (before ? vec4(before) : vec4(materialColor as N)).toVar();
        // Stock mesh.
        const half = 0.00125;
        const hw = max(vec2(half), sw.mul(0.6));
        const keep = vec2(half).div(hw);
        const lineW = float(1).sub(smoothstep(hw.x.sub(sw.x.mul(0.5)), hw.x.add(sw.x.mul(0.5)), dk)).mul(keep.x).toVar();
        const stayW = float(1).sub(smoothstep(hw.y.sub(sw.y.mul(0.5)), hw.y.add(sw.y.mul(0.5)), dx)).mul(keep.y).toVar();
        const big = max(sw.x, sw.y);
        const kr = max(0.004, big.mul(0.8));
        const knot = float(1).sub(smoothstep(kr.sub(big.mul(0.5)), kr.add(big.mul(0.5)), length(vec2(dk.mul(1.6), dx)))).mul(min(1, float(0.004).div(kr)));
        const cov = max(max(lineW, stayW), knot);
        const stockFar = smoothstep(4, 9, big.div(0.0025));
        const stockA = mix(min(1, cov.mul(1.15)), 0.1, stockFar);
        const across = select(lineW.greaterThanEqual(stayW), dk.div(hw.x), dx.div(hw.y));
        const roundW = float(1).sub(clamp(across, 0, 1));
        const rustW = smoothstep(0.75, 0.95, fract(sin(dot(floor(vec2(x.mul(7), y.mul(9))), vec2(12.9898, 78.233))).mul(43758.5453)));
        const stockF = mix(1, roundW.mul(0.5).add(0.7).mul(mix(1, 1.25, rustW.mul(0.5))), float(1).sub(stockFar));
        // Clear glass.
        const facing = abs(dot(n, normalize(cameraPosition.sub(world))));
        const glassA = mix(0.42, 0.1, facing);
        // Mesh and netting.
        const thick = select(kind.greaterThan(0.5), float(0.06), float(0.08)).toVar();
        const d = abs(fract(uv).sub(0.5));
        const halfT = vec2(thick.mul(0.5));
        const wire = vec2(1).sub(smoothstep(halfT.sub(mw), halfT.add(mw), vec2(0.5).sub(d)));
        const near = max(wire.x, wire.y);
        const cover = float(1).sub(float(1).sub(thick).mul(float(1).sub(thick)));
        const meshFar = smoothstep(0.25, 0.7, max(mw.x, mw.y));
        const meshA0 = mix(near.mul(0.95), cover.mul(1.6).add(0.04), meshFar);
        const cd = abs(fract(cuv).sub(0.5));
        const cable = vec2(1).sub(smoothstep(vec2(0.025).sub(cw), vec2(0.025).add(cw), vec2(0.5).sub(cd)));
        const cfar = smoothstep(0.3, 0.8, max(cw.x, cw.y));
        const meshA = select(kind.greaterThan(0.5), max(meshA0, mix(max(cable.x, cable.y).mul(0.9), 0.34, cfar)), meshA0);

        const alpha = select(kind.greaterThan(2.5), stockA, select(kind.greaterThan(1.5), glassA, meshA));
        const factor = select(kind.greaterThan(2.5), stockF, float(1));
        return vec4(colour.rgb.mul(factor), alpha);
    }) as unknown as () => N)();
    m.needsUpdate = true;
}

registerGpuPort("surfaces:net", (material) => portNet(material));
