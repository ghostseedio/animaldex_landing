"use client";

import {useRouter} from "next/navigation";
import type {MouseEvent} from "react";

/**
 * The click handler for a long list of plain `<a>`s. A <Link> for each of 640 places or 800 animals would cost the
 * browser more work than the rest of the page; with one handler on the block around them, a click still stays inside the
 * app and shows the same progress bar (navigation-progress.tsx) as every other link.
 */
export function usePlainLinks() {
    const router = useRouter();

    return (event: MouseEvent<HTMLElement>) => {
        const path = (event.target as Element).closest("a")?.getAttribute("href");
        const opensElsewhere = event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
        if (!path?.startsWith("/") || opensElsewhere || event.defaultPrevented) return;
        event.preventDefault();
        window.dispatchEvent(new Event("animaldex:navigation-start"));
        router.push(path);
    };
}
