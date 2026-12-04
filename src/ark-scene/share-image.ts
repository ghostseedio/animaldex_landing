/**
 * One share sheet for what the Ark makes (lane LOOK photo mode, shared with GROWTH's clips; coordinator 70, 2026-12-04):
 * a file (a photo's PNG, a clip's video) handed to the device's share sheet where the browser can share files (Web Share
 * level 2: phones, Safari, the iOS app's web view), otherwise saved as a download (a desktop browser).
 *
 * In the apps' web view without file sharing (Android's), or for Save, the app is told instead,
 * `{type: "ark:share-image", ..., prefer}` over the embed's bridge (`webkit.messageHandlers.ark`, `window.AndroidArk`),
 * and the browser download is skipped (a web view does not download a blob). `prefer` is "share" (the app's share sheet;
 * Android saves to the gallery first) or "download" (Save: the app saves to the gallery, no sheet). Apps 3.4 and later
 * take it; an older app ignores the message (its web view never downloaded either).
 *
 * Says what happened, so both lanes count it the same way (counts only, `ark-measure.ts`): "shared", "downloaded", or
 * "cancelled" (the sheet dismissed, or nothing could take it).
 */

export type ShareFileOutcome = "shared" | "downloaded" | "cancelled";

export type ShareFileInput = {
    file: File;
    title: string;
    text?: string;
    /** A link to go with it (the Ark, focused on the animal). */
    url?: string;
};

type ShareNavigator = {
    share?: (data: {files?: File[]; title?: string; text?: string; url?: string}) => Promise<void>;
    canShare?: (data: {files?: File[]}) => boolean;
};

export type BridgeWindow = {
    webkit?: {messageHandlers?: {ark?: {postMessage: (message: unknown) => void}}};
    AndroidArk?: {postMessage: (text: string) => void};
};

/** Whether this browser's share sheet takes a file of this kind (false where there is no share sheet). */
export function canShareFile(nav: ShareNavigator | null | undefined, file: File): boolean {
    try {
        return typeof nav?.share === "function" && typeof nav.canShare === "function" && nav.canShare({files: [file]});
    } catch {
        return false;
    }
}

/** A file name for what is shared: lower case, dashes, no more than 60 characters, with its extension. */
export function shareFileName(base: string, extension: string): string {
    const clean = base
        .toLowerCase()
        .normalize("NFKD")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60)
        .replace(/-+$/g, "");
    return `${clean || "animaldex-ark"}.${extension.replace(/^\./, "")}`;
}

/** The bridge message (exported for the test). */
export function shareImageMessage(input: ShareFileInput, dataUrl: string, prefer: "share" | "download") {
    return {type: "ark:share-image", name: input.file.name, mime: input.file.type, dataUrl, title: input.title, text: input.text ?? null, url: input.url ?? null, prefer};
}

/** Tells the app (true when a bridge took the message). Exported for the test. */
export function tellApp(win: BridgeWindow, input: ShareFileInput, dataUrl: string, prefer: "share" | "download"): boolean {
    const message = shareImageMessage(input, dataUrl, prefer);
    try {
        const ios = win.webkit?.messageHandlers?.ark;
        if (ios && typeof ios.postMessage === "function") {
            ios.postMessage(message);
            return true;
        }
        const android = win.AndroidArk;
        if (android && typeof android.postMessage === "function") {
            android.postMessage(JSON.stringify(message));
            return true;
        }
    } catch {
        // A bridge that throws: the download still goes.
    }
    return false;
}

const readDataUrl = (file: File) =>
    new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
    });

function download(file: File): boolean {
    try {
        const href = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = href;
        link.download = file.name;
        link.rel = "noopener";
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
        // (Some browsers read the link after the click returns.)
        window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
        return true;
    } catch {
        return false;
    }
}

/**
 * Shares a file, or saves it. `prefer: "download"` saves it even where a share sheet exists (a desktop's Save button);
 * a phone's sheet has its own Save Image.
 */
export async function shareFile(input: ShareFileInput, prefer: "share" | "download" = "share"): Promise<ShareFileOutcome> {
    const nav = (typeof navigator !== "undefined" ? navigator : null) as ShareNavigator | null;
    if (prefer === "share" && canShareFile(nav, input.file)) {
        try {
            await nav!.share!({files: [input.file], title: input.title, ...(input.text ? {text: input.url ? `${input.text} ${input.url}` : input.text} : input.url ? {text: input.url} : {})});
            return "shared";
        } catch (error) {
            // Dismissed by the player: nothing more. Anything else (a browser that lists files but refuses this one):
            // saved instead.
            if ((error as {name?: string})?.name === "AbortError") return "cancelled";
        }
    }
    if (typeof window === "undefined") return "cancelled";
    const win = window as unknown as BridgeWindow;
    if (win.webkit?.messageHandlers?.ark || win.AndroidArk) {
        try {
            // The app takes it: no browser download (a web view would not save a blob, or would leave the page for it).
            if (tellApp(win, input, await readDataUrl(input.file), prefer)) return prefer === "download" ? "downloaded" : "shared";
        } catch {
            // (Read failed: the download below.)
        }
    }
    return download(input.file) ? "downloaded" : "cancelled";
}
