/**
 * WEBGPU, lane RIG-FIX (A1): the near level's own motion (`animal-material.ts` IDLE and MOTION_BODY, ARK_MOTION) in TSL,
 * the same arithmetic: the procedural idle (breath, sway, look round, the tail's wag) and lane L2's body waves (swimmers,
 * the legless, soft bodies), the sleep droop, the look turn on a model with no rig chain, the bird's tail habit, the
 * sleep's breath and curl. All fade out between 18 and 25 m from the eye; a rig's own clip takes over as it fades in.
 */
import {If, abs, atan2, clamp, cos, distance, exp, float, floor, fract, length, max, min, mix, pow, select, sin, smoothstep, vec2, vec3, vec4, type ShaderNodeObject} from "three/tsl";
import type {Node} from "three/webgpu";

type N = ShaderNodeObject<Node>;

/** `arkSleepOf`: the sleep packed in arkInstance.w (four 6-bit fields): (eyes, curl, flick, breaths a second). */
export function sleepOf(packed: N): N {
    const p0 = floor(packed.add(0.5));
    const eyes = floor(p0.div(262144.0));
    const p1 = p0.sub(eyes.mul(262144.0));
    const curl = floor(p1.div(4096.0));
    const p2 = p1.sub(curl.mul(4096.0));
    const flick = floor(p2.div(64.0));
    const breath = p2.sub(flick.mul(64.0));
    return select(packed.lessThan(0.5), vec4(0), vec4(eyes.div(63.0), curl.sub(31.0).div(25.0), flick.div(63.0), breath.div(50.0))) as unknown as N;
}

/** The model's motion uniforms (`motionUniforms`, L2's body, the look's head floor, the tail habit). */
export type IdleUniforms = Record<
    | "motionKind" | "motionAxis" | "motionAmp" | "motionOmega" | "motionWaves" | "motionStill" | "motionRear" | "motionSpan" | "motionBottom" | "motionTop" | "motionMidZ"
    | "tailBaseX" | "tailBaseZ" | "tailLength"
    | "motionHead" | "motionPower" | "motionTip" | "motionLift" | "motionStretch" | "motionFin" | "motionWavesL2" | "motionAxisL2"
    | "arkDroop" | "arkHeadFloor" | "arkTailHabit" | "arkTailBaseY" | "arkTailWag" | "arkClock",
    N
>;

export type IdleInput = {
    p: N;
    u: IdleUniforms;
    instance: N;
    look: N;
    sleep: N;
    /** The instance's origin in the world, and the eye. */
    origin: N;
    eye: N;
    /** A rig's weight (arkRigA.w) and its chain's head bone (arkLookBones.y); null without a rig. */
    rigWeight: N | null;
    lookHeadBone: N | null;
};

