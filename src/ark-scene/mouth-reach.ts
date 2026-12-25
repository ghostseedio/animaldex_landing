/**
 * TOWN-FILM: how low an animal's mouth comes in a clip, from its rig's own rows (`rig-player.ts`): the foremost point of
 * its model, a bird's bill, carried by its head bone. Nearly every bird's eating clip puts the bill on the ground; a few
 * bend the neck and keep it in the air (a zebra dove's at a third of its length), and some have no such clip at all.
 */

import {halfToFloat, recipeClip, type RigModel} from "@/ark-scene/rig-player";

type Rig = Pick<RigModel, "geometry" | "data" | "bones" | "clips" | "look">;

const known = new WeakMap<Rig, Map<string, number>>();

/** The clip the scene plays for these names on this rig (as it picks a steered animal's: `index.ts`), or null: it stands. */
export function clipPlayed(rig: Pick<RigModel, "clips">, names: readonly string[]): string | null {
    const has = (name: string) => Boolean(rig.clips[name]);
    for (const name of names) {
        const plays = has(name) ? name : recipeClip(name, has)?.name;
        if (plays) return plays;
    }
    return null;
}

/**
 * How far it would have to tip forward over its feet (radians) for its mouth to come to the ground at the lowest of the
 * clip these names play (its standing pose where it has none): about 0 where the clip brings it there. Null: no head to tell by.
 */
export function mouthTip(rig: Rig, names: readonly string[]): number | null {
    const name = clipPlayed(rig, names) ?? "idle";
    const clip = rig.clips[name];
    const at = rig.geometry.getAttribute("position");
    if (!clip || !rig.look || !at?.count) return null;
    let tips = known.get(rig);
    if (!tips) known.set(rig, (tips = new Map()));
    const told = tips.get(name);
    if (told !== undefined) return told;
    let mouth = 0;
    let floor = Infinity;
    for (let i = 0; i < at.count; i++) {
        if (at.getZ(i) > at.getZ(mouth)) mouth = i;
        floor = Math.min(floor, at.getY(i));
    }
    const [x, y, z] = [at.getX(mouth), at.getY(mouth), at.getZ(mouth)];
    let least = Math.PI / 2;
    for (let row = clip.row; row < clip.row + clip.rows; row++) {
        const cell = (row * rig.bones + rig.look.head) * 12;
        const along = (k: number) => halfToFloat(rig.data[cell + k]) * x + halfToFloat(rig.data[cell + k + 1]) * y + halfToFloat(rig.data[cell + k + 2]) * z + halfToFloat(rig.data[cell + k + 3]);
        least = Math.min(least, Math.atan2(along(4) - floor, Math.max(along(8), 0)));
    }
    tips.set(name, Math.max(least, 0));
    return tips.get(name)!;
}
