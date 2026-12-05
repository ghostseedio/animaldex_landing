/**
 * The steering card's room on the page, shared by live steering (`hud.ts`) and practice (`practice-panel.tsx`): the card
 * sits under the page's left stack (Watch, Clip, a hunt's line: the Watch button's column) wherever that ends. The live
 * log stays (the owner, 12-05: "why do the logs disappear when I'm steering, they should still show"); a tap on one of
 * its lines selects that animal, which ends the steering (`ARK_STEER_AWAY_EVENT`).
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

/**
 * The owner (coordinator 70, 2026-12-05): "before, I just clicked another animal and it automatically switched". Another
 * animal chosen while one is steered (a tap in the world, the page's list, the live log, a card's Eats or Eaten by) ends
 * the steering as Stop does (live: its kept pose) and that animal is selected: the scene says so with this event, its
 * detail the animal chosen; live's session (`scene-live.ts`) and practice (`practice-panel.tsx`) stop on it.
 */
export const ARK_STEER_AWAY_EVENT = "ark:steer-away";

/** The scene's word that `chosen` was chosen while another animal was steered. */
export function steerAway(win: Pick<Window, "dispatchEvent">, chosen: string): void {
    win.dispatchEvent(new CustomEvent(ARK_STEER_AWAY_EVENT, {detail: chosen}));
}
