/**
 * A clip camera's distance, steady (CLIP-VOICES, owner 2026-12-20: "ensure no shaking in videos"). Pure.
 *
 * The moment clips' camera used to fit its subject in two steps that fought each other: the size it wanted in the
 * picture (`arkFillScale`, eased in at 8% a frame) pulled it closer, and as soon as anyone framed touched the picture's
 * margin a fixed 1.25 pushed it back out. It went in, in, out every three frames: a zoom pumping ~2% at 10 Hz, which
 * reads as the picture shaking (measured from the finished films by `scripts/ark-moment-clips/shake.py`).
 *
 * Now the margin asks for exactly the scale that brings the furthest one back inside it (no jump), the larger of the two
 * wins, small differences are let be (a walking animal's outline breathes a few percent with its gait), and the change
 * a frame is eased and capped, so the camera glides to a framing and holds it.
 */

/** The picture's margins (-1..1 across and up): everyone framed inside these. */
export type SteadyMargins = {x: number; y: number};

/**
 * The scale the framing asks for: the fill's (`arkFillScale`), or more when someone framed is outside the margins, by as
 * much as brings the furthest one back in (the span shrinks as the distance grows). `span`: `arkBodiesSpan`, null when
 * nobody could be projected (behind the camera): a gentle step back.
 */
export function steadyScale(fill: number, span: readonly [number, number, number, number] | null, margins: SteadyMargins): number {
    const safeFill = Number.isFinite(fill) && fill > 0 ? fill : 1;
    if (!span) return Math.max(safeFill, 1.1);
    const need = Math.max(-span[0] / margins.x, span[1] / margins.x, -span[2] / margins.y, span[3] / margins.y);
    return Math.max(safeFill, Number.isFinite(need) ? need : 1);
}

/**
 * The next frame's distance toward `distance * scale`: nothing inside the dead band (±`dead` in log scale, 5%), then a
 * share (`rate`) of what is left, never more than `maxStep` (log, 0.5%) a frame. Continuous in `scale`, so the camera's
 * speed never jumps from one frame to the next.
 */
export function steadyDistance(distance: number, scale: number, options: {rate?: number; maxStep?: number; dead?: number} = {}): number {
    const rate = options.rate ?? 0.06;
    const maxStep = options.maxStep ?? 0.005;
    const dead = options.dead ?? 0.05;
    if (!(scale > 0) || !Number.isFinite(scale)) return distance;
    const want = Math.log(scale);
    const over = Math.abs(want) - dead;
    if (over <= 0) return distance;
    const step = Math.min(over * rate, maxStep) * Math.sign(want);
    return distance * Math.exp(step);
}
