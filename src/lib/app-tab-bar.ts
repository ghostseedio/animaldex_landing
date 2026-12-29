/**
 * The phone tab bar's rules (3.4 round 3, R15; D1 order Discover · Talk · Capture · Collection · Profile), pure so
 * they are tested: which tab a page belongs to, where the bar stays away, and what counts as the keyboard being up.
 */

export type AppTab = "discover" | "talk" | "collection" | "profile";

/** The tab a page sits under (the address without its language prefix); null for one under none (Capture, the Ark). */
export function appTabFor(path: string): AppTab | null {
    if (path === "/app" || path === "/app/explore" || path.startsWith("/p/")) return "discover";
    if (path === "/app/companions" || path.startsWith("/app/companions/")) return "talk";
    if (path === "/app/collection" || path.startsWith("/app/collection/") || path.startsWith("/app/capture/")) return "collection";
    // What lived in the side menu lives under Profile now (R8): Messages, notifications, Missions, settings.
    if (["/app/profile", "/app/settings", "/app/messages", "/app/notifications", "/app/missions", "/app/season", "/app/credits", "/app/billing"]
        .some((root) => path === root || path.startsWith(`${root}/`))) return "profile";
    return null;
}

/**
 * Screens that are a composer or a camera of their own, where the bar would sit on their controls: the scanner and
 * its review (/app/capture), a direct-message thread, a group chat. Talk is not one: its bar shows on arrival and
 * goes while its composer has the keyboard (contract notes, round 2).
 */
export function tabBarHiddenOn(path: string): boolean {
    if (path === "/app/capture") return true;
    if (/^\/app\/messages\/[^/]+/.test(path)) return true;
    if (path.startsWith("/app/companions/group")) return true;
    return false;
}

const TEXT_INPUT_TYPES = new Set(["", "text", "search", "email", "url", "tel", "password", "number"]);

/** Whether focus on this element puts a phone's keyboard up (a text field, a text area, an editable block). */
export function isTextEntry(element: {tagName?: string; type?: string; isContentEditable?: boolean; readOnly?: boolean} | null | undefined): boolean {
    if (!element) return false;
    if (element.isContentEditable) return true;
    const tag = (element.tagName ?? "").toUpperCase();
    if (tag === "TEXTAREA") return !element.readOnly;
    if (tag === "INPUT") return !element.readOnly && TEXT_INPUT_TYPES.has((element.type ?? "").toLowerCase());
    return false;
}
