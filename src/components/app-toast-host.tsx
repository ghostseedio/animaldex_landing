"use client";

import {useEffect, useRef, useState} from "react";
import {APP_TOAST_EVENT, APP_TOAST_MS, type AppToastMessage} from "@/lib/app-toast";

/**
 * The app's one toast (`lib/app-toast.ts`): a glass capsule at the top, a lime lead ("+5 XP") and white words, two seconds.
 * Mounted once in the app shell; polite for screen readers; no motion with Reduce Motion.
 */
export default function AppToastHost() {
    const [toast, setToast] = useState<AppToastMessage | null>(null);
    const timer = useRef<number | null>(null);
    useEffect(() => {
        const show = (event: Event) => {
            const detail = (event as CustomEvent<AppToastMessage>).detail;
            if (!detail?.text) return;
            setToast(detail);
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setToast(null), APP_TOAST_MS);
        };
        window.addEventListener(APP_TOAST_EVENT, show);
        return () => {
            window.removeEventListener(APP_TOAST_EVENT, show);
            if (timer.current !== null) window.clearTimeout(timer.current);
        };
    }, []);
    return (
        <div className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top,0px))] z-[95] flex justify-center px-4" role="status" aria-live="polite" data-testid="app-toast-host">
            {toast ? (
                <span key={`${toast.lead ?? ""}${toast.text}`} className="inline-flex max-w-full items-center gap-2 rounded-full bg-black/55 px-4 py-2 text-[13px] font-semibold leading-5 text-white ring-1 ring-white/15 backdrop-blur-xl" data-testid="app-toast">
                    {toast.lead ? <span className="shrink-0 font-black text-primary-400">{toast.lead}</span> : null}
                    <span className="min-w-0 truncate">{toast.text}</span>
                </span>
            ) : null}
        </div>
    );
}
