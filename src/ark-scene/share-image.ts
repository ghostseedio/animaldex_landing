/**
 * One share sheet for what the Ark makes (lane LOOK photo mode, shared with GROWTH's clips; coordinator 70, 2026-12-04):
 * a file (a photo's PNG, a clip's video) handed to the device's share sheet where the browser can share files (Web Share
 * level 2: phones, Safari, the iOS app's web view), otherwise saved as a download (a desktop browser).
 *
 * In the apps' web view without file sharing (Android's), the app is also told, `{type: "ark:share-image", ...}` over the
 * embed's bridge (`webkit.messageHandlers.ark`, `window.AndroidArk`), for when the apps take it (they do not yet: the
 * download is still tried).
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

type BridgeWindow = {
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

function tellApp(win: BridgeWindow, input: ShareFileInput, dataUrl: string): boolean {
    const message = {type: "ark:share-image", name: input.file.name, mime: input.file.type, dataUrl, title: input.title, text: input.text ?? null, url: input.url ?? null};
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
            tellApp(win, input, await readDataUrl(input.file));
        } catch {
            // (Read failed: the download below.)
        }
    }
    return download(input.file) ? "downloaded" : "cancelled";
}