/** MOTION_BODY: the body's own motion (`talking-model-renderer.ts` motionBody, lane L2's waves) and the tail's wag. */
function motionBody(p: N, u: IdleUniforms, look: N, motionClock: N, motionGain: N, tailAngle: N) {
    const mp = vec3(p).toVar();
    const bodyRun = max(u.motionStill.sub(u.motionRear), 0.001);
    const along = clamp(u.motionStill.sub(mp.z).div(bodyRun), 0.0, 1.0).toVar();
    const beat = motionClock.mul(u.motionOmega).toVar();
    const bodyGain = float(1).toVar();
    If(look.w.greaterThanEqual(1.0), () => {
        const whole = floor(look.w);
        beat.assign(look.w.sub(whole).mul(6.28318));
        bodyGain.assign(whole.sub(1.0).div(254.0));
    });
    const height = clamp(mp.y.sub(u.motionBottom).div(max(u.motionTop.sub(u.motionBottom), 0.001)), 0.0, 1.0).toVar();
    If(u.motionPower.greaterThan(0).and(u.motionFin.greaterThan(2.5)), () => {
        // Soft bodies: 3 a jelly's bell, 4 an octopus's arms, 5 a squid's fins and jet, 6 a seahorse's dorsal fin.
        const amp = u.motionTip.mul(motionGain).mul(bodyGain).toVar();
        const j = u.motionHead;
        const H = max(u.motionTop.sub(u.motionBottom), 0.001).toVar();
        const Lz = max(u.motionMidZ.sub(u.motionRear).mul(2.0), 0.001).toVar();
        const ym = u.motionTop.add(u.motionBottom).mul(0.5).toVar();
        If(u.motionFin.greaterThan(5.5), () => {
            const zf = mp.z.sub(u.motionRear).div(Lz);
            const spanD = max(u.motionSpan, 0.001);
            const band = smoothstep(0.3, 0.36, height).mul(float(1).sub(smoothstep(0.63, 0.69, height)));
            const fin = band.mul(smoothstep(0.0, 0.03, j.sub(zf))).mul(float(1).sub(smoothstep(0.04, 0.1, abs(mp.x).div(spanD))));
            mp.x.addAssign(amp.mul(max(j.sub(zf), 0.0)).mul(Lz).mul(fin).mul(sin(beat.mul(2.0).sub(height.mul(u.motionWavesL2).mul(6.28318)))));
            const held = float(1).sub(clamp(bodyGain.div(0.15), 0.0, 1.0)).toVar();
            If(held.greaterThan(0).and(height.lessThan(0.3)), () => {
                const pivotY = u.motionBottom.add(H.mul(0.3));
                const pivotZ = u.motionRear.add(j.mul(Lz));
                const th = held.mul(0.45).mul(float(0.3).sub(height).div(0.3)).toVar();
                const dy = mp.y.sub(pivotY).toVar();
                const dz = mp.z.sub(pivotZ).toVar();
                mp.y.assign(pivotY.add(dy.mul(cos(th))).sub(dz.mul(sin(th))));
                mp.z.assign(pivotZ.add(dy.mul(sin(th))).add(dz.mul(cos(th))));
            });
        })
            .ElseIf(u.motionFin.lessThan(3.5), () => {
                const hb = float(1).sub(j).toVar();
                const uu = beat.div(6.28318);
                const fu = fract(uu).toVar();
                const c = select(fu.lessThan(0.3), smoothstep(0.0, 0.3, fu), float(1).sub(smoothstep(0.3, 1.0, fu))).toVar();
                const bell = smoothstep(hb.sub(0.04), hb.add(0.04), height).toVar();
                const rim = float(1).sub(clamp(height.sub(hb).div(max(j, 0.01)), 0.0, 1.0));
                const rz = mp.z.sub(u.motionMidZ).toVar();
                const k = amp.mul(c).mul(bell).mul(rim.mul(0.65).add(0.35)).toVar();
                const dist = clamp(hb.sub(height).div(max(hb, 0.01)), 0.0, 1.0).toVar();
                const fl = fract(uu.sub(dist.mul(u.motionWavesL2).mul(0.5))).toVar();
                const cl = select(fl.lessThan(0.3), smoothstep(0.0, 0.3, fl), float(1).sub(smoothstep(0.3, 1.0, fl))).toVar();
                const k2 = amp.mul(cl).mul(float(1).sub(bell)).mul(float(1).sub(dist)).mul(0.8).toVar();
                const ang = atan2(rz, mp.x).toVar();
                const sway = amp.mul(0.12).mul(H).mul(pow(dist, 1.5)).toVar();
                const run = dist.mul(u.motionWavesL2).mul(6.28318).toVar();
                mp.x.assign(mp.x.mul(float(1).sub(k).sub(k2)).add(sway.mul(sin(beat.sub(run).add(ang.mul(2.0))))));
                rz.assign(rz.mul(float(1).sub(k).sub(k2)).add(sway.mul(0.7).mul(cos(beat.add(1.1).sub(run).add(ang.mul(2.0))))));
                mp.y.assign(
                    u.motionTop
                        .sub(u.motionTop.sub(mp.y).mul(float(1).add(amp.mul(0.5).mul(c).mul(bell))))
                        .sub(j.mul(H).mul(0.5).mul(amp).mul(cl).mul(float(1).sub(bell)).mul(float(1).sub(dist.mul(0.5))))
                );
                mp.z.assign(u.motionMidZ.add(rz));
            })
            .Else(() => {
                const zj = u.motionRear.add(j.mul(Lz)).toVar();
                If(u.motionFin.lessThan(4.5), () => {
                    const fw = max(mp.z.sub(zj), 0.0).toVar();
                    const d = length(vec2(mp.x, fw)).div(Lz).toVar();
                    const w = smoothstep(0.08, 0.45, d).mul(smoothstep(zj.sub(Lz.mul(0.06)), zj.add(Lz.mul(0.02)), mp.z)).toVar();
                    const ph = beat.sub(d.mul(u.motionWavesL2).mul(6.28318)).add(atan2(mp.x, fw.add(0.001)).mul(2.0)).toVar();
                    mp.y.addAssign(amp.mul(Lz).mul(pow(w, 1.5)).mul(sin(ph)));
                    const th = amp.mul(1.5).mul(w).mul(sin(ph.add(1.3))).toVar();
                    const dx = mp.x.toVar();
                    const dz = mp.z.sub(zj).toVar();
                    mp.x.assign(dx.mul(cos(th)).sub(dz.mul(sin(th))));
                    mp.z.assign(zj.add(dx.mul(sin(th))).add(dz.mul(cos(th))));
                    const q = clamp(zj.sub(mp.z).div(max(zj.sub(u.motionRear), 0.001)), 0.0, 1.0);
                    const breath = float(1).add(amp.mul(0.25).mul(q).mul(sin(beat))).toVar();
                    mp.x.mulAssign(breath);
                    mp.y.assign(ym.add(mp.y.sub(ym).mul(breath)));
                }).Else(() => {
                    const span = max(u.motionSpan, 0.001);
                    const fin = smoothstep(0.35, 0.9, abs(mp.x).div(span)).mul(float(1).sub(smoothstep(zj.sub(Lz.mul(0.05)), zj, mp.z))).toVar();
                    mp.y.addAssign(amp.mul(span).mul(1.2).mul(pow(fin, 1.5)).mul(sin(beat.mul(2.0).sub(zj.sub(mp.z).div(Lz).mul(u.motionWavesL2).mul(6.28318)))));
                    const fj = fract(beat.div(6.28318)).toVar();
                    const cj = select(fj.lessThan(0.3), smoothstep(0.0, 0.3, fj), float(1).sub(smoothstep(0.3, 1.0, fj))).toVar();
                    const mantle = float(1).sub(smoothstep(zj.sub(Lz.mul(0.15)), zj, mp.z)).mul(float(1).sub(fin)).toVar();
                    const jet = amp.mul(0.8).mul(cj).mul(mantle).toVar();
                    const arms = smoothstep(zj, zj.add(Lz.mul(0.25)), mp.z).toVar();
                    mp.x.mulAssign(float(1).sub(jet).sub(amp.mul(0.3).mul(cj).mul(arms)));
                    mp.y.assign(ym.add(mp.y.sub(ym).mul(float(1).sub(jet))));
                    mp.y.addAssign(amp.mul(0.3).mul(Lz).mul(arms).mul(arms).mul(sin(beat.sub(mp.z.sub(zj).div(Lz).mul(4.0)))));
                    mp.x.addAssign(amp.mul(0.2).mul(Lz).mul(arms).mul(arms).mul(sin(beat.add(1.0).sub(mp.z.sub(zj).div(Lz).mul(3.0)))));
                });
            });
    })
        .ElseIf(u.motionPower.greaterThan(0).and(u.motionKind.greaterThan(0.5)).and(u.motionKind.lessThan(1.5)), () => {
            const env = u.motionHead.add(float(1).sub(u.motionHead).mul(pow(along, u.motionPower)));
            const wave = beat.sub(along.mul(u.motionWavesL2).mul(6.28318)).toVar();
            const size = motionGain.mul(bodyGain).toVar();
            const bend = u.motionTip.mul(size).mul(env).mul(sin(wave)).toVar();
            If(u.motionAxisL2.lessThan(0.5), () => {
                mp.x.addAssign(bend);
            }).Else(() => {
                mp.y.addAssign(bend);
            });
            If(u.motionLift.greaterThan(0), () => {
                mp.y.addAssign(u.motionLift.mul(size).mul(max(sin(wave.add(1.5708)), 0.0)));
            });
            If(u.motionStretch.greaterThan(0), () => {
                const strain = u.motionStretch.mul(size).mul(sin(wave)).toVar();
                mp.z.subAssign(u.motionStretch.mul(size).mul(cos(wave)).mul(bodyRun).div(max(u.motionWavesL2, 0.1).mul(6.28318)));
                mp.x.mulAssign(float(1).sub(strain.mul(0.5)));
                mp.y.mulAssign(float(1).sub(strain.mul(0.5)));
            });
        })
        .ElseIf(u.motionPower.greaterThan(0).and(u.motionKind.greaterThan(1.5)).and(u.motionKind.lessThan(2.5)), () => {
            const reach = clamp(abs(mp.x).sub(u.motionSpan.mul(0.2)).div(max(u.motionSpan.mul(0.8), 0.001)), 0.0, 1.0).toVar();
            const flaps = select(u.motionFin.greaterThan(1.5), float(1), float(0));
            const lag = flaps.mul(reach).mul(0.6);
            mp.y.addAssign(u.motionTip.mul(motionGain).mul(bodyGain).mul(u.motionSpan).mul(pow(reach, mix(2.0, 1.5, flaps))).mul(sin(beat.sub(along.mul(u.motionWavesL2).mul(6.28318)).sub(lag))));
        })
        .ElseIf(u.motionKind.greaterThan(0.5).and(u.motionKind.lessThan(1.5)), () => {
            const bend = u.motionAmp.mul(motionGain).mul(along).mul(along).mul(sin(beat.sub(along.mul(u.motionWaves).mul(6.28318)))).toVar();
            If(u.motionAxis.lessThan(0.5), () => {
                mp.x.addAssign(bend);
            }).Else(() => {
                mp.y.addAssign(bend);
            });
        })
        .ElseIf(u.motionKind.greaterThan(1.5).and(u.motionKind.lessThan(2.5)), () => {
            const reach = clamp(abs(mp.x).sub(u.motionSpan.mul(0.2)).div(max(u.motionSpan.mul(0.8), 0.001)), 0.0, 1.0).toVar();
            mp.y.addAssign(u.motionAmp.mul(motionGain).mul(u.motionSpan).mul(reach).mul(reach).mul(sin(beat.sub(reach.mul(u.motionWaves).mul(6.28318)))));
        })
        .ElseIf(u.motionKind.greaterThan(2.5).and(u.motionKind.lessThan(3.5)), () => {
            const squeeze = float(1).add(u.motionAmp.mul(motionGain).mul(sin(beat)).mul(height.mul(0.7).add(0.3))).toVar();
            mp.x.mulAssign(squeeze);
            mp.z.assign(u.motionMidZ.add(mp.z.sub(u.motionMidZ).mul(squeeze)));
            mp.y.addAssign(u.motionAmp.mul(motionGain).mul(0.25).mul(float(1).sub(height)).mul(sin(beat.sub(1.2))).mul(u.motionTop.sub(u.motionBottom)));
        })
        .ElseIf(u.motionKind.greaterThan(3.5), () => {
            const z0 = mp.z.toVar();
            mp.x.addAssign(u.motionAmp.mul(motionGain).mul(height).mul(height).mul(sin(beat.add(z0.mul(4.0)))));
            mp.z.addAssign(u.motionAmp.mul(motionGain).mul(0.5).mul(height).mul(height).mul(cos(beat.mul(0.7).add(mp.x.mul(3.0)))));
        });
    If(u.tailLength.greaterThan(0).and(mp.z.lessThan(u.tailBaseZ)), () => {
        const into = clamp(u.tailBaseZ.sub(mp.z).div(u.tailLength), 0.0, 1.0);
        const swing = tailAngle.mul(into).toVar();
        const dx = mp.x.sub(u.tailBaseX).toVar();
        const dz = mp.z.sub(u.tailBaseZ).toVar();
        mp.x.assign(u.tailBaseX.add(dx.mul(cos(swing))).sub(dz.mul(sin(swing))));
        mp.z.assign(u.tailBaseZ.add(dx.mul(sin(swing))).add(dz.mul(cos(swing))));
    });
    p.assign(mp);
}

