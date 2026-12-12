/**
 * WEBGPU, lane RIG-FIX (A1): the jaw's chew, a gastropod's rasp and an elephant's trunk curl (`animal-material.ts`
 * JAW_VERTEX, EATING gaps C and H) in TSL, on the model's rest pose before the skin. The same arithmetic.
 */
import {If, abs, clamp, cos, distance, float, floor, fract, max, mix, select, sin, smoothstep, vec3, type ShaderNodeObject} from "three/tsl";
import type {Node} from "three/webgpu";

type N = ShaderNodeObject<Node>;

export type JawInput = {
    /** The point (a var: written). */
    p: N;
    /** arkLook (w: the chew packed negative). */
    look: N;
    jaw: N;
    jawX: N;
    trunk: N;
    trunkX: N;
    clock: N;
    phase: N;
};

/** A value by the chew's style (0 grind, 1 ellipse, 2 gnaw, 3 shear, 4 cud, 5 rasp; the last for 5 and up). */
function byStyle(style: N, values: number[]): N {
    let out: N = float(values[values.length - 1]) as unknown as N;
    for (let i = values.length - 2; i >= 0; i--) out = select(style.lessThan(i + 0.5), float(values[i]), out) as unknown as N;
    return out;
}

export function jawVertex(j: JawInput) {
    const {p, look, jaw, jawX, trunk, trunkX} = j;
    If(look.w.lessThanEqual(-1.0).and(jawX.w.greaterThan(0.5)), () => {
        const chewK = look.w.negate().sub(1.0).toVar();
        const chewStyle = floor(chewK).toVar();
        const chewGain = clamp(chewK.sub(chewStyle).div(0.99), 0.0, 1.0).toVar();
        const chewHz = byStyle(chewStyle, [1.3, 1.15, 2.6, 2.0, 1.0, 0.33]);
        const chewOpen = byStyle(chewStyle, [0.065, 0.08, 0.09, 0.13, 0.065]);
        const chewAcross = byStyle(chewStyle, [0.28, 0.2, 0.05, 0.0, 0.28]);
        const chewPhase = j.clock.mul(6.28318).mul(chewHz).add(j.phase.mul(53.0)).toVar();
        const jawLen = max(jaw.w.sub(jaw.y), 0.02);
        const jawAlong = p.z.sub(jaw.y).div(jawLen).toVar();
        const jawTop = mix(jaw.x, jaw.z, clamp(jawAlong, 0.0, 1.0));
        const jawBand = jawX.z;
        const jawIn = smoothstep(jawBand.negate(), jawBand, p.z.sub(jaw.y))
            .mul(float(1).sub(smoothstep(jaw.w, jaw.w.add(jawBand), p.z)))
            .mul(float(1).sub(smoothstep(jawTop.sub(jawBand.mul(0.5)), jawTop.add(jawBand.mul(0.5)), p.y)))
            .mul(
                smoothstep(
                    jaw.z.sub(max(jaw.x.sub(jaw.z), jawBand).mul(3.0)).sub(jawBand),
                    jaw.z.sub(max(jaw.x.sub(jaw.z), jawBand).mul(3.0)),
                    p.y
                )
            )
            .mul(float(1).sub(smoothstep(jawX.y, jawX.y.mul(1.4), abs(p.x.sub(jawX.x)))))
            .toVar();
        If(chewStyle.greaterThan(6.5), () => {
            // Talking (lane C34-TALES, `talk-face.ts`): the jaw held open by the gain, no rhythm, no swing across.
            If(jawIn.greaterThan(0.001), () => {
                const drop = chewGain.mul(jawIn).mul(0.26).toVar();
                const dy = p.y.sub(jaw.x).toVar();
                const dz = p.z.sub(jaw.y).toVar();
                const cd = cos(drop);
                const sd = sin(drop);
                p.y.assign(jaw.x.add(dy.mul(cd)).sub(dz.mul(sd)));
                p.z.assign(jaw.y.add(dy.mul(sd)).add(dz.mul(cd)));
            });
        }).ElseIf(chewStyle.greaterThan(5.5), () => {
            // An elephant's trunk.
            If(trunkX.z.greaterThan(0.5).and(p.y.lessThan(trunk.x)).and(p.z.greaterThan(trunkX.x)).and(trunk.x.sub(p.y).greaterThan(trunk.z)), () => {
                const trTh = chewGain.mul(3.14159265);
                const trR = max(trunk.w, 1e-4);
                const trDz = p.z.sub(trunk.y).toVar();
                const trArc = trR.mul(trTh);
                const trSb = trunk.x.sub(p.y).sub(trunk.z).toVar();
                const trPh = select(trSb.lessThanEqual(trArc), trSb.div(trR), trTh).toVar();
                const trCy = trunk.x.sub(trunk.z).sub(trR.mul(sin(trPh))).toVar();
                const trCz = trunk.y.sub(trR.mul(float(1).sub(cos(trPh)))).toVar();
                If(trSb.greaterThan(trArc), () => {
                    trCy.subAssign(trSb.sub(trArc).mul(cos(trTh)));
                    trCz.subAssign(trSb.sub(trArc).mul(sin(trTh)));
                });
                p.y.assign(trCy.sub(trDz.mul(sin(trPh))));
                p.z.assign(trCz.add(trDz.mul(cos(trPh))));
            });
        })
            .ElseIf(chewStyle.greaterThan(4.5), () => {
                // A gastropod's rasp.
                const raspIn = float(1).sub(smoothstep(jawX.y.mul(0.4), jawX.y, distance(p, vec3(jawX.x, jaw.z, jaw.y))));
                const raspU = fract(chewPhase.div(6.28318));
                const rasp = chewGain
                    .mul(raspIn)
                    .mul(jawX.y)
                    .mul(0.2)
                    .mul(select(raspU.lessThan(0.3), smoothstep(0.0, 0.3, raspU), float(1).sub(smoothstep(0.3, 1.0, raspU))))
                    .toVar();
                p.z.addAssign(rasp);
                p.y.subAssign(rasp.mul(0.5));
            })
            .ElseIf(jawIn.greaterThan(0.001), () => {
                const drop = chewGain.mul(jawIn).mul(chewOpen).mul(float(0.5).sub(cos(chewPhase).mul(0.5))).toVar();
                const dy = p.y.sub(jaw.x).toVar();
                const dz = p.z.sub(jaw.y).toVar();
                const cd = cos(drop);
                const sd = sin(drop);
                p.y.assign(jaw.x.add(dy.mul(cd)).sub(dz.mul(sd)));
                p.z.assign(jaw.y.add(dy.mul(sd)).add(dz.mul(cd)));
                p.x.addAssign(chewGain.mul(jawIn).mul(chewAcross).mul(jawX.y).mul(sin(chewPhase)).mul(clamp(jawAlong, 0.0, 1.0)));
            });
    });
}
