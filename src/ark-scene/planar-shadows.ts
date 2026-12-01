/**
 * SHADOWS lane, round 2 (the owner, 2026-12-01 night: "shadows are still looking like fucking ovals wtf"): an animal's
 * shadow from its own posed body where the sun's shadow map does not draw it, never an oval.
 *
 * Where the map is not drawn at all (the low tier: phones, and any machine the pace drops there), every animal; on the
 * tiers with a map, the ones it cannot draw: under 12 cm (a few of its texels at most: a beetle, a frog, a mouse) and
 * past its box (a wide view's far ground, faded in as the map fades out). The shadow is the animal's own mesh drawn a
 * second time through the same vertex code as its material (rig, gait, sleep, head look, defence, shake: one source of
 * pose), each vertex slid along the sun's rays onto the plane it stands on (`arkPlane`, per instance: the ground under
 * it, tilted to the slope close in; the wall, leaf or stone a small one is on), and multiplied into the picture once
 * (the stencil: where its legs and body overlap in the shadow, and where two animals' shadows meet, never twice as dark).
 *
 * The same body, near, darkens the ground where it touches it (`contact`: a hoof, a paw, a lying belly), from the very
 * vertices within a few centimetres of its plane, straight down: never a disc beside the foot (round 1's spots were
 * placed from the model's footprint and missed a rig's feet), on every tier.
 *
 * The plane is written per instance by the frame loop (`setPlanar`) where it finds the animal's contact with the ground,
 * and zeroed at each frame's start (`beginPlanarFrame`): an instance with none (in water, off the ground, buried) draws
 * no shadow, and an instance index reused by another animal never keeps the last one's plane.
 */

import {Color, DynamicDrawUsage, InstancedBufferAttribute, type InstancedMesh} from "three";

/** An animal this long or more (m, its body) is grounded by its own shadow in the sun's map where the map is drawn. */
export const PLANAR_UNDER = 0.12;

/** The shadow's multiply (toward a sky-blue shade, by how much of a clear day's shade is in), and the contact's. */
export const ARK_PLANAR = {
    arkPlanarShade: {value: 0},
    arkPlanarTint: {value: new Color(0.44, 0.46, 0.52)},
    arkContactShade: {value: 0.5}
};

type Cover = (x: number, y: number, z: number) => number;

const state = {
    /** No shadow map: every animal's shadow is drawn here. */
    all: true,
    frame: 1,
    cover: null as Cover | null,
    /** Development stills: the before (no planar shadow drawn at all). */
    off: false
};

const written = new Map<InstancedBufferAttribute, number>();

/** The tier's rule: `all` where there is no shadow map; else under 12 cm and where the map does not cover (`cover` 0..1). */
export function planarConfig(all: boolean, cover: Cover | null) {
    state.all = all;
    state.cover = cover;
}

export function planarAll(): boolean {
    return state.all;
}

/** Development: draw none (the before of a before/after). */
export function setPlanarOff(off: boolean) {
    state.off = off;
}

/**
 * The mesh's per-instance plane (`arkPlane`): its unit normal's x and z (its y is up, from them), its offset, and the
 * shadow's and the contact's strengths packed in w (the shadow's in 255ths, whole; the contact's the fraction).
 */
export function planarAttribute(mesh: InstancedMesh): InstancedBufferAttribute {
    const capacity = mesh.instanceMatrix.count;
    const had = mesh.geometry.getAttribute("arkPlane") as InstancedBufferAttribute | undefined;
    if (had && had.count >= capacity && written.has(had)) return had;
    if (had) written.delete(had);
    const attribute = new InstancedBufferAttribute(new Float32Array(Math.max(capacity, 1) * 4), 4);
    attribute.setUsage(DynamicDrawUsage);
    mesh.geometry.setAttribute("arkPlane", attribute);
    written.set(attribute, 0);
    // (A mesh made again bigger for its species makes its own; one gone for good is no longer zeroed each frame.)
    mesh.addEventListener("dispose", () => written.delete(attribute));
    return attribute;
}

/** Each frame, before the instances are written: no instance has a plane until it is given one this frame. */
export function beginPlanarFrame() {
    state.frame++;
    written.forEach((upTo, attribute) => {
        if (upTo <= 0) return;
        (attribute.array as Float32Array).fill(0, 0, upTo * 4);
        attribute.needsUpdate = true;
        written.set(attribute, 0);
    });
}

/** `arkPlane.w`: the shadow's strength (0..1, in 255ths) and the contact's (0..1) in one float. */
export function packStrengths(shadow: number, contact: number): number {
    return Math.round(Math.min(Math.max(shadow, 0), 1) * 255) + Math.min(Math.max(contact, 0), 0.999);
}

/**
 * This instance's shadow plane: through (px, py, pz) with the normal (nx, ny, nz) (up on level ground; never facing
 * down), `strength` 0..1 (its contact's fade as it leaves the ground, its grow-in), `length` its body's (m) for the
 * tier's rule, `contact` whether it darkens the ground where it touches it (near ones).
 */
export function setPlanar(mesh: InstancedMesh, index: number, nx: number, ny: number, nz: number, px: number, py: number, pz: number, strength: number, length: number, contact: boolean) {
    if (state.off) return;
    const shadow = state.all || length < PLANAR_UNDER ? strength : strength * (state.cover ? 1 - state.cover(px, py, pz) : 1);
    const touch = contact ? strength : 0;
    if (!(shadow > 0.004) && !(touch > 0.004)) return;
    const attribute = mesh.geometry.getAttribute("arkPlane") as InstancedBufferAttribute | undefined;
    if (!attribute || index >= attribute.count) return;
    const n = Math.hypot(nx, ny, nz) || 1;
    const ux = nx / n, uy = Math.abs(ny / n), uz = nz / n;
    attribute.setXYZW(index, ux, uz, ux * px + uy * py + uz * pz, packStrengths(shadow, touch));
    attribute.needsUpdate = true;
    written.set(attribute, Math.max(written.get(attribute) ?? 0, index + 1));
    if (shadow > 0.004) mesh.userData.arkPlanarFrame = state.frame;
    if (touch > 0.004) mesh.userData.arkContactFrame = state.frame;
}

/** Whether a mesh has an instance with a shadow (or, `contact`, a contact) this frame: its twin is left out otherwise. */
export function planarDrawn(mesh: InstancedMesh, contact = false): boolean {
    if (state.off) return false;
    return contact ? mesh.userData.arkContactFrame === state.frame : mesh.userData.arkPlanarFrame === state.frame && ARK_PLANAR.arkPlanarShade.value > 0.01;
}
