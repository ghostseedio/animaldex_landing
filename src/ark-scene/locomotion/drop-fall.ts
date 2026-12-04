/**
 * PC-FEEL signature movement 11 (owner: "cats right themselves and land on their feet from drops"), drawn. A steered
 * animal that walks off a roof's edge, a wall's top or a rock is set down at once by its mover (the server's pose: a
 * one-way drop). Drawn, it falls there instead: from where it was, under gravity, over the fall's own time
 * (sqrt(2h/g)), turned upright as it goes (a cat's righting reflex is done within about 0.3 m of fall, a quarter of a
 * second, Wikipedia "Cat righting reflex"), and lands on its feet. Every viewer draws the same from the same pose.
 *
 * Pure: no DOM, no three.
 */

import {GRAVITY} from "@/ark-control/jump";

/** A drop bigger than this, or half its drawn height, is a fall (m); smaller is a step down. */
export const FALL_MIN_M = 0.5;
/** Upright within this much of the fall (s): about 0.3 m of free fall. */
export const RIGHT_S = Math.sqrt((2 * 0.3) / GRAVITY);

export type FallFrame = {y: number; falling: boolean; /** 0..1 through the fall. */ u: number; /** 0..1 how far turned upright. */ k: number};

export class DropFall {
    private last: number | null = null;
    private fall: {y0: number; t0: number; time: number} | null = null;

    /** Where it is drawn now (`target`: where its pose has it), at `nowS`, for a body drawn `height` tall. */
    step(target: number, nowS: number, height: number): FallFrame {
        if (this.fall) {
            const t = Math.max(nowS - this.fall.t0, 0);
            const y = this.fall.y0 - 0.5 * GRAVITY * t * t;
            if (y > target) {
                this.last = y;
                return {y, falling: true, u: Math.min(t / this.fall.time, 1), k: Math.min(t / RIGHT_S, 1)};
            }
            this.fall = null;
        } else if (this.last !== null && this.last - target > Math.max(FALL_MIN_M, height * 0.5)) {
            const h = this.last - target;
            this.fall = {y0: this.last, t0: nowS, time: Math.sqrt((2 * h) / GRAVITY)};
            return {y: this.last, falling: true, u: 0, k: 0};
        }
        this.last = target;
        return {y: target, falling: false, u: 0, k: 0};
    }

    /** Held at a height off the ground's pose (on a wall's face or a roof, a rock's top): a fall from there if it steps off. */
    hold(y: number): void {
        this.fall = null;
        this.last = y;
    }

    /** Off its feet (in the water, aloft, on a host): no fall from where it was. */
    reset(): void {
        this.last = null;
        this.fall = null;
    }
}
