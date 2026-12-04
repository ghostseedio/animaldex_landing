"use client";

import {useEffect} from "react";
import {usePathname} from "next/navigation";
import {hasSupabaseSessionCookie} from "@/lib/analytics-bot-gate";
import {appLocaleMark, appLocaleWrite} from "@/lib/app-locale-sync";

const MARK = "animaldex.app-locale";

/**
 * A signed-in reader's language to their profile (`lib/app-locale-sync.ts`): on every page of a locale route, once
 * per change (a sign-in, a language switch, `?lang=` on the Ark). Nothing for a visitor who is not signed in: the
 * Supabase client loads only when there is a session cookie. Fails quietly (an older database without the RPC, offline).
 */
export default function AppLocaleSync({locale}: {locale: string}) {
    // (Looked at again on every navigation: a sign-in through the account pages lands on another page. Without a
    // session cookie, or with the same language as last written, it does nothing.)
    const pathname = usePathname();
    useEffect(() => {
        let stopped = false;
        const write = async () => {
            if (typeof document === "undefined" || !hasSupabaseSessionCookie(document.cookie)) return;
            const {createSupabaseBrowserClient} = await import("@/lib/supabase/client");
            const supabase = createSupabaseBrowserClient();
            if (!supabase) return;
            const {data} = await supabase.auth.getSession();
            const user = data.session?.user.id;
            if (stopped || !user) return;
            const wanted = appLocaleWrite(locale, window.location.search);
            const key = `${MARK}:${user}`;
            try {
                if (window.localStorage.getItem(key) === appLocaleMark(wanted)) return;
            } catch {
                // (No storage: write every time; the RPC changes nothing when it is the same.)
            }
            const {error} = await supabase.rpc("set_my_app_locale", {p_locale: wanted.locale, p_if_unset: wanted.ifUnset});
            if (error) return;
            try {
                window.localStorage.setItem(key, appLocaleMark(wanted));
            } catch {
                // ignore
            }
        };
        void write().catch(() => undefined);
        return () => {
            stopped = true;
        };
    }, [locale, pathname]);
    return null;
}
