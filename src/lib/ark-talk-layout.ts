/**
 * Where an Ark animal's chat sits (owner 2026-12-15: ONE chat presentation on /ark). A wide window docks it on the right
 * and the Ark's world narrows by the dock's width; a narrow one (a phone) lays it over the screen. The same panel, the
 * same place in the page's tree and the same chat inside it either way: only its classes change, so the chat is not
 * remounted by a resize and the Ark's scene is never touched. No server imports: the panel, the host and the tests share it.
 */

/** From this window width (px) the chat docks beside the Ark; below it, it lies over the screen. */
export const ARK_TALK_DOCK_MIN_WIDTH = 1024;

/** The CSS variable the dock sets on the page: the Ark's world is `calc(100% - var(--ark-talk-dock, 0px))` wide. */
export const ARK_TALK_DOCK_VAR = "--ark-talk-dock";

export type ArkTalkPresentation = "dock" | "overlay";

export function arkTalkPresentation(viewportWidth: number): ArkTalkPresentation {
    return viewportWidth >= ARK_TALK_DOCK_MIN_WIDTH ? "dock" : "overlay";
}

/** The dock's width: kept in this browser, between these bounds. */
export const ARK_TALK_DOCK_WIDTH = {key: "animaldex:ark-talk-width", initial: 420, min: 340, max: 640} as const;

export function clampArkTalkDockWidth(width: number): number {
    return Math.round(Math.min(ARK_TALK_DOCK_WIDTH.max, Math.max(ARK_TALK_DOCK_WIDTH.min, width)));
}
