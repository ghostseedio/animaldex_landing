"use client";

import {useEffect, useState, type ReactNode} from "react";
import {useParams} from "next/navigation";
import {useAppHomeWords} from "@/lib/app-home-words-context";
import {detectUserTextLanguage, foreignLanguage, knownUserTextLanguage} from "@/lib/user-text-language";

/** This session's translations of people's words, per post and language (owner 12-09: remembered per post). */
const STORAGE_PREFIX = "animaldex:user-text-translation:";

function rememberedTranslation(memoKey: string): string | null {
    try {
        return window.sessionStorage.getItem(STORAGE_PREFIX + memoKey);
    } catch {
        return null;
    }
}

function rememberTranslation(memoKey: string, text: string) {
    try {
        window.sessionStorage.setItem(STORAGE_PREFIX + memoKey, text);
    } catch {
        // Private mode or full storage: this page view still has it.
    }
}

/** A short stable fingerprint of the words, so an edited post is not shown an old translation. */
function fingerprint(text: string): string {
    let hash = 5381;
    for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
    return `${text.length}.${hash.toString(36)}`;
}

/**
 * A person's own words (a written Trial). When the browser finds they are in another language than the app's, a
 * small "Translate" sits under them; tapping it shows the translation with "Show original". Same language, short or
 * unsure text: shown as written, no button. Port of iOS / Android `TranslatedUserText`.
 */
export default function TranslatedUserText({
    contentKey,
    text,
    locale: localeProp,
    children,
    tone = "dark"
}: {
    contentKey: string;
    text: string;
    locale?: string;
    children: (shown: string) => ReactNode;
    tone?: "dark" | "light";
}) {
    const words = useAppHomeWords();
    const routeLocale = useParams<{locale?: string}>()?.locale;
    const locale = (localeProp ?? routeLocale ?? "en").toLowerCase();
    const [source, setSource] = useState<string | null>(() => foreignLanguage(knownUserTextLanguage(text), locale));
    const memoKey = `${locale}#${contentKey}#${fingerprint(text.trim())}`;
    const [translation, setTranslation] = useState<string | null>(null);
    const [showOriginal, setShowOriginal] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void detectUserTextLanguage(text).then((code) => {
            if (!cancelled) setSource(foreignLanguage(code, locale));
        });
        return () => {
            cancelled = true;
        };
    }, [text, locale]);

    useEffect(() => {
        setTranslation(rememberedTranslation(memoKey));
        setShowOriginal(false);
        setFailed(false);
    }, [memoKey]);

    if (!source) return <>{children(text)}</>;

    async function translate() {
        if (busy) return;
        setFailed(false);
        setBusy(true);
        try {
            const response = await fetch("/api/app/translate-user-text", {
                method: "POST",
                headers: {"Content-Type": "application/json", Accept: "application/json"},
                body: JSON.stringify({text, key: contentKey, locale})
            });
            const payload = await response.json().catch(() => ({})) as {text?: string};
            const translated = response.ok && typeof payload.text === "string" ? payload.text.trim() : "";
            if (!translated || translated === text.trim()) {
                setFailed(true);
                return;
            }
            rememberTranslation(memoKey, translated);
            setTranslation(translated);
            setShowOriginal(false);
        } catch {
            setFailed(true);
        } finally {
            setBusy(false);
        }
    }

    const shown = translation && !showOriginal ? translation : text;
    const chip = tone === "dark"
        ? "bg-white/10 text-white/80 ring-1 ring-white/15 hover:bg-white/20"
        : "bg-slate-900/5 text-slate-600 ring-1 ring-slate-900/10 hover:bg-slate-900/10";
    return (
        <>
            {children(shown)}
            <span className="flex flex-wrap items-center gap-2 pt-1">
                <button
                    type="button"
                    data-testid={translation ? "content-show-original" : "content-translate"}
                    disabled={busy}
                    onClick={translation ? () => setShowOriginal((value) => !value) : translate}
                    className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[0.68rem] font-semibold transition disabled:opacity-60 ${chip}`}
                >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="12" cy="12" r="9" />
                        <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
                    </svg>
                    {busy ? words.translating : translation ? (showOriginal ? words.translate : words.showOriginal) : words.translate}
                </button>
                {failed ? <span role="status" className="text-[0.68rem] text-orange-300">{words.translationUnavailable}</span> : null}
            </span>
        </>
    );
}
