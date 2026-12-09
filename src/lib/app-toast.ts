/**
 * One small toast for the signed-in app (C34-LEVELS: "+5 XP · Read its lesson", "It leaves the Ark on Dec 16."): any
 * client code asks with `showAppToast`, `AppToastHost` (mounted once in the app shell) shows it for two seconds at the top.
 */

export type AppToastMessage = {
    /** The lime lead ("+5 XP"), then the white words. */
    lead?: string | null;
    text: string;
};

export const APP_TOAST_EVENT = "animaldex:toast";
export const APP_TOAST_MS = 2000;

export function showAppToast(toast: AppToastMessage): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<AppToastMessage>(APP_TOAST_EVENT, {detail: toast}));
}
