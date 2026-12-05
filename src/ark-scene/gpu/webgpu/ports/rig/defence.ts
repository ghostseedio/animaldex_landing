/**
 * WEBGPU, lane RIG-FIX (A6, A7): the defence moves (`defence-moves.ts` DEFENCE_VERTEX / DEFENCE_FRAGMENT) and the water
 * shake (`water-shake.ts` SHAKE_VERTEX) in TSL, the same arithmetic, on the posed point in the model's space.
 */
import {Fn, If, abs, clamp, cos, distance, exp, float, floor, fract, length, max, min, mix, select, sign, sin, smoothstep, sqrt, step, vec2, vec3, type ShaderNodeObject} from "three/tsl";
import type {Node} from "three/webgpu";
import {FLASH_COLOURS} from "@/ark-scene/defence-moves";

type N = ShaderNodeObject<Node>;

/** `arkDefenceOf`: a defence move (or a shake) packed negative in arkInstance.w: (kind, amount 0-1, aux 0-255). */
export function defenceOf(packed: N): N {
    const p0 = floor(packed.negate().add(0.5));
    const kind = floor(p0.div(65536.0));
    const p1 = p0.sub(kind.mul(65536.0));
    const aux = floor(p1.div(256.0));
    return select(packed.greaterThan(-0.5), vec3(0), vec3(kind, p1.sub(aux.mul(256.0)).div(255.0), aux)) as unknown as N;
}

export type DefenceInput = {
    /** The posed point (a var: written). */
    p: N;
    /** The rest pose's point (`position`). */
    rest: N;
    /** (kind, amount, aux). */
    def: N;
    /** arkDefBox (z from, z to, y from, y to), arkDefSpan. */
    box: N;
    span: N;
    tailBaseX: N;
    tailBaseZ: N;
    tailLength: N;
    tailBaseY: N;
    clock: N;
    phase: N;
    /** vArkDefence's value (a vec2 var: written). */
    out: N;
};

const ease3 = (a: N) => a.mul(a).mul(float(3).sub(a.mul(2)));

