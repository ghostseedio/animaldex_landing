/**
 * REFOCUS (owner 2026-12-20): "there needs to be a way to refocus on the current animal, as sometimes the camera can shift
 * focus (itself, or by hand) and the animal is no longer in view."
 *
 * A small chip over the view, "Back to {name}" with the animal's icon and an arrow turned toward it, shown only while the
 * animal the viewer is with (the animal of the chat that is open; else the one being steered) is out of the picture, behind
 * the camera, or too far off to see (a few pixels tall). One tap flies the camera back, as a tap on the animal does.
 * No chat open: no chip (owner 2026-12-21: it lingered on the last animal selected or followed). The reader choosing another
 * animal while a chat is open puts it away too (`lib/ark-refocus.ts`).
 *
 * Never permanent: it waits for the animal to have been away a moment (a flight toward it, the opening, a drag that comes
 * back are not "away"), and goes as soon as it is back in sight. Drawn as a page element over the canvas (no GPU work),
 * under the page's top controls and clear of the foot, where the card, the chat's bar and the guide bar are. The scene
 * checks a few times a second; between checks nothing is touched.
 */

import {refocusFace, type RefocusBusy} from "@/lib/ark-refocus";

export type RefocusTarget = {id: string; name: string; icon: string | null; /** In the scene now (false: not yet, the other island's before the town has joined). */ placed?: boolean};
/**
 * Where the animal is against the view: in sight, tiny, and which way (radians on the screen, 0 right, +π/2 down).
 * `hiddenAsleep`: placed but not drawn and asleep (a den, a burrow, a building): nothing to see where it is.
 */
export type RefocusView = {inView: boolean; far: boolean; angle: number; hiddenAsleep?: boolean};
export type RefocusHooks = {
    /** The animal to bring the camera back to, or null (none). */
    target: () => RefocusTarget | null;
    view: (id: string) => RefocusView | null;
    /**
     * The camera is busy (`lib/ark-refocus.ts`): "hide" (the opening, a replay, a flight or the director's cuts with no chat
     * open) offers nothing; "keep" (those, with a chat open) leaves the chip as it is; null looks at where the animal is.
     */
    busy: () => RefocusBusy;
    /** What the animal is doing, in the page's words ("Asleep"), for a chip that says where it is instead of pointing. */
    where: () => string | null;
    /** How far the page's controls reach down over the top of the view (CSS px). */
    top: () => number;
    go: (id: string) => void;
};

const STYLE_ID = "ark-refocus-style";
const CSS = `
.ark-rf-layer{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:5}
.ark-rf{position:absolute;left:50%;top:10px;display:flex;align-items:center;gap:8px;max-width:min(82vw,340px);height:40px;padding:0 14px 0 6px;border:1px solid rgba(200,250,99,.55);border-radius:999px;background:rgba(10,14,20,.88);-webkit-backdrop-filter:blur(10px) saturate(1.2);backdrop-filter:blur(10px) saturate(1.2);color:#fff;font:700 14px/1 var(--font-sans,ui-sans-serif,system-ui,sans-serif);box-shadow:0 8px 24px rgba(0,0,0,.4);pointer-events:auto;cursor:pointer;opacity:0;visibility:hidden;transform:translate(-50%,-8px);transition:opacity 200ms ease,transform 240ms cubic-bezier(.2,1.2,.4,1),visibility 0s linear 240ms;-webkit-tap-highlight-color:transparent}
.ark-rf[data-on="1"]{opacity:1;visibility:visible;transform:translate(-50%,0);transition:opacity 200ms ease,transform 240ms cubic-bezier(.2,1.2,.4,1),visibility 0s}
.ark-rf:active{transform:translate(-50%,0) scale(.97)}
.ark-rf:focus-visible{outline:2px solid #c8fa63;outline-offset:2px}
.ark-rf-icon{flex:none;width:28px;height:28px;border-radius:999px;background:rgba(255,255,255,.1);object-fit:contain;padding:1px}
.ark-rf-text{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ark-rf-arrow{flex:none;width:18px;height:18px;color:#c8fa63;transition:transform 180ms ease}
.ark-rf-layer[data-still="1"] .ark-rf,.ark-rf-layer[data-still="1"] .ark-rf-arrow{transition:opacity 150ms ease,visibility 0s}
`;

/** Away this long (s) before the chip is offered: a flight's middle, a drag that returns, a first frame are not "away". */
const AWAY_AFTER = 0.9;
/** In sight this long (s) before it goes. */
const BACK_AFTER = 0.25;
/** The scene is asked this often (s). */
const EVERY = 0.15;

export class RefocusChip {
    private readonly layer: HTMLDivElement;
    private readonly button: HTMLButtonElement;
    private readonly icon: HTMLImageElement;
    private readonly text: HTMLSpanElement;
    private readonly arrow: SVGSVGElement;
    private template: string | null = null;
    private shownId: string | null = null;
    private shownText = "";
    private shownIcon = "";
    private awaySince = NaN;
    private backSince = NaN;
    private on = false;
    private lastCheck = -Infinity;
    private angleShown = NaN;

