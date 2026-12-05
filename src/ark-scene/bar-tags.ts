/**
 * BAR FEEDBACK, the drawing (the owner via coordinator 70, 12-05): a small tag rising from an animal for a moment when
 * its bars change (`lib/ark-bar-feedback.ts` says which changes, from the bars themselves), then fading. An icon and the
 * change ("+12" on the bowl, "−8" on the heart, "+5" on the bolt), a drop for a kill, two hearts for a mating; the same
 * icons and colours as the one bar set (`bar-set.ts`). A DOM overlay over the view, as the selection box (WebGPU-only
 * rule: nothing drawn in the scene), hidden from screen readers (the bars and the live log say the same in words), so
 * it needs no words in any language: numbers in the reader's own numerals.
 *
 * One tag at a time per animal: changes that come in while its tag is young join it; later ones wait for it to finish.
 * The matching bar in the steering HUD, the selection box and the card pulses in the same colour (`pulse`).
 */

import {ARK_BAR_COLOUR, arkBarIconSvg} from "@/ark-scene/bar-set";
import {arkBarTagBar, arkBarTagDelta, arkBarTagTone, arkMergeBarTags, type ArkBarTag} from "@/lib/ark-bar-feedback";

/** How long a tag is up (ms), and how young it still takes more changes in. */
export const ARK_BAR_TAG_MS = 1200;
const JOIN_MS = 300;
/** How far it rises over its life (px). */
const RISE_PX = 26;
const FONT = `"Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`;

const TONE = {good: ARK_BAR_COLOUR.good, bad: ARK_BAR_COLOUR.bad, kill: "#e0453a", mate: "#ff8fb4"} as const;
const KILL_ICON = `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 3c3.2 4.4 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.8-6.6 6-11z"/></svg>`;
const MATE_ICON = `<svg viewBox="0 0 24 24" width="15" height="13" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 19s-6-3.8-6-8.6A3.4 3.4 0 0 1 8 8.2a3.4 3.4 0 0 1 6 2.2C14 15.2 8 19 8 19z" opacity="0.75"/><path d="M16 17s-6-3.8-6-8.6A3.4 3.4 0 0 1 16 6.2a3.4 3.4 0 0 1 6 2.2C22 13.2 16 17 16 17z"/></svg>`;

/** The pulse on a bar row: `html[data-ark-pulse-<who>~="<bar>"]`, set for a moment (the steered animal's HUD, the selected one's box and card). */
export const ARK_BAR_PULSE_CSS = [
    "@keyframes ark-bar-pulse{0%{filter:none}25%{filter:brightness(1.9) drop-shadow(0 0 4px currentColor)}100%{filter:none}}",
    ...(["fed", "health", "energy"] as const).flatMap((bar) => [
        `html[data-ark-pulse-steer~="${bar}"] :is([data-ark-practice],[data-ark-control-ui]) [data-ark-bar="${bar}"]`,
        `html[data-ark-pulse-pick~="${bar}"] [data-ark-bars="selected"] [data-ark-bar="${bar}"]`
    ]).map((rule) => `${rule}{animation:ark-bar-pulse 900ms ease-out}`),
    // (The card has no fed or energy row: its life bar, with its chance as a heart, pulses for health.)
    `html[data-ark-pulse-pick~="health"] [data-testid="ark-animal-card"] :is([data-testid="ark-card-life-bar"],[data-testid="ark-card-chance"]){animation:ark-bar-pulse 900ms ease-out}`,
    `@media (prefers-reduced-motion:reduce){[data-ark-bar],[data-testid="ark-card-life-bar"],[data-testid="ark-card-chance"]{animation:none!important}}`
].join("");

let pulseCss = false;
const pulseTimers: Partial<Record<"steer" | "pick", number>> = {};
/** Pulse the bars these tags are about: `who` is the steered animal's HUD or the selected one's box and card. */
export function pulseBars(who: "steer" | "pick", tags: readonly ArkBarTag[]) {
    if (typeof document === "undefined") return;
    if (!pulseCss) {
        pulseCss = true;
        const style = document.createElement("style");
        style.dataset.arkBarPulse = "";
        style.textContent = ARK_BAR_PULSE_CSS;
        document.head.appendChild(style);
    }
    const bars = tags.map((tag) => arkBarTagBar(tag.kind)).filter(Boolean).join(" ");
    if (!bars) return;
    const root = document.documentElement;
    const name = `data-ark-pulse-${who}`;
    // (Off and on again, a frame between, so a second pulse plays from its start.)
    root.removeAttribute(name);
    void root.offsetWidth;
    root.setAttribute(name, bars);
    window.clearTimeout(pulseTimers[who]);
    pulseTimers[who] = window.setTimeout(() => root.removeAttribute(name), 950);
}

