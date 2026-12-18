"use client";

import {useEffect} from "react";
import {useParams} from "next/navigation";

/**
 * What a page shows when it throws while drawing, in place of the framework's "Application error: a client-side exception has
 * occurred" (which also takes the header and footer with it): a plain note, a way to try again, and a way out. The words are
 * here, not in the locale files, because this is the screen for when things did not load; the site has two languages.
 */
const WORDS = {
    en: {title: "Something went wrong", body: "This page hit a problem. Try again, or go back to the start.", again: "Try again", home: "Go home"},
    id: {title: "Terjadi kesalahan", body: "Halaman ini mengalami masalah. Coba lagi, atau kembali ke awal.", again: "Coba lagi", home: "Ke beranda"}
} as const;

export default function RouteError({error, reset, area}: {error: Error & {digest?: string}; reset: () => void; area: string}) {
    const params = useParams();
    const raw = params?.locale;
    const locale = (Array.isArray(raw) ? raw[0] : raw) === "id" ? "id" : "en";
    const words = WORDS[locale];
    useEffect(() => {
        console.error(`[${area}] this page failed to draw`, error);
    }, [error, area]);
    return (
        <div className="mx-auto flex min-h-[50dvh] w-full max-w-md flex-col items-start justify-center gap-4 px-4 py-10" role="alert" data-testid="route-error">
            <h2 className="font-display text-xl font-bold leading-7 text-white">{words.title}</h2>
            <p className="text-[15px] leading-6 text-ink-300">{words.body}</p>
            <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={reset} className="inline-flex min-h-11 items-center rounded-pill bg-primary-400 px-5 text-[13px] font-black text-black transition-colors hover:bg-primary-300 active:bg-primary-500">
                    {words.again}
                </button>
                {/* A plain link (a full page load) on purpose: it clears whatever state the failed page was holding. */}
                <a href={locale === "id" ? "/id" : "/"} className="inline-flex min-h-11 items-center rounded-pill border border-line-100 px-5 text-[13px] font-bold text-ink-100 hover:border-primary-400">
                    {words.home}
                </a>
            </div>
        </div>
    );
}
