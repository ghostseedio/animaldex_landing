"use client";

import {useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {INSTAGRAM_IMPORT_PATH, type ExternalImportConnectionRow} from "@/lib/instagram-import";
import {APP_IMPORT_WORDS_EN, importConnectionStatus, type AppImportWords} from "@/lib/app-import-words";

/** `words` is the locale's `appImport` through `appImportWords`; English when the row is not given any. */
export default function InstagramSettingsRow({localePrefix, words = APP_IMPORT_WORDS_EN}: {localePrefix: string; words?: AppImportWords}) {
    const [label, setLabel] = useState(words.statusChecking);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const response = await fetch("/api/app/import", {cache: "no-store"});
                const payload = await response.json() as {connection?: ExternalImportConnectionRow | null};
                if (!active) return;
                setLabel(importConnectionStatus(payload.connection ?? null, words));
            } catch {
                if (!active) return;
                setLabel(words.statusNotConnected);
            }
        })();
        return () => {
            active = false;
        };
        // The words only name the row; the check runs once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <Link href={`${localePrefix}${INSTAGRAM_IMPORT_PATH}`} className="flex items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-white/[0.04]">
            <span>
                <span className="block text-sm font-bold text-white">Instagram</span>
                <span className="block text-xs text-white/40">{words.settingsRowNote}</span>
            </span>
            <span className="shrink-0 text-xs font-bold text-primary-200">{label}</span>
        </Link>
    );
}
