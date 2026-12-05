/**
 * WEBGPU, lane RIG-FIX: where each per-instance list sits in an animal mesh's instance texture (`instance-data.ts`).
 * Three-free (the tests read it). Instance i's slot s is texel i * 10 + s, rows of `INSTANCE_TEXTURE_WIDTH` texels.
 * The last four slots are not lists: the instance matrix's columns (arkM3 its move: the origin in the mesh's space).
 */
export const INSTANCE_LISTS = ["arkInstance", "arkLook", "arkCoat", "arkVary", "arkRigA", "arkRigB"] as const;
export const INSTANCE_MATRIX_SLOTS = ["arkM0", "arkM1", "arkM2", "arkM3"] as const;
export const INSTANCE_SLOTS = [...INSTANCE_LISTS, ...INSTANCE_MATRIX_SLOTS] as const;
export type InstanceSlotName = (typeof INSTANCE_SLOTS)[number];
export type InstanceSlot = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
/** Texels a row: a multiple of the ten slots (an instance never splits across rows), under every GPU's 4096. */
export const INSTANCE_TEXTURE_WIDTH = 10 * 409;

/** The texel instance `i`'s slot `slot` is in (row-major). */
export function instanceTexel(i: number, slot: InstanceSlot): number {
    return i * INSTANCE_SLOTS.length + slot;
}

/** The material uniforms the near level's motion reads (`idle.ts`): `motionUniforms`, lane L2's body, the look and tail. */
export const IDLE_UNIFORMS = [
    "motionKind", "motionAxis", "motionAmp", "motionOmega", "motionWaves", "motionStill", "motionRear", "motionSpan", "motionBottom", "motionTop", "motionMidZ",
    "tailBaseX", "tailBaseZ", "tailLength",
    "motionHead", "motionPower", "motionTip", "motionLift", "motionStretch", "motionFin", "motionWavesL2", "motionAxisL2",
    "arkDroop", "arkHeadFloor", "arkTailHabit", "arkTailBaseY", "arkTailWag", "arkClock"
] as const;
