/**
 * The draglines of spiders let down on their silk (PC-FEEL #10, coordinator 70, 2026-12-04: "spider silk drop (drawn,
 * every viewer)"): a steered spider on its line, its steerer's and every watcher's (`silk-drop.ts`; the pose's line top,
 * a watcher's from where it last held). One thin line from its spinnerets up to where its line is made fast, in one draw
 * call for all of them, silk's pale grey, a little see-through. A line not set again within `STALE_S` (the spider off
 * its line, out of view, stopped) is gone.
 */

import {BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments} from "three";

/** Lines drawn at once. */
export const MAX_THREADS = 16;
/** A line not set again within this (s) is no longer drawn. */
export const STALE_S = 0.25;

type Thread = {x: number; y0: number; z: number; y1: number; at: number};

export class SilkThreads {
    readonly mesh: LineSegments;
    private readonly threads = new Map<string, Thread>();
    private readonly positions = new Float32Array(MAX_THREADS * 6);
    private readonly attribute = new BufferAttribute(this.positions, 3);
    private dirty = false;

    constructor(private readonly now: () => number = () => performance.now() / 1000) {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", this.attribute);
        geometry.setDrawRange(0, 0);
        this.mesh = new LineSegments(geometry, new LineBasicMaterial({color: 0xe8e8e0, transparent: true, opacity: 0.7, depthWrite: false}));
        this.mesh.name = "ark-silk-threads";
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 2;
        this.mesh.onBeforeRender = () => this.flush();
    }

    /** Its line this frame: from (x, y0, z), its spinnerets, up to y1, where it is made fast. */
    set(id: string, x: number, y0: number, z: number, y1: number): void {
        if (!(y1 > y0)) {
            this.clear(id);
            return;
        }
        this.threads.set(id, {x, y0, z, y1, at: this.now()});
        this.dirty = true;
    }

    clear(id: string): void {
        if (this.threads.delete(id)) this.dirty = true;
    }

    /** How many lines are drawn now. */
    count(): number {
        return this.mesh.geometry.drawRange.count / 2;
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        (this.mesh.material as LineBasicMaterial).dispose();
    }

    /** Before each render: the lines still set, written once. */
    flush(): void {
        const now = this.now();
        this.threads.forEach((t, id) => {
            if (now - t.at <= STALE_S) return;
            this.threads.delete(id);
            this.dirty = true;
        });
        if (!this.dirty) return;
        this.dirty = false;
        let n = 0;
        this.threads.forEach((t) => {
            if (n >= MAX_THREADS) return;
            this.positions.set([t.x, t.y0, t.z, t.x, t.y1, t.z], n * 6);
            n++;
        });
        this.attribute.needsUpdate = true;
        this.mesh.geometry.setDrawRange(0, n * 2);
    }
}
