/**
 * SENSES item 2 (owner 12-04; senses-real.md): the trail a steered tracker has the scent of, drawn for its player only:
 * soft amber puffs low over the ground where its prey walked (`senses.ts` trailsInReach, the engine's trail points; on
 * land only, none on water), brighter the fresher. Camera-facing points a little over the ground (a flat disc on the
 * wild island's slopes sank under the drawn ground). One draw, additive, never in the depth.
 */
import {AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Points, PointsMaterial} from "three";

/** The most puffs drawn (4 trails of 8 points). */
export const SCENT_DOTS = 32;
/** A puff's size (m across) and its height over the ground (m). */
export const SCENT_PUFF_M = 0.7;
export const SCENT_LIFT_M = 0.3;
/** The trail's colour: a warm amber. */
const AMBER = new Color(0xf2b45a);

/** A puff's brightness (0–1) by its freshness, breathing a little with `pulse` (0–1). */
export function scentGlow(fresh: number, pulse = 0.5): number {
    const f = Math.max(0, Math.min(1, fresh));
    return 0.3 + 0.7 * f * (0.8 + 0.2 * pulse);
}

function puffTexture(): CanvasTexture | null {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d") as CanvasRenderingContext2D;
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, "rgba(255,255,255,1)");
    gradient.addColorStop(0.4, "rgba(255,255,255,0.45)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
    return new CanvasTexture(canvas);
}

export class ScentTrail {
    readonly mesh: Points;
    private readonly material: PointsMaterial;
    private readonly positions = new Float32Array(SCENT_DOTS * 3);
    private readonly colors = new Float32Array(SCENT_DOTS * 3);
    private readonly color = new Color();

    constructor() {
        const geometry = new BufferGeometry();
        geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
        geometry.setAttribute("color", new BufferAttribute(this.colors, 3));
        geometry.setDrawRange(0, 0);
        this.material = new PointsMaterial({size: SCENT_PUFF_M, sizeAttenuation: true, map: puffTexture(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending});
        this.mesh = new Points(geometry, this.material);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 3;
        this.mesh.name = "ark-scent-trail";
    }

    /** How many puffs are drawn now. */
    get count(): number {
        return this.mesh.geometry.drawRange.count;
    }

    /** The puffs: each over the ground (`groundAt`), its brightness its freshness; none clears. */
    set(dots: readonly {x: number; z: number; fresh: number}[], groundAt: (x: number, z: number) => number, pulse = 0.5): void {
        const n = Math.min(dots.length, SCENT_DOTS);
        for (let i = 0; i < n; i++) {
            const d = dots[i];
            this.positions[i * 3] = d.x;
            this.positions[i * 3 + 1] = groundAt(d.x, d.z) + SCENT_LIFT_M;
            this.positions[i * 3 + 2] = d.z;
            this.color.copy(AMBER).multiplyScalar(scentGlow(d.fresh, pulse));
            this.colors[i * 3] = this.color.r;
            this.colors[i * 3 + 1] = this.color.g;
            this.colors[i * 3 + 2] = this.color.b;
        }
        const geometry = this.mesh.geometry;
        geometry.setDrawRange(0, n);
        (geometry.getAttribute("position") as BufferAttribute).needsUpdate = true;
        (geometry.getAttribute("color") as BufferAttribute).needsUpdate = true;
    }

    dispose(): void {
        this.mesh.geometry.dispose();
        this.material.map?.dispose();
        this.material.dispose();
    }
}
