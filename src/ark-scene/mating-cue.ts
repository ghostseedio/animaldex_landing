/**
 * MATING ACTS STAGE 2, item 1 (coordinator 70, 12-06, from ANIMATIONS' queue): the visible time cue of a long act. A
 * family's act lasts minutes or hours in life (`mating-acts.ts` FAMILIES[f].real, real seconds, each with its source);
 * the scene shows it compressed to at most `SHOWN_MOST` seconds (`shownSeconds`), and then says so: a small tag by the
 * pair while the act that took is shown, "Mating · in real life this lasts hours" or "… minutes" (the script's `cue`, null when
 * the act is shown at its real length; owner 2026-12-21: "Lasts hours" alone did not say what lasts, so the label names the act
 * and says it is life that takes that long). In the reader's language (`ark.steer.matingCue`, 45 languages; English key by key where
 * absent). Square, as the Ark's other containers; hidden from screen readers (the live log's line says the mating).
 */
import type {MatingPlan} from "@/ark-scene/mating-acts";

export const MATING_CUE_ENGLISH = {minutes: "Mating · in real life this lasts minutes", hours: "Mating · in real life this lasts hours"} as const;
export type MatingCueWords = Partial<Record<keyof typeof MATING_CUE_ENGLISH, string>>;

/** Seconds the tag stays up on either side of the act that took (it comes up as he mounts, goes as they part). */
export const MATING_CUE_PAD = 0.6;
/** Farther than this from the camera (m), a pair's cue is not shown: too small to read beside. */
export const MATING_CUE_MOST_M = 70;

/** The pairs whose cue shows now: a long act (cue set) inside its act's span on the shared clock. Pure. */
export function matingCuesNow(plans: ReadonlyArray<{key: string; a: string; b: string; t0: number; plan: Pick<MatingPlan, "act" | "cue">}>, epoch: number): Array<{key: string; a: string; b: string; cue: "minutes" | "hours"}> {
    const out: Array<{key: string; a: string; b: string; cue: "minutes" | "hours"}> = [];
    for (const p of plans) {
        const cue = p.plan.cue;
        if (!cue) continue;
        const t = epoch - p.t0;
        if (t >= p.plan.act[0] - MATING_CUE_PAD && t <= p.plan.act[1] + MATING_CUE_PAD) out.push({key: p.key, a: p.a, b: p.b, cue});
    }
    return out;
}

/** The cue's words in the reader's language (English where the bundle lacks it). */
export function matingCueText(cue: "minutes" | "hours", words: unknown): string {
    const w = words && typeof words === "object" ? (words as Record<string, unknown>)[cue] : undefined;
    return typeof w === "string" && w.trim() ? w : MATING_CUE_ENGLISH[cue];
}

const FONT = "var(--font-sans, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif)";
const CLOCK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style="flex:none"><circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 3.2V6l1.9 1.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="square"/></svg>';

/** The tags over the pairs, one per mating key, placed each frame. */
export class MatingCueTags {
    private readonly layer: HTMLDivElement;
    private readonly up = new Map<string, {el: HTMLDivElement; text: string; w: number}>();

    constructor(labels: HTMLElement) {
        const layer = document.createElement("div");
        layer.setAttribute("aria-hidden", "true");
        layer.dataset.arkMatingCues = "";
        Object.assign(layer.style, {position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden"});
        labels.after(layer);
        this.layer = layer;
    }

    get size(): number {
        return this.up.size;
    }

    /** This frame's cues, each under its pair's spot (CSS px, their feet: over their heads are the name and bar tags; null: out of sight, hidden). Those not given go. */
    place(cues: ReadonlyArray<{key: string; cue: "minutes" | "hours"}>, spot: (key: string) => {x: number; y: number} | null, words: unknown) {
        const keep = new Set<string>();
        for (const c of cues) {
            const at = spot(c.key);
            const text = matingCueText(c.cue, words);
            let one = this.up.get(c.key);
            if (!one) {
                const el = document.createElement("div");
                el.dataset.arkMatingCue = c.cue;
                Object.assign(el.style, {position: "absolute", left: "0", top: "0", display: "flex", alignItems: "center", gap: "5px", padding: "3px 7px", borderRadius: "0", background: "rgba(12, 16, 14, 0.78)", color: "#fffcf4", font: `700 11.5px/1 ${FONT}`, whiteSpace: "nowrap", opacity: "0", willChange: "transform, opacity"});
                this.layer.appendChild(el);
                one = {el, text: "", w: 0};
                this.up.set(c.key, one);
            }
            if (one.text !== text) {
                one.el.innerHTML = CLOCK;
                one.el.append(text);
                one.text = text;
                one.w = 0;
            }
            keep.add(c.key);
            if (!at) {
                one.el.style.opacity = "0";
                continue;
            }
            const w = (one.w ||= one.el.offsetWidth || 80);
            one.el.style.transform = `translate(${(at.x - w / 2).toFixed(1)}px, ${(at.y + 8).toFixed(1)}px)`;
            one.el.style.opacity = "1";
        }
        for (const [key, one] of Array.from(this.up)) {
            if (keep.has(key)) continue;
            one.el.remove();
            this.up.delete(key);
        }
    }

    dispose() {
        this.layer.remove();
        this.up.clear();
    }
}
