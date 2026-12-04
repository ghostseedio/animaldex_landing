/**
 * The steering card's room on the page, shared by live steering (`hud.ts`) and practice (`practice-panel.tsx`): the card
 * sits under the page's left stack (Watch, Clip, a hunt's line: the Watch button's column) wherever that ends, and the
 * live log (the "happening now" lines, `live/log-view.ts`) is put away while an animal is steered.
 *
 * PC-FEEL, the owner (coordinator 70, 2026-12-05): "the steering card overlaps a pill label" (a jackdaw steered on a flat
 * roof, in practice: its card over the Clip button and the log's lines, only "…odile" of one showing). Practice's card had
 * none of live's placing, and neither kept off the log, which a selected animal's sheet lifts to the card's height. The
 * log's lines are "show me" buttons: a tap took the camera away from the animal being steered.
 */

/** The card's least top (px in the HUD): `top-28`, as before, where nothing is over the left. */
export const PANEL_TOP_PX = 112;
/** Its gap under the stack (px). */
export const PANEL_GAP_PX = 8;

/**
 * The card's top (px from the HUD's top): under the lowest of the left stack's shown items (`items`, page rects), else
 * `PANEL_TOP_PX`. A hidden item (no size) is not counted.
 */
export function panelTop(root: Pick<DOMRect, "top">, items: readonly Pick<DOMRect, "bottom" | "width" | "height">[]): number {
    let bottom = -Infinity;
    for (const r of items) if (r.width > 0 && r.height > 0) bottom = Math.max(bottom, r.bottom);
    return Number.isFinite(bottom) ? Math.max(PANEL_TOP_PX, Math.round(bottom - root.top + PANEL_GAP_PX)) : PANEL_TOP_PX;
}

/** The card's top (px) in `root` (the HUD's box) under the page's left stack, found by its Watch button. */
export function stackClearTop(root: HTMLElement): number {
    const stack = root.ownerDocument.querySelector<HTMLElement>("[data-testid='ark-watch']")?.parentElement ?? null;
    return panelTop(root.getBoundingClientRect(), stack ? Array.from(stack.children, (c) => c.getBoundingClientRect()) : []);
}

/** Who has the live log put away (live's HUD, practice): it comes back when the last lets go. */
const holders = new Set<object>();

/** The live log put away while `holder` steers (`on`), back when no one does. */
export function holdLiveLog(doc: Document, holder: object, on: boolean): void {
    if (on) holders.add(holder);
    else holders.delete(holder);
    const hidden = holders.size > 0;
    for (const log of Array.from(doc.querySelectorAll<HTMLElement>("[data-ark-live='log']"))) {
        log.style.visibility = hidden ? "hidden" : "";
        if (hidden) log.dataset.arkLiveSteering = "";
        else delete log.dataset.arkLiveSteering;
    }
}

/**
 * The page's toolbar items under the steering top row (its label, Stop, Lines), put away while it is there (coordinator 70,
 * 12-05: "check the Lines button is visible in live steering after LOOK's phone chrome pass"): on a phone the row stood on
 * the compacted toolbar (the islands, Lighter, sound, photo, who is aboard), on a desktop over its last buttons. Found as
 * the overlay grid's items (the Watch stack's grid) the row's box meets; back as they were when steering ends.
 */
const tucked = new Map<object, Set<HTMLElement>>();

export function tuckUnderRow(row: HTMLElement | null, holder: object, on: boolean): void {
    const mine = tucked.get(holder) ?? new Set<HTMLElement>();
    const stack = row?.ownerDocument.querySelector<HTMLElement>("[data-testid='ark-watch']")?.parentElement ?? null;
    const grid = stack?.parentElement ?? null;
    const want = new Set<HTMLElement>();
    if (on && row && grid) {
        const r = row.getBoundingClientRect();
        for (const child of Array.from(grid.children) as HTMLElement[]) {
            if (child === stack) continue;
            const c = child.getBoundingClientRect();
            if (c.width > 0 && c.height > 0 && c.left < r.right && c.right > r.left && c.top < r.bottom && c.bottom > r.top) want.add(child);
        }
    }
    // (Once tucked, kept until steering ends: its box no longer tells, hidden in place.)
    for (const el of Array.from(mine)) if (on) want.add(el);
    for (const el of Array.from(mine)) if (!want.has(el)) el.style.visibility = "";
    for (const el of Array.from(want)) el.style.visibility = "hidden";
    if (want.size) tucked.set(holder, want);
    else tucked.delete(holder);
}