/** DEFENCE_VERTEX. */
export function defenceVertex(d: DefenceInput) {
    const {p, rest, def, box, span} = d;
    const defA = def.y;
    const defK = def.x;
    const dz0 = box.x;
    const dz1 = box.y;
    const dy0 = box.z;
    const dy1 = box.w;
    const dLen = max(dz1.sub(dz0), 0.001);
    const dHigh = max(dy1.sub(dy0), 0.001);
    const dMid = dz0.add(dz1).mul(0.5);
    d.out.assign(vec2(0));
    const between = (lo: number, hi: number) => defK.greaterThan(lo).and(defK.lessThan(hi));
    If(between(0.5, 1.5), () => {
        // A ball.
        const ease = ease3(defA);
        const phi = ease.mul(3.0);
        If(phi.greaterThan(0.001), () => {
            const y0 = dy0.add(dHigh.mul(0.34));
            const bendR = dLen.mul(0.5).div(phi);
            const th = p.z.sub(dMid).div(bendR);
            const back = dy1.sub(y0).mul(mix(1.0, 0.5, ease));
            const up = p.y.sub(y0);
            const r = select(
                up.greaterThan(0),
                bendR.add(up.mul(mix(1.0, 0.5, ease))),
                mix(bendR.add(up), bendR.mul(clamp(p.y.sub(dy0).div(y0.sub(dy0)), 0.0, 1.0)), smoothstep(0.45, 1.0, ease))
            ).toVar();
            const under = bendR.mul(float(1).sub(cos(min(phi, 3.14159)))).add(back.mul(0.2).mul(max(cos(phi).negate(), 0.0)));
            const ny = y0.sub(bendR).add(max(r, 0.0).mul(cos(th))).add(max(under.sub(y0.sub(dy0)), 0.0));
            const nz = dMid.add(max(r, 0.0).mul(sin(th)));
            p.y.assign(ny);
            p.z.assign(nz);
            p.x.mulAssign(float(1).add(ease.mul(0.12)));
        });
    })
        .ElseIf(between(1.5, 2.5), () => {
            // A flat coil.
            const ease = ease3(defA);
            const wide = clamp(span.mul(1.6), dLen.mul(0.03), dLen.mul(0.16));
            const b = wide.div(6.28318);
            const s = clamp(dz1.sub(p.z), 0.0, dLen);
            const th0 = 1.6;
            const th = sqrt(float(th0 * th0).add(s.mul(2).div(b)));
            const rho = max(b.mul(th).sub(p.x), 0.0);
            const coil = vec2(rho.mul(cos(th)), dMid.add(rho.mul(sin(th))));
            const xz = mix(vec2(p.x, p.z), coil, ease).toVar();
            p.x.assign(xz.x);
            p.z.assign(xz.y);
        })
        .ElseIf(between(2.5, 3.5), () => {
            // Into its shell.
            const over = select(def.z.lessThan(0.5), float(1), float(0));
            const mid = vec3(0.0, dy0.add(dHigh.mul(mix(0.6, 0.56, over))), dMid.sub(dLen.mul(mix(0.1, 0.02, over)))).toVar();
            const rad = vec3(span.mul(mix(0.72, 0.8, over)), dHigh.mul(mix(0.42, 0.4, over)), dLen.mul(mix(0.33, 0.34, over))).toVar();
            const out1 = length(p.sub(mid).div(rad)).toVar();
            If(out1.greaterThan(1.0), () => {
                p.assign(mix(p, mid.add(p.sub(mid).div(out1)), defA));
            });
            p.y.subAssign(defA.mul(max(mid.y.sub(rad.y).sub(dy0), 0.0)).mul(0.85));
        })
        .ElseIf(between(4.5, 5.5), () => {
            // Swollen.
            const along = p.z.sub(dMid).div(dLen.mul(0.5));
            const water = select(def.z.greaterThan(0.5), float(1), float(0));
            const swell = defA.mul(mix(0.42, 0.95, water)).mul(exp(along.mul(along).negate().mul(mix(1.6, 1.1, water)))).toVar();
            const fromY = mix(dy0, dy0.add(dy1).mul(0.5), water);
            p.x.mulAssign(float(1).add(swell));
            p.y.assign(fromY.add(p.y.sub(fromY).mul(float(1).add(swell.mul(mix(0.7, 1.0, water))))));
            If(water.lessThan(0.5).and(d.tailLength.greaterThan(0)).and(p.z.lessThan(d.tailBaseZ)), () => {
                const into = clamp(d.tailBaseZ.sub(p.z).div(d.tailLength), 0.0, 1.0);
                p.x.addAssign(defA.mul(d.tailLength).mul(0.3).mul(into).mul(into).mul(sin(d.clock.mul(9.0).add(d.phase.mul(40.0)))));
            });
        })
        .ElseIf(between(6.5, 7.5).and(d.tailLength.greaterThan(0)).and(p.z.lessThan(d.tailBaseZ)), () => {
            // The tail shed.
            const into = clamp(d.tailBaseZ.sub(p.z).div(d.tailLength), 0.0, 1.0).toVar();
            If(def.z.greaterThan(0.5), () => {
                const t = def.z.sub(1.0).div(254.0);
                const cut = step(0.12, into).toVar();
                const fade = float(1).sub(smoothstep(0.75, 1.0, t)).toVar();
                const base = vec3(d.tailBaseX, dy0, d.tailBaseZ.sub(d.tailLength.mul(0.12)));
                const shed = base.add(p.sub(base).mul(fade)).toVar();
                shed.z.subAssign(defA.mul(4.0).mul(d.tailLength));
                shed.x.addAssign(d.tailLength.mul(0.16).mul(fade).mul(sin(d.clock.mul(31.0).add(into.mul(7.0)))).mul(into));
                const k = float(1).sub(into.div(0.12));
                const stump = vec3(d.tailBaseX.add(p.x.sub(d.tailBaseX).mul(k)), dy0.add(p.y.sub(dy0).mul(k)), p.z);
                p.assign(mix(stump, shed, cut));
                d.out.y.assign(cut);
            }).Else(() => {
                const gone = defA;
                const keep = float(1).sub(gone.mul(0.88));
                const taper = float(1).sub(gone.mul(smoothstep(0.0, 0.12, into))).toVar();
                const nz = d.tailBaseZ.sub(d.tailLength.mul(into).mul(keep));
                const nx = d.tailBaseX.add(p.x.sub(d.tailBaseX).mul(taper));
                const ny = dy0.add(p.y.sub(dy0).mul(taper));
                p.assign(vec3(nx, ny, nz));
            });
        })
        .ElseIf(between(7.5, 8.5), () => {
            // A flash of hidden colour on the hind wings (by the rest pose).
            const side = abs(rest.x).div(max(span, 0.001));
            const rear = float(1).sub(smoothstep(0.02, 0.12, rest.z.sub(dMid).div(dLen)));
            const onBack = smoothstep(0.45, 0.62, rest.y.sub(dy0).div(dHigh)).mul(float(1).sub(smoothstep(0.7, 0.9, side)));
            const flatBody = float(1).sub(smoothstep(0.45, 0.7, dHigh.div(max(span.mul(2), 0.001))));
            d.out.assign(vec2(defA.mul(rear).mul(mix(onBack, smoothstep(0.16, 0.3, side), flatBody)), def.z));
        })
        .ElseIf(between(19.5, 20.5), () => {
            // Rearing up.
            const ease = ease3(defA);
            const upright = select(def.z.greaterThan(0.5), float(1), float(0));
            const pz = mix(dz0.add(dLen.mul(0.32)), dz0.add(dLen.mul(0.22)), upright);
            const w = smoothstep(pz.sub(dLen.mul(0.05)), pz.add(dLen.mul(0.12)), p.z);
            const legs = float(1).sub(smoothstep(dy0, dy0.add(dHigh.mul(0.45)), p.y)).mul(smoothstep(dMid, dz1, p.z)).mul(float(1).sub(upright)).toVar();
            const ang = ease.mul(mix(0.5, 1.2, upright)).mul(w).mul(float(1).add(legs.mul(0.7)));
            const ry = p.y.sub(dy0);
            const rz = p.z.sub(pz);
            const rc = cos(ang);
            const rs = sin(ang);
            const ny = dy0.add(ry.mul(rc)).add(rz.mul(rs));
            const nz = pz.sub(ry.mul(rs)).add(rz.mul(rc));
            p.assign(vec3(p.x.mul(float(1).add(ease.mul(0.3).mul(legs))), ny, nz));
        })
        .ElseIf(between(20.5, 21.5), () => {
            // Shaken to a blur.
            const bt = d.clock.mul(6.2831853 * 7.0).add(d.phase.mul(40.0));
            const br = defA.mul(dLen).mul(0.16);
            If(def.z.lessThan(0.5), () => {
                p.x.addAssign(br.mul(cos(bt)));
                p.z.addAssign(br.mul(sin(bt)));
            }).Else(() => {
                p.y.addAssign(br.mul(1.3).mul(sin(bt)));
            });
        })
        .ElseIf(between(21.5, 22.5), () => {
            // A thump or a stamp.
            const tf = fract(d.clock.mul(2.2).add(d.phase.mul(7.0)));
            const lift = smoothstep(0.0, 0.55, tf).mul(float(1).sub(smoothstep(0.62, 0.7, tf)));
            const fore = select(def.z.greaterThan(0.5), float(1), float(0));
            const alongF = mix(float(1).sub(smoothstep(dz0.add(dLen.mul(0.22)), dz0.add(dLen.mul(0.45)), p.z)), smoothstep(dz1.sub(dLen.mul(0.45)), dz1.sub(dLen.mul(0.3)), p.z), fore);
            const low = float(1).sub(smoothstep(dy0.add(dHigh.mul(0.1)), dy0.add(dHigh.mul(0.4)), p.y));
            const sideF = mix(float(1), smoothstep(-0.05, 0.25, p.x.div(max(span, 0.001))), fore);
            p.y.addAssign(
                defA
                    .mul(lift)
                    .mul(alongF)
                    .mul(sideF)
                    .mul(low.mul(dHigh).mul(mix(0.16, 0.24, fore)).add(float(1).sub(fore).mul(float(1).sub(low)).mul(dHigh).mul(0.06)))
            );
        })
        .ElseIf(between(22.5, 23.5), () => {
            // The tail flagged.
            d.out.assign(vec2(0.0, def.z));
            If(d.tailLength.greaterThan(0), () => {
                const tailMid = vec3(d.tailBaseX, d.tailBaseY, d.tailBaseZ.sub(d.tailLength.mul(0.5)));
                const fm = float(1).sub(smoothstep(d.tailLength.mul(0.55), d.tailLength.mul(1.0), distance(p, tailMid))).toVar();
                p.y.addAssign(defA.mul(fm).mul(d.tailLength).mul(0.9));
                p.z.subAssign(defA.mul(fm).mul(d.tailLength).mul(0.25));
                d.out.x.assign(defA.mul(fm));
            });
        })
        .ElseIf(between(23.5, 24.5), () => {
            // Contracted flat.
            const ease = ease3(defA);
            p.assign(vec3(p.x.mul(float(1).add(ease.mul(0.32))), dy0.add(p.y.sub(dy0).mul(float(1).sub(ease.mul(0.45)))), dMid.add(p.z.sub(dMid).mul(float(1).sub(ease.mul(0.38))))));
        })
        .ElseIf(between(24.5, 25.5), () => {
            // Legs pulled in.
            const ease = ease3(defA);
            const cx = span.mul(0.28);
            const ax = abs(p.x).toVar();
            const legness = smoothstep(cx, cx.mul(2.2), ax).toVar();
            If(ax.greaterThan(cx), () => {
                p.x.assign(sign(p.x).mul(cx.add(ax.sub(cx).mul(float(1).sub(ease.mul(0.72))))));
            });
            p.z.assign(mix(p.z, dMid.add(p.z.sub(dMid).mul(0.55)), ease.mul(legness)));
            const low = float(1).sub(smoothstep(dy0, dy0.add(dHigh.mul(0.45)), p.y));
            p.y.addAssign(ease.mul(low).mul(legness).mul(dHigh).mul(0.2));
        })
        .ElseIf(between(25.5, 26.5), () => {
            // The beard puffed out.
            const along = smoothstep(dz1.sub(dLen.mul(0.19)), dz1.sub(dLen.mul(0.13)), p.z).mul(float(1).sub(smoothstep(dz1.sub(dLen.mul(0.05)), dz1.sub(dLen.mul(0.01)), p.z))).toVar();
            const under = float(1).sub(smoothstep(dy0.add(dHigh.mul(0.35)), dy0.add(dHigh.mul(0.65)), p.y)).toVar();
            const narrow = float(1).sub(smoothstep(span.mul(0.3), span.mul(0.5), abs(p.x))).toVar();
            const bm = along.mul(under).mul(narrow);
            p.y.subAssign(defA.mul(bm).mul(dHigh).mul(0.2));
            p.x.mulAssign(float(1).add(defA.mul(bm).mul(0.5)));
            d.out.assign(vec2(min(defA.mul(along).mul(narrow).mul(under.add(0.25)).mul(1.3), 1.0), def.z));
        })
        .ElseIf(between(26.5, 27.5), () => {
            // Fin spines locked out.
            const sideS = smoothstep(0.4, 0.8, abs(p.x).div(max(span, 0.001)));
            const frontS = smoothstep(dz1.sub(dLen.mul(0.6)), dz1.sub(dLen.mul(0.45)), p.z).mul(float(1).sub(smoothstep(dz1.sub(dLen.mul(0.25)), dz1.sub(dLen.mul(0.12)), p.z)));
            const lowS = float(1).sub(smoothstep(dy0.add(dHigh.mul(0.3)), dy0.add(dHigh.mul(0.6)), p.y));
            p.x.mulAssign(float(1).add(defA.mul(sideS).mul(frontS).mul(lowS).mul(0.7)));
            If(def.z.lessThan(0.5), () => {
                const topS = smoothstep(dy0.add(dHigh.mul(0.7)), dy1, p.y)
                    .mul(smoothstep(dz0.add(dLen.mul(0.2)), dz0.add(dLen.mul(0.35)), p.z))
                    .mul(float(1).sub(smoothstep(dz1.sub(dLen.mul(0.3)), dz1.sub(dLen.mul(0.15)), p.z)));
                p.y.addAssign(defA.mul(topS).mul(dHigh).mul(0.22));
            });
        });
}