type Up = {id: string; el: HTMLDivElement; tags: ArkBarTag[]; at: number; next: ArkBarTag[] | null; other: boolean; w: number};

export class ArkBarTags {
    private readonly layer: HTMLDivElement;
    private readonly up = new Map<string, Up>();

    constructor(labels: HTMLElement, private reducedMotion: boolean, private readonly locale: () => string) {
        const layer = document.createElement("div");
        layer.setAttribute("aria-hidden", "true");
        layer.dataset.arkBarTags = "";
        Object.assign(layer.style, {position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden"});
        labels.after(layer);
        this.layer = layer;
    }

    setReducedMotion(reduced: boolean) {
        this.reducedMotion = reduced;
    }

    /** How many tags are up over animals that are neither selected nor steered. */
    othersShowing(): number {
        let n = 0;
        this.up.forEach((one) => {
            if (one.other) n++;
        });
        return n;
    }

    showing(id: string): boolean {
        return this.up.has(id);
    }

    /** Its changes now (`other`: neither selected nor steered, for the cap on those). */
    show(id: string, tags: readonly ArkBarTag[], other: boolean, now = performance.now()) {
        if (!tags.length) return;
        const one = this.up.get(id);
        if (one && now - one.at < JOIN_MS) {
            one.tags = arkMergeBarTags(one.tags, tags);
            this.fill(one.el, one.tags);
            one.w = 0;
            return;
        }
        if (one) {
            one.next = arkMergeBarTags(one.next ?? [], tags);
            return;
        }
        const merged = arkMergeBarTags(tags);
        if (!merged.length) return;
        const el = document.createElement("div");
        el.dataset.arkBarTag = id;
        Object.assign(el.style, {position: "absolute", left: "0", top: "0", display: "flex", alignItems: "center", gap: "7px", padding: "3px 8px", borderRadius: "999px", background: "rgba(12, 16, 14, 0.78)", boxShadow: "0 4px 14px -6px rgba(0,0,0,0.7)", font: `800 12.5px/1 ${FONT}`, whiteSpace: "nowrap", opacity: "0", willChange: "transform, opacity", fontVariantNumeric: "tabular-nums"});
        this.fill(el, merged);
        this.layer.appendChild(el);
        this.up.set(id, {id, el, tags: merged, at: now, next: null, other, w: 0});
    }

    private fill(el: HTMLDivElement, tags: readonly ArkBarTag[]) {
        el.dataset.arkBarTagKinds = tags.map((tag) => tag.kind).join(" ");
        el.replaceChildren(
            ...tags.map((tag) => {
                const part = document.createElement("span");
                Object.assign(part.style, {display: "inline-flex", alignItems: "center", gap: "3px", color: TONE[arkBarTagTone(tag)]});
                const bar = arkBarTagBar(tag.kind);
                part.innerHTML = bar ? arkBarIconSvg(bar, 13) : tag.kind === "kill" ? KILL_ICON : MATE_ICON;
                const text = arkBarTagDelta(tag, this.locale());
                if (text) part.append(text);
                return part;
            })
        );
    }

    /**
     * Each frame: where each animal's tag starts (CSS px in the view, over its head; null: gone or out of sight, the tag
     * waits hidden), its rise and fade by its age; finished ones go, and what waited for them comes up.
     */
    place(at: (id: string) => {x: number; y: number} | null, now = performance.now()) {
        for (const one of Array.from(this.up.values())) {
            const age = now - one.at;
            if (age >= ARK_BAR_TAG_MS) {
                one.el.remove();
                this.up.delete(one.id);
                if (one.next?.length) this.show(one.id, one.next, one.other, now);
                continue;
            }
            const spot = at(one.id);
            if (!spot) {
                one.el.style.opacity = "0";
                continue;
            }
            const t = age / ARK_BAR_TAG_MS;
            const rise = this.reducedMotion ? 0 : RISE_PX * (1 - (1 - t) * (1 - t));
            const fade = t < 0.12 ? t / 0.12 : t > 0.6 ? Math.max(0, (1 - t) / 0.4) : 1;
            // (Measured once a tag's content is set: not a layout read every frame.)
            const w = (one.w ||= one.el.offsetWidth || 40);
            one.el.style.transform = `translate(${(spot.x - w / 2).toFixed(1)}px, ${(spot.y - 22 - rise).toFixed(1)}px)`;
            one.el.style.opacity = fade.toFixed(3);
        }
    }

    dispose() {
        this.layer.remove();
        this.up.clear();
    }
}