    constructor(host: HTMLElement, private readonly hooks: RefocusHooks, reducedMotion: boolean) {
        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement("style");
            style.id = STYLE_ID;
            style.textContent = CSS;
            document.head.append(style);
        }
        this.layer = document.createElement("div");
        this.layer.className = "ark-rf-layer";
        this.layer.dataset.testid = "ark-refocus-layer";
        this.setReducedMotion(reducedMotion);
        this.button = document.createElement("button");
        this.button.type = "button";
        this.button.className = "ark-rf";
        this.button.dataset.on = "0";
        this.button.dataset.testid = "ark-refocus";
        this.button.tabIndex = -1;
        this.button.setAttribute("aria-hidden", "true");
        // (A touch on the chip is the chip's, never the world's: no orbit starts under it.)
        for (const type of ["pointerdown", "touchstart", "mousedown", "wheel"]) this.button.addEventListener(type, (event) => event.stopPropagation(), {passive: true});
        this.button.addEventListener("click", (event) => {
            event.stopPropagation();
            const id = this.shownId;
            if (id) this.hooks.go(id);
        });
        this.arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        this.arrow.setAttribute("viewBox", "0 0 20 20");
        this.arrow.setAttribute("fill", "none");
        this.arrow.setAttribute("stroke", "currentColor");
        this.arrow.setAttribute("stroke-width", "2.4");
        this.arrow.setAttribute("stroke-linecap", "round");
        this.arrow.setAttribute("stroke-linejoin", "round");
        this.arrow.setAttribute("aria-hidden", "true");
        this.arrow.classList.add("ark-rf-arrow");
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        // (Points right; turned by the angle.)
        path.setAttribute("d", "M3.5 10h12M10.5 4.5L16 10l-5.5 5.5");
        this.arrow.append(path);
        this.icon = document.createElement("img");
        this.icon.className = "ark-rf-icon";
        this.icon.alt = "";
        this.icon.decoding = "async";
        this.icon.style.display = "none";
        this.text = document.createElement("span");
        this.text.className = "ark-rf-text";
        this.button.append(this.arrow, this.icon, this.text);
        this.layer.append(this.button);
        host.append(this.layer);
    }

    setReducedMotion(reduced: boolean) {
        this.layer.dataset.still = reduced ? "1" : "0";
    }

    /** The page's words ("Back to {name}"): until it says them nothing is offered (the apps' embed shows no English-only chip). */
    setLabel(template: string | null) {
        this.template = template && template.trim() ? template : null;
        if (!this.template) this.hide();
    }

    private hide() {
        this.awaySince = NaN;
        this.backSince = NaN;
        if (!this.on) return;
        this.on = false;
        this.button.dataset.on = "0";
        this.button.tabIndex = -1;
        this.button.setAttribute("aria-hidden", "true");
    }

    private faceOf(target: RefocusTarget, view: RefocusView) {
        return refocusFace({template: this.template ?? "", name: target.name, where: this.hooks.where(), hiddenAsleep: view.hiddenAsleep === true, placed: target.placed !== false});
    }

    private show(target: RefocusTarget, view: RefocusView) {
        const face = this.faceOf(target, view);
        const text = face.text;
        this.arrow.style.display = face.arrow ? "" : "none";
        if (text !== this.shownText) {
            this.text.textContent = text;
            this.button.setAttribute("aria-label", text);
            this.shownText = text;
        }
        const icon = target.icon ?? "";
        if (icon !== this.shownIcon) {
            if (icon) this.icon.src = icon;
            else this.icon.removeAttribute("src");
            this.icon.style.display = icon ? "" : "none";
            this.shownIcon = icon;
        }
        this.shownId = target.id;
        if (this.on) return;
        this.on = true;
        this.button.dataset.on = "1";
        this.button.tabIndex = 0;
        this.button.removeAttribute("aria-hidden");
    }

    /** Each frame (it checks a few times a second): `now` in seconds. */
    step(now: number) {
        if (now - this.lastCheck < EVERY) return;
        this.lastCheck = now;
        const target = this.template ? this.hooks.target() : null;
        if (!target) {
            this.hide();
            return;
        }
        const busy = this.hooks.busy();
        if (busy === "hide") {
            this.hide();
            return;
        }
        // (With a chat open a flight or the director's cut only holds the chip as it is: no "away" clock runs, none is reset.)
        if (busy === "keep") return;
        const view = this.hooks.view(target.id);
        if (!view) {
            this.hide();
            return;
        }
        // (Shown already: its words follow the animal, what it is doing and whether it is placed.)
        if (this.on && (this.shownId !== target.id || this.shownText !== this.faceOf(target, view).text)) this.show(target, view);
        if (view.inView && !view.far) {
            this.awaySince = NaN;
            if (!this.on) return;
            if (Number.isNaN(this.backSince)) this.backSince = now;
            if (now - this.backSince >= BACK_AFTER) this.hide();
            return;
        }
        this.backSince = NaN;
        if (Number.isNaN(this.awaySince)) this.awaySince = now;
        if (!this.on && now - this.awaySince < AWAY_AFTER) return;
        const top = Math.max(0, Math.round(this.hooks.top())) + 10;
        this.button.style.top = `${top}px`;
        this.show(target, view);
        // (Turned toward it, in steps of a few degrees so the arrow does not tremble with the camera.)
        const degrees = Math.round((view.angle * 180) / Math.PI / 5) * 5;
        if (degrees !== this.angleShown) {
            this.angleShown = degrees;
            this.arrow.style.transform = `rotate(${degrees}deg)`;
        }
    }

    /** Whether the chip is up now (for tests and the development hook). */
    shown(): boolean {
        return this.on;
    }

    dispose() {
        this.layer.remove();
    }
}