/** SHAKE_VERTEX: after the defence moves. */
export function shakeVertex(d: Omit<DefenceInput, "out" | "tailBaseX" | "tailBaseZ" | "tailLength" | "tailBaseY" | "clock" | "phase">) {
    const {p, rest, def: sk, box, span} = d;
    If(sk.x.greaterThan(9.5).and(sk.x.lessThan(11.5)), () => {
        const sz0 = box.x;
        const sz1 = box.y;
        const sy0 = box.z;
        const sLen = max(sz1.sub(sz0), 0.001);
        const sHigh = max(box.w.sub(sy0), 0.001);
        const sAmt = sk.y;
        const sPh = sk.z.div(256.0).mul(6.28318);
        const sAlong = clamp(sz1.sub(rest.z).div(sLen), 0.0, 1.0).toVar();
        const sUp = clamp(rest.y.sub(sy0).div(sHigh), 0.0, 1.0).toVar();
        If(sk.x.lessThan(10.5), () => {
            const body = smoothstep(0.18, 0.5, sUp);
            const ang = sAmt.mul(0.5).mul(body).mul(mix(1.2, 0.75, sAlong)).mul(sin(sPh.sub(sAlong.mul(2.6))));
            const cy = sy0.add(sHigh.mul(0.55));
            const dy = p.y.sub(cy);
            const c = cos(ang);
            const s = sin(ang);
            const x0 = p.x;
            p.assign(vec3(x0.mul(c).sub(dy.mul(s)), cy.add(x0.mul(s)).add(dy.mul(c)), p.z));
        }).Else(() => {
            const side = abs(rest.x).div(max(span, 0.001));
            const wing = smoothstep(0.3, 0.75, side).mul(smoothstep(0.3, 0.55, sUp)).mul(smoothstep(0.08, 0.28, sAlong)).mul(float(1).sub(smoothstep(0.75, 0.95, sAlong)));
            const lift = sAmt.mul(wing).mul(sin(sPh).mul(0.35).add(0.45));
            const hx = sign(p.x).mul(span).mul(0.25);
            const hy = sy0.add(sHigh.mul(0.72));
            const dx = p.x.sub(hx);
            const dy = p.y.sub(hy);
            const a = lift.mul(sign(p.x));
            const c = cos(a);
            const s = sin(a);
            p.assign(vec3(hx.add(dx.mul(c)).sub(dy.mul(s)), hy.add(dx.mul(s)).add(dy.mul(c)), p.z));
            const head = smoothstep(0.3, 0.1, sAlong).mul(smoothstep(0.25, 0.5, sUp));
            const pz = sz1.sub(sLen.mul(0.3));
            const py = sy0.add(sHigh.mul(0.6));
            const hz = p.z.sub(pz);
            const hh = p.y.sub(py);
            const up = head.mul(sAmt).mul(-0.22);
            const hc = cos(up);
            const hs = sin(up);
            p.assign(vec3(p.x, py.sub(hz.mul(hs)).add(hh.mul(hc)), pz.add(hz.mul(hc)).add(hh.mul(hs))));
        });
    });
}

