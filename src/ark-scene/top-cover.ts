/**
 * What covers the page's top in an app (CSS px): the phone's safe area (its notch) and the app's own bar (`?insetTop=`,
 * `--ark-inset-top`), added up as the page's own styles add them. Read anew each time, never remembered: a page loaded
 * ahead is in no window yet and has no safe area, which only comes with the moment it is shown.
 */
let probe: HTMLElement | null = null;

export function topCover(): number {
    if (!probe?.isConnected) {
        probe = document.createElement("div");
        probe.setAttribute("aria-hidden", "true");
        probe.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:0;height:calc(env(safe-area-inset-top,0px) + var(--ark-inset-top,0px))";
        document.body.appendChild(probe);
    }
    return probe.getBoundingClientRect().height;
}
