/**
 * WEBGPU, lane RIG-FIX (A1): a rigged animal's skin from its bone texture, in TSL. `animal-material.ts` RIG_DECLARATIONS
 * and RIG_SKIN, the same arithmetic: per vertex four bones (`arkJoints`, `arkWeights`), each bone's 3×4 rows three texels
 * of a frame's row; per instance the clip now (`arkRigA`: row, next row, how far between, the rig's weight) and the clip
 * it leaves (`arkRigB`: the same three, how much of it is left); the weight blends from the near model's stance (the
 * bind, or the rig's row of it, `arkRigRest`). Linear blend, or dual quaternions (`ARK_DQ`).
 *
 * The near level's too: the look chain's turn of the neck and head bones (`arkLookMask`, RIG_SKIN's arkLooking) and the
 * live pose texture (a negative row, `locomotion/pose-texture.ts` LIVE_FETCH).
 */
import {Fn, If, attribute, clamp, cos, cross, dot, float, int, ivec2, length, mat3, mat4, max, normalize, select, sin, sqrt, uint, uniform, vec3, vec4, type ShaderNodeObject} from "three/tsl";
import {Vector4, type Node} from "three/webgpu";
import {byName, drawnAnimal, drawnTextureLoad, drawnValue} from "@/ark-scene/gpu/webgpu/ports/rig/drawn";

type N = ShaderNodeObject<Node>;

/** The texture a `{value}` uniform holds now (a rig's bone texture may be swapped by the scene). */
export type TextureSource = {value: unknown};

export type RigSkinInput = {
    bones: TextureSource;
    /** The live pose texture (ARK_RIG_LIVE: a negative row reads it); absent: none. */
    pose?: TextureSource | null;
    dq: boolean;
    rest: {value: unknown};
    rigA: N;
    rigB: N;
    /** The head look (the near level's): arkLook, and the chain's uniforms; absent: no turn (a far rig, `lookOff`). */
    look?: {look: N; bones: {value: unknown}; mask: {value: unknown}; neckPivot: {value: unknown}; headPivot: {value: unknown}; limits: {value: unknown}} | null;
};

/**
 * The drawn animal's uniform `name` (`material.userData.arkUniforms`), as it is drawn (`drawn.ts`: one build may draw
 * every species of its key): `src` its first value. The names are animal-material.ts's.
 */
function tracked(src: {value: unknown}, name: string, type?: string): N {
    return drawnValue(src, byName(name), type);
}

/** One bone's matrix in frame row `row` (`arkBone`; a negative row from the live pose texture). */
function boneAt(bones: TextureSource, row: N, bone: N, pose?: TextureSource | null): N {
    // (Each load the drawn animal's texture: its bones "arkBones", its live pose "arkPoseBones".)
    const x = int(bone.add(0.5)).mul(3);
    const y = max(int(row.add(0.5)), int(0));
    const fetch = (src: TextureSource, name: string, dx: number, at: N) => drawnTextureLoad(src, byName(name), ivec2(x.add(dx), at) as unknown as N);
    let load = (dx: number) => fetch(bones, "arkBones", dx, y);
    if (pose) {
        const live = int(row.negate().add(0.5)).sub(1);
        const baked = load;
        load = (dx: number) => select(row.lessThan(-0.5), fetch(pose, "arkPoseBones", dx, live), baked(dx)) as unknown as N;
    }
    const r0 = load(0);
    const r1 = load(1);
    const r2 = load(2);
    // (GLSL's mat4 of 16 is column by column: the rows' x, then y, then z, then the move.)
    return mat4(vec4(r0.x, r1.x, r2.x, 0), vec4(r0.y, r1.y, r2.y, 0), vec4(r0.z, r1.z, r2.z, 0), vec4(r0.w, r1.w, r2.w, 1)) as unknown as N;
}

/** `arkTurn`: T(pivot) · Ry(yaw) · Rx(pitch) · T(-pivot) (yaw toward the animal's left, pitch down). */
function turn(pivot: N, yaw: N, pitch: N): N {
    const cy = cos(yaw);
    const sy = sin(yaw);
    const cp = cos(pitch);
    const sp = sin(pitch);
    const r = mat3(vec3(cy, 0.0, sy.negate()), vec3(0.0, 1.0, 0.0), vec3(sy, 0.0, cy)).mul(mat3(vec3(1.0, 0.0, 0.0), vec3(0.0, cp, sp), vec3(0.0, sp.negate(), cp))).toVar();
    return mat4(vec4(r.element(0), 0.0), vec4(r.element(1), 0.0), vec4(r.element(2), 0.0), vec4(pivot.sub(r.mul(pivot)), 1.0)) as unknown as N;
}