/** The flash colours (sRGB to linear, as `hexVec`: 4 decimals). */
const FLASH_LINEAR = FLASH_COLOURS.map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    const lin = (v: number) => Number(Math.pow(v / 255, 2.2).toFixed(4));
    return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)] as const;
});

/**
 * DEFENCE_FRAGMENT on the colour (after the map): the flash, and the shed tail's seam discarded. `defence` is
 * vArkDefence. Returns the colour; the discard is the caller's (`discardSeam`).
 */
export const defenceColour = Fn(([colour, defence]: [N, N]) => {
    const out = vec3(colour).toVar();
    If(defence.x.greaterThan(0.003), () => {
        const hid = vec3(0.6, 0.05, 0.05).toVar();
        FLASH_LINEAR.forEach((c, i) => {
            If(abs(defence.y.sub(i + 1)).lessThan(0.5), () => {
                hid.assign(vec3(c[0], c[1], c[2]));
            });
        });
        out.assign(mix(out, hid, min(defence.x, 1.0).mul(0.92)));
    });
    return out;
});

/** Whether this fragment is the shed tail's seam (not drawn). */
export function seamOf(defence: N): N {
    return defence.x.lessThanEqual(0.003).and(defence.y.greaterThan(0.02)).and(defence.y.lessThan(0.98)) as unknown as N;
}
