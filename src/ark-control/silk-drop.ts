/**
 * A spider's silk drop (PC-FEEL #10, coordinator 70, 2026-12-04: "spider silk drop (drawn, every viewer)"). A true spider
 * (`species.ts` silk) held on a face it clings to (a room's ceiling or wall, a house's wall: `wall-cling.ts`) and pressed
 * down (Q/C, the vertical keys) lets itself down on its dragline, straight down from where it held; let go it hangs on the
 * line where it is; pressed up (E) it climbs the line back to where it let go, and is on its face again; at the floor it
 * stands on it, the line left behind.
 *
 * Down at most `SILK_DROP_MS`: dropping on their lines from a retreat, theridiid spiders fell at 52.3 cm/s on average
 * (SD 13.8, 30.3 to 80.0; Barrantes & Weng 2006, J Arachnol 34:456, Table 1), no slower than a dead spider dropped there
 * (54.1 cm/s): a drop is a fall the spider brakes, at most. Up the line at its own climb (no figure found for a spider
 * reeling itself up; its climb is its measured walk's, `species.ts`).
 *
 * Its pose on the wire: on its feet (mode "ground") with the clip "hang", where it is on the line: the server takes it
 * straight under the face it held (`silkHangs`), within those rates; the page and every watcher draw it there, head
 * down under its line, and the line up to where it let go (`ark-scene` silk thread).
 */

import {onRoomFace, onWallFace} from "@/ark-control/wall-cling";
import {standingCell} from "@/ark-control/terrain";
import type {Abilities} from "@/ark-control/species";
import type {Terrain} from "@/ark-control/terrain";

/** Down the line at most (m/s): the measured drop's mean (Barrantes & Weng 2006). */
export const SILK_DROP_MS = 0.523;
/** The fastest drop they measured (m/s): the server's cap, with its slack. */
export const SILK_DROP_MAX_MS = 0.8;
/** How far off straight under where it let go a pose on its line may be (m): the wire's grid and a hair. */
export const SILK_PLUMB_M = 0.02;
/** The vertical keys past this, down: it lets itself down; up: it climbs back. */
const PRESS = 0.5;
/** Its body hangs head down under its line (radians, nose down). */
export const SILK_PITCH = -Math.PI / 2;

/** Where its line is made fast (the face it let go of) and the floor under it. */
export type SilkLine = {x: number; z: number; top: number; floor: number};

type Who = Pick<Abilities, "radius" | "height" | "clings" | "ceilings" | "silk">;

/** On a face it may let itself down from (a room's ceiling or wall, a house's wall), at (x, y, z). */
export function onSilkFace(terrain: Terrain, a: Who, x: number, z: number, y: number): boolean {
    return Boolean(a.silk && (onRoomFace(terrain, a, x, z, y) || onWallFace(terrain, a, x, z, y)));
}

/** Pressed down on a face: its line, from where it holds; else null. */
export function silkStart(terrain: Terrain, a: Who, at: {x: number; y: number; z: number; mode: string}, vertical: number): SilkLine | null {
    if (!a.silk || at.mode !== "ground" || vertical > -PRESS || !onSilkFace(terrain, a, at.x, at.z, at.y)) return null;
    const floor = standingCell(terrain, at.x, at.z, "ground", at.y).ground;
    if (!(at.y > floor + 0.05)) return null;
    return {x: at.x, z: at.z, top: at.y, floor};
}

/**
 * One step on its line: down while pressed down (gaining speed toward `SILK_DROP_MS` as a fall would, in a tenth of a
 * second), up while pressed up at its climb, still otherwise. Its height, and where it ends: "floor" (stands on it, the
 * line let go), "face" (back where it let go) or null (on the line).
 */
export function silkStep(line: SilkLine, a: Pick<Abilities, "climb" | "walk">, y: number, speed: number, vertical: number, dt: number): {y: number; vy: number; end: "floor" | "face" | null} {
    if (vertical < -PRESS) {
        const vy = Math.min(SILK_DROP_MS, Math.max(speed, 0) + SILK_DROP_MS * 10 * dt);
        const to = y - vy * dt;
        return to <= line.floor ? {y: line.floor, vy: 0, end: "floor"} : {y: to, vy: -vy, end: null};
    }
    if (vertical > PRESS) {
        const up = Math.max(a.climb, a.walk * 0.5);
        const to = y + up * dt;
        return to >= line.top ? {y: line.top, vy: 0, end: "face"} : {y: to, vy: up, end: null};
    }
    return {y, vy: 0, end: null};
}

/**
 * The server's test: a pose on its line (on its feet, clip "hang") straight under where it hung or held a moment ago,
 * between that and the floor, down no faster than the fastest drop measured and up no faster than its climb.
 */
export function silkHangs(terrain: Terrain, a: Who & Pick<Abilities, "climb" | "walk">, last: {x: number; y: number; z: number; mode: string; clip: string}, p: {x: number; y: number; z: number}, dt: number, line: SilkLine | null): SilkLine | null {
    if (!a.silk) return null;
    // (Its line: the one it is on, else made fast where it held a moment ago, on a face.)
    const held = line ?? (last.mode === "ground" && last.clip !== "hang" && onSilkFace(terrain, a, last.x, last.z, last.y) ? {x: last.x, z: last.z, top: last.y, floor: standingCell(terrain, last.x, last.z, "ground", last.y).ground} : null);
    if (!held) return null;
    if (Math.hypot(p.x - held.x, p.z - held.z) > SILK_PLUMB_M || p.y > held.top + 1e-3 || p.y < held.floor - 1e-3) return null;
    const dy = p.y - last.y;
    if (-dy > SILK_DROP_MAX_MS * 1.3 * dt + 0.1 || dy > Math.max(a.climb, a.walk * 0.5, 0.2) * 1.3 * dt + 0.1) return null;
    return held;
}