/** IDLE (after the skin, `ARK_MOTION`): on the posed point `p` (a var: written). */
export function idleVertex(d: IdleInput) {
    const {p, u, instance, look, sleep} = d;
    const near = float(1).sub(smoothstep(18.0, 25.0, distance(d.origin, d.eye))).toVar();
    const motionGain = near.toVar();
    if (d.rigWeight) motionGain.mulAssign(float(1).sub(d.rigWeight));
    // Asleep: still, the head down, breathing slow (a rest of 2: a dead body).
    const dead = select(instance.z.greaterThanEqual(1.5), float(1), float(0)).toVar();
    motionGain.mulAssign(float(1).sub(dead));
    const rest = min(instance.z, 1.0).toVar();
    const droopRest = rest.mul(float(1).sub(dead)).toVar();
    if (d.rigWeight) droopRest.mulAssign(float(1).sub(d.rigWeight));
    If(droopRest.greaterThan(0.001).and(u.arkDroop.greaterThan(0)), () => {
        const headFrom = u.motionStill.sub(u.motionStill.sub(u.motionRear).mul(0.14)).toVar();
        const into = smoothstep(headFrom, u.motionStill.add(0.04), p.z).mul(smoothstep(u.arkHeadFloor.x, u.arkHeadFloor.y, p.y));
        const droop = u.arkDroop.mul(droopRest).mul(into).toVar();
        const py = mix(u.motionBottom, u.motionTop, 0.7).toVar();
        const dy = p.y.sub(py).toVar();
        const dz = p.z.sub(headFrom).toVar();
        const cd = cos(droop);
        const sd = sin(droop);
        p.y.assign(py.add(dy.mul(cd)).sub(dz.mul(sd)));
        p.z.assign(headFrom.add(dy.mul(sd)).add(dz.mul(cd)));
    });
    // Looking, on a model whose rig has no chain (or no rig): the head and neck about the neck.
    If(look.z.greaterThan(0.001), () => {
        const run = max(u.motionStill.sub(u.motionRear), 0.001).toVar();
        const neckFrom = u.motionStill.sub(run.mul(0.3)).toVar();
        const mask = smoothstep(neckFrom, u.motionStill.sub(run.mul(0.12)), p.z).mul(smoothstep(u.arkHeadFloor.x, u.arkHeadFloor.y, p.y)).toVar();
        const pivot = vec3(0.0, mix(u.motionBottom, u.motionTop, 0.62), select(u.arkHeadFloor.x.greaterThan(-1000.0), u.arkHeadFloor.z, neckFrom)).toVar();
        if (d.rigWeight && d.lookHeadBone) {
            const rigWeight = d.rigWeight;
            const head = d.lookHeadBone;
            If(head.greaterThanEqual(0.0).or(head.lessThan(-1.5)), () => {
                mask.mulAssign(float(1).sub(rigWeight));
            });
        }
        const lookYaw = look.x.mul(look.z).mul(mask).toVar();
        const lookPitch = look.y.mul(look.z).mul(mask).toVar();
        const q = p.sub(pivot).toVar();
        const cp = cos(lookPitch);
        const sp = sin(lookPitch);
        q.assign(vec3(q.x, q.y.mul(cp).add(q.z.mul(sp)), q.y.negate().mul(sp).add(q.z.mul(cp))));
        const cy = cos(lookYaw);
        const sy = sin(lookYaw);
        q.assign(vec3(q.x.mul(cy).add(q.z.mul(sy)), q.y, q.x.negate().mul(sy).add(q.z.mul(cy))));
        p.assign(pivot.add(q));
    });
    // A bird's tail habit (a rigid hinge at its base, awake only).
    If(u.arkTailHabit.w.greaterThan(0).and(u.tailLength.greaterThan(0)).and(p.z.lessThan(u.tailBaseZ)), () => {
        const habitGain = near.mul(float(1).sub(rest)).toVar();
        const habitClock = u.arkClock.add(instance.x.mul(61.0)).toVar();
        const habitBeat = habitClock.mul(u.arkTailHabit.w).toVar();
        const habitPump = select(
            u.arkTailHabit.x.greaterThanEqual(0),
            u.arkTailHabit.x.mul(sin(habitBeat)),
            u.arkTailHabit.x.negate().mul(pow(max(sin(habitBeat), 0.0), 8.0))
        );
        const habitInto = clamp(u.tailBaseZ.sub(p.z).div(u.tailLength), 0.0, 1.0).toVar();
        const habitSide = float(1).sub(smoothstep(0.5, 0.9, abs(p.x.sub(u.tailBaseX)).div(u.tailLength))).toVar();
        const habitTurn = habitGain.mul(u.arkTailHabit.y.add(habitPump)).mul(smoothstep(0.0, 0.3, habitInto)).mul(habitSide).toVar();
        const hy = p.y.sub(u.arkTailBaseY).toVar();
        const hz = p.z.sub(u.tailBaseZ).toVar();
        const hc = cos(habitTurn);
        const hs = sin(habitTurn);
        p.y.assign(u.arkTailBaseY.add(hy.mul(hc)).sub(hz.mul(hs)));
        p.z.assign(u.tailBaseZ.add(hy.mul(hs)).add(hz.mul(hc)));
        const habitFan = habitGain.mul(u.arkTailHabit.z).mul(sin(habitClock.mul(1.1)).mul(0.5).add(0.5));
        p.x.assign(u.tailBaseX.add(p.x.sub(u.tailBaseX).mul(float(1).add(habitFan.mul(habitInto).mul(habitSide)))));
    });
    If(motionGain.greaterThan(0), () => {
        const awake = motionGain.mul(float(1).sub(rest.mul(0.9))).toVar();
        const motionClock = u.arkClock.add(instance.x.mul(61.0)).toVar();
        const tailAngle = awake
            .mul(0.28)
            .mul(sin(motionClock.mul(2.6)))
            .mul(smoothstep(0.4, 0.8, sin(motionClock.mul(0.23).add(instance.x.mul(9.0)))))
            .add(motionGain.mul(sleep.z).mul(0.5).mul(sin(motionClock.mul(8.0))))
            .mul(u.arkTailWag)
            .toVar();
        motionBody(p, u, look, motionClock, awake, tailAngle);
        const breathe = float(1)
            .add(motionGain.mul(mix(sin(motionClock.mul(1.7)).mul(0.012), select(sleep.w.greaterThan(0), float(0), sin(motionClock.mul(0.9)).mul(0.018)), rest)))
            .toVar();
        p.y.assign(u.motionBottom.add(p.y.sub(u.motionBottom).mul(breathe)));
        const yaw = awake.mul(0.07).mul(sin(motionClock.mul(0.29))).toVar();
        const pitch = awake.mul(0.02).mul(sin(motionClock.mul(0.61))).toVar();
        const cy = cos(yaw);
        const sy = sin(yaw);
        p.assign(vec3(cy.mul(p.x).add(sy.mul(p.z)), p.y, sy.negate().mul(p.x).add(cy.mul(p.z))));
        const cp = cos(pitch);
        const sp = sin(pitch);
        p.assign(vec3(p.x, cp.mul(p.y).sub(sp.mul(p.z)), sp.mul(p.y).add(cp.mul(p.z))));
    });
    // Asleep: the chest's rise and fall and the curl (on a rig too).
    If(near.greaterThan(0).and(sleep.w.greaterThan(0).or(abs(sleep.y).greaterThan(0.001))), () => {
        const run = max(u.motionStill.sub(u.motionRear), 0.001).toVar();
        const mid = u.motionStill.add(u.motionRear).mul(0.5).toVar();
        If(sleep.w.greaterThan(0), () => {
            const inhale = sin(u.arkClock.mul(6.28318).mul(sleep.w).add(instance.x.mul(37.0))).mul(0.5).add(0.5).toVar();
            const alongS = p.z.sub(mid).div(run.mul(0.5)).toVar();
            const chest = exp(alongS.mul(alongS).negate().mul(2.2)).mul(rest).mul(near).toVar();
            const centre = mix(u.motionBottom, u.motionTop, 0.45).toVar();
            p.y.assign(centre.add(p.y.sub(centre).mul(float(1).add(inhale.mul(0.045).mul(chest)))));
            p.x.mulAssign(float(1).add(inhale.mul(0.03).mul(chest)));
        });
        const phi = sleep.y.mul(near).toVar();
        If(abs(phi).greaterThan(0.001), () => {
            const bendR = run.mul(0.5).div(phi).toVar();
            const th = p.z.sub(mid).div(bendR).toVar();
            const r = bendR.sub(p.x).toVar();
            p.x.assign(bendR.sub(r.mul(cos(th))));
            p.z.assign(mid.add(r.mul(sin(th))));
        });
    });
}