/** The rotation of a bone's matrix as a unit quaternion (`arkQuat`), from its first three columns. */
const quatOf = Fn(([c0, c1, c2]: [N, N, N]) => {
    const t = c0.x.add(c1.y).add(c2.z);
    const q = vec4(0).toVar();
    If(t.greaterThan(0), () => {
        const s = sqrt(t.add(1)).mul(2);
        q.assign(vec4(c1.z.sub(c2.y).div(s), c2.x.sub(c0.z).div(s), c0.y.sub(c1.x).div(s), s.mul(0.25)));
    })
        .ElseIf(c0.x.greaterThan(c1.y).and(c0.x.greaterThan(c2.z)), () => {
            const s = sqrt(float(1).add(c0.x).sub(c1.y).sub(c2.z)).mul(2);
            q.assign(vec4(s.mul(0.25), c1.x.add(c0.y).div(s), c2.x.add(c0.z).div(s), c1.z.sub(c2.y).div(s)));
        })
        .ElseIf(c1.y.greaterThan(c2.z), () => {
            const s = sqrt(float(1).add(c1.y).sub(c0.x).sub(c2.z)).mul(2);
            q.assign(vec4(c1.x.add(c0.y).div(s), s.mul(0.25), c2.y.add(c1.z).div(s), c2.x.sub(c0.z).div(s)));
        })
        .Else(() => {
            const s = sqrt(float(1).add(c2.z).sub(c0.x).sub(c1.y)).mul(2);
            q.assign(vec4(c2.x.add(c0.z).div(s), c2.y.add(c1.z).div(s), s.mul(0.25), c0.y.sub(c1.x).div(s)));
        });
    return normalize(q);
});

/** A matrix's first three columns and its move (as vec3s). */
function columns(m: N): [N, N, N, N] {
    return [m.element(0).xyz, m.element(1).xyz, m.element(2).xyz, m.element(3).xyz] as unknown as [N, N, N, N];
}

/** The skin matrix this frame (`arkSkin` in RIG_SKIN). */
export function rigSkinMatrix(input: RigSkinInput): N {
    const joints = attribute("arkJoints", "vec4") as unknown as N;
    const weights = attribute("arkWeights", "vec4") as unknown as N;
    const {bones, pose} = input;
    // The head look on the chain's bones (RIG_SKIN): clamped to the chain's limits, the neck its share, the head the rest.
    let looked: ((m: N, bone: N) => N) | null = null;
    if (input.look) {
        const {look} = input.look;
        const lookBones = tracked(input.look.bones, "arkLookBones");
        const limits = tracked(input.look.limits, "arkLookLimits");
        const neckPivot = tracked(input.look.neckPivot, "arkLookNeckPivot");
        const headPivot = tracked(input.look.headPivot, "arkLookHeadPivot");
        // (r170 writes an int uniform into its float uniform buffer as a float's bits: the masks come as four exact
        // 16-bit halves in a vec4 (neck low, neck high, head low, head high) and are put together as ints here.)
        const halves = new Vector4();
        const setHalves = (mask: number[] | undefined) => (mask ? halves.set(mask[0] & 0xffff, (mask[0] >>> 16) & 0xffff, mask[1] & 0xffff, (mask[1] >>> 16) & 0xffff) : halves.set(0, 0, 0, 0));
        setHalves((input.look.mask as {value: number[]}).value);
        // (The drawn animal's masks, "arkLookMask", as it is drawn.)
        const masks = uniform(halves).onObjectUpdate(((frame: Parameters<typeof drawnAnimal>[0]) => {
            const animal = drawnAnimal(frame);
            if (animal) setHalves(animal.userData.arkUniforms?.arkLookMask?.value as number[] | undefined);
            return halves;
        }) as never) as unknown as N;
        const neckMask = int(masks.x).add(int(masks.y).mul(65536)).toVar();
        const headMask = int(masks.z).add(int(masks.w).mul(65536)).toVar();
        const lookNeck = identity().toVar();
        const lookHead = identity().toVar();
        const looking = float(0).toVar();
        If(look.z.greaterThan(0.001).and(lookBones.y.greaterThanEqual(0.0)), () => {
            const lookYaw = clamp(look.x, limits.x.negate(), limits.x).mul(look.z).toVar();
            const lookPitch = clamp(look.y.negate(), limits.y.negate(), limits.z).mul(look.z).toVar();
            const neckShare = select(lookBones.x.greaterThanEqual(0.0), limits.w, float(0)).toVar();
            lookNeck.assign(turn(neckPivot, lookYaw.mul(neckShare), lookPitch.mul(neckShare)));
            lookHead.assign(lookNeck.mul(turn(headPivot, lookYaw.mul(float(1).sub(neckShare)), lookPitch.mul(float(1).sub(neckShare)))));
            looking.assign(1);
        });
        looked = (m: N, bone: N) => {
            const out = m.toVar();
            If(looking.greaterThan(0.5), () => {
                const bit = int(bone.add(0.5)).toVar();
                If(bit.lessThan(31), () => {
                    If(headMask.shiftRight(uint(bit)).bitAnd(1).equal(1), () => {
                        out.assign(out.mul(lookHead));
                    }).ElseIf(neckMask.shiftRight(uint(bit)).bitAnd(1).equal(1), () => {
                        out.assign(out.mul(lookNeck));
                    });
                });
            });
            return out;
        };
    }
    // `arkBoneAt`: a bone between the two rows of a clip, turned by the look where it is the neck's or the head's.
    const boneBetween = (at: N, bone: N): N => {
        const m = boneAt(bones, at.x, bone, pose).mul(float(1).sub(at.z)).add(boneAt(bones, at.y, bone, pose).mul(at.z));
        return looked ? looked(m, bone) : m;
    };
    const skinAt = (at: N): N => {
        const m0 = boneBetween(at, joints.x).toVar();
        if (!input.dq) {
            return m0
                .mul(weights.x)
                .add(boneBetween(at, joints.y).mul(weights.y))
                .add(boneBetween(at, joints.z).mul(weights.z))
                .add(boneBetween(at, joints.w).mul(weights.w));
        }
        return dqSkin(m0, [joints.y, joints.z, joints.w].map((j) => () => boneBetween(at, j)), weights);
    };
    const skin = skinAt(input.rigA.xyz).toVar();
    If(input.rigB.w.greaterThan(0.001), () => {
        skin.assign(skin.mul(float(1).sub(input.rigB.w)).add(skinAt(input.rigB.xyz).mul(input.rigB.w)));
    });
    // The rig's weight blends from the near model's stance: the bind, or the rig's own row of it.
    const restRow = floatUniform(input.rest as {value: number}, "arkRigRest");
    const restM = identity().toVar();
    If(restRow.greaterThanEqual(0).and(input.rigA.w.lessThan(0.999)), () => {
        restM.assign(
            boneAt(bones, restRow, joints.x)
                .mul(weights.x)
                .add(boneAt(bones, restRow, joints.y).mul(weights.y))
                .add(boneAt(bones, restRow, joints.z).mul(weights.z))
                .add(boneAt(bones, restRow, joints.w).mul(weights.w))
        );
    });
    return restM.mul(float(1).sub(input.rigA.w)).add(skin.mul(input.rigA.w));
}

