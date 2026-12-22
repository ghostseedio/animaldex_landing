/**
 * What covers the page's top in an app (CSS px): the phone's safe area (its notch) and the app's own bar (`?insetTop=`,
 * `--ark-inset-top`), added up as the page's own styles add them. Measured once for a width: a turn of the phone is another.
 */
let measured: {width: number; bar: string; px: number} | null = null;

export function topCover(): number {
    const bar = getComputedStyle(document.documentElement).getPropertyValue("--ark-inset-top");
    if (measured && measured.width === window.innerWidth && measured.bar === bar) return measured.px;
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:0;height:calc(env(safe-area-inset-top,0px) + var(--ark-inset-top,0px))";
    document.body.appendChild(probe);
    const px = probe.getBoundingClientRect().height || Number.parseFloat(bar) || 0;
    probe.remove();
    measured = {width: window.innerWidth, bar, px};
    return px;
}
