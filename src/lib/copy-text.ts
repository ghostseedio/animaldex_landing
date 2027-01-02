/** Puts text on the clipboard; false when the browser refused both ways, so nothing says "Copied" that was not. */
export async function copyText(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        // An older browser, or a page without the right: the way from before.
    }
    const field = document.createElement("textarea");
    const focused = document.activeElement;
    field.value = text;
    field.readOnly = true;
    field.style.cssText = "position:fixed;top:0;opacity:0";
    document.body.appendChild(field);
    field.select();
    let copied = false;
    try {
        copied = document.execCommand("copy");
    } catch {
        // Neither way.
    }
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({preventScroll: true});
    return copied;
}
