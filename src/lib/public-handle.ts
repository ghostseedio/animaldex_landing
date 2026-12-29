/**
 * A username as it stands in an address: `/u/{name}`, `/u/{name}/ark`, "Brought by @{name}".
 *
 * The rule is the apps' own (iOS `ProfileEditorSupport.validateUsernameFormat`, Android `ProfileEditorScreen`): letters and
 * digits of any script, "_" and "."; "-" as well, which older names may hold. Until 29 December 2026 the site wanted a-z and
 * 0-9 at both ends and thirty signs at most, so "josé", "leo." and "leo_" had no page here though the apps let them have the
 * name. A name of full stops alone has no address: a browser reads "/u/." as "/u/".
 */
const PUBLIC_HANDLE = /^(?!\.+$)[\p{L}\p{M}\p{N}._\u200c\u200d-]{1,100}$/u;

/** Whether a name can have a page. Without its "@". */
export function isPublicHandle(name: string): boolean {
    return PUBLIC_HANDLE.test(name);
}

/** The name an address asks for, as the database holds it: decoded (Next hands a page "jos%C3%A9"), without "@", in small letters. */
export function normalizePublicHandle(value: string): string | null {
    let name = value;
    try {
        name = decodeURIComponent(value);
    } catch {
        return null;
    }
    name = name.trim().replace(/^@+/, "").toLowerCase();
    return isPublicHandle(name) ? name : null;
}