function floatUniform(src: {value: number}, name: string): N {
    return tracked(src, name);
}
function identity(): N {
    return mat4(vec4(1, 0, 0, 0), vec4(0, 1, 0, 0), vec4(0, 0, 1, 0), vec4(0, 0, 0, 1)) as unknown as N;
}

/** Lane BAKEOFF's dual-quaternion skin (`arkSkinAt` under ARK_DQ): the first bone's matrix, the other three made on demand. */
function dqSkin(m0: N, others: Array<() => N>, weights: N): N {
    const [a0, a1, a2] = columns(m0);
    const pivot = quatOf(a0, a1, a2).toVar();
    const real = vec4(0).toVar();
    const dual = vec4(0).toVar();
    const add = (m: N, w: N) => {
        If(w.greaterThan(0), () => {
            const [c0, c1, c2, t] = columns(m);
            const q = quatOf(c0, c1, c2).toVar();
            If(dot(q, pivot).lessThan(0), () => {
                q.assign(q.negate());
            });
            const d = vec4(q.w.mul(t).add(cross(t, q.xyz)), dot(t, q.xyz).negate()).mul(0.5);
            real.addAssign(q.mul(w));
            dual.addAssign(d.mul(w));
        });
    };
    add(m0, weights.x);
    add(others[0](), weights.y);
    add(others[1](), weights.z);
    add(others[2](), weights.w);
    const out = m0.toVar();
    const n = length(real);
    If(n.greaterThanEqual(1e-6), () => {
        const r = real.div(n).toVar();
        const du = dual.div(n).toVar();
        const v = r.xyz;
        const w = r.w;
        const t = w.mul(du.xyz).sub(du.w.mul(v)).add(cross(v, du.xyz)).mul(2);
        const x2 = v.x.mul(v.x);
        const y2 = v.y.mul(v.y);
        const z2 = v.z.mul(v.z);
        const xy = v.x.mul(v.y);
        const xz = v.x.mul(v.z);
        const yz = v.y.mul(v.z);
        const wx = w.mul(v.x);
        const wy = w.mul(v.y);
        const wz = w.mul(v.z);
        out.assign(
            mat4(
                vec4(float(1).sub(y2.add(z2).mul(2)), xy.add(wz).mul(2), xz.sub(wy).mul(2), 0),
                vec4(xy.sub(wz).mul(2), float(1).sub(x2.add(z2).mul(2)), yz.add(wx).mul(2), 0),
                vec4(xz.add(wy).mul(2), yz.sub(wx).mul(2), float(1).sub(x2.add(y2).mul(2)), 0),
                vec4(t, 1)
            )
        );
    });
    return out;
}

/** The skinned point and normal (`(arkSkin * vec4(p, 1)).xyz`, `normalize(mat3(arkSkin) * n)`). */
export function skinPoint(skin: N, point: N): N {
    return skin.mul(vec4(point, 1)).xyz;
}
export function skinNormal(skin: N, normal: N): N {
    return normalize(skin.mul(vec4(normal, 0)).xyz);
}
