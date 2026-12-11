"use client";

import {useEffect, useState} from "react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";

export type NotifyWords = {
    cta: string;
    placeholder: string;
    busy: string;
    privacy: string;
    success: string;
    error: string;
    invalid: string;
};

const LIME = "#B6F23C";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Notify me when the T-shirts launch" (the shop opens as Coming soon). One email field (prefilled for a signed-in
 * visitor), a hidden honeypot, one privacy line. On a product page the chosen colour and size go along. Posts to
 * /api/shop/notify; any failure (including the server piece not being applied yet) just says "Try again later".
 */
export function MerchNotifyForm({words, locale, captureId, color, size, choice, align = "start"}: {
    words: NotifyWords;
    locale: string;
    captureId?: string;
    color?: string;
    size?: string;
    /** Shown above the field on product pages: what we'll note (colour · size). */
    choice?: string;
    align?: "start" | "center";
}) {
    const [email, setEmail] = useState("");
    const [state, setState] = useState<"idle" | "busy" | "done">("idle");
    const [message, setMessage] = useState<string | null>(null);

    // Signed-in visitors get their account email filled in (they can still change it).
    useEffect(() => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        let alive = true;
        supabase.auth.getSession().then(({data}) => {
            const known = data.session?.user?.email;
            if (alive && known) setEmail((current) => current || known);
        }).catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);

    const submit = async (form: HTMLFormElement) => {
        const trap = String(new FormData(form).get("website") ?? "");
        const value = email.trim();
        if (!EMAIL.test(value)) {
            setMessage(words.invalid);
            return;
        }
        setState("busy");
        setMessage(null);
        try {
            const res = await fetch("/api/shop/notify", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({email: value, captureId, color, size, locale, website: trap})
            });
            if (res.ok) {
                setState("done");
                return;
            }
            const body = (await res.json().catch(() => ({}))) as {error?: string};
            setMessage(body.error === "email_invalid" ? words.invalid : words.error);
        } catch {
            setMessage(words.error);
        }
        setState("idle");
    };

    const center = align === "center";

    if (state === "done") {
        return (
            <p role="status" className={`text-base font-semibold leading-6 ${center ? "text-center" : ""}`} style={{color: LIME}}>
                {words.success}
            </p>
        );
    }

    return (
        <form
            noValidate
            className={`relative w-full ${center ? "mx-auto max-w-md" : ""}`}
            onSubmit={(event) => {
                event.preventDefault();
                void submit(event.currentTarget);
            }}
        >
            {choice ? <p className="mb-2 text-xs text-white/55">{choice}</p> : null}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <input
                    type="email"
                    name="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(event) => {
                        setEmail(event.target.value);
                        if (message) setMessage(null);
                    }}
                    placeholder={words.placeholder}
                    aria-label={words.placeholder}
                    className={`w-full flex-1 rounded-none border-0 border-b border-white/25 bg-transparent px-0 py-2.5 text-[15px] text-white placeholder-white/40 outline-none focus:border-[#B6F23C] ${center ? "text-center sm:text-left" : ""}`}
                />
                <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    defaultValue=""
                    className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
                />
                <button
                    type="submit"
                    disabled={state === "busy"}
                    className="shrink-0 rounded-full px-7 py-3 text-base font-extrabold text-[#0C2A16] disabled:opacity-60"
                    style={{backgroundColor: LIME}}
                >
                    {state === "busy" ? words.busy : words.cta}
                </button>
            </div>
            {message ? <p role="alert" className="mt-2 text-sm text-red-300">{message}</p> : null}
            <p className={`mt-3 text-xs leading-5 text-white/50 ${center ? "text-center" : ""}`}>{words.privacy}</p>
        </form>
    );
}
