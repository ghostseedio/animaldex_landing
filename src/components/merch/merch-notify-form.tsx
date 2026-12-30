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

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * "Notify me when the T-shirts launch" (the shop opens as Coming soon). One email field (prefilled for a signed-in
 * visitor), a hidden honeypot, one privacy line. On a product page the chosen colour and size go along. Posts to
 * /api/shop/notify; any failure (including the server piece not being applied yet) just says "Try again later".
 */
export function MerchNotifyForm({words, locale, captureId, color, size, choice}: {
    words: NotifyWords;
    locale: string;
    captureId?: string;
    color?: string;
    size?: string;
    /** Shown above the field on product pages: what we'll note (colour · size). */
    choice?: string;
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

    if (state === "done") {
        return <p role="status" className="text-base font-semibold text-primary-200">{words.success}</p>;
    }

    return (
        // (`dialog`: sent before the script is there it goes nowhere, and no e-mail address lands in the page's own.)
        <form
            method="dialog"
            noValidate
            className="relative w-full max-w-xl"
            onSubmit={(event) => {
                event.preventDefault();
                void submit(event.currentTarget);
            }}
        >
            {choice ? <p className="label mb-2">{choice}</p> : null}
            <div className="flex flex-col gap-3 sm:flex-row">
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
                    aria-invalid={message ? true : undefined}
                    className="field sm:flex-1"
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
                <button type="submit" disabled={state === "busy"} className="btn btn-main shrink-0">
                    {state === "busy" ? words.busy : words.cta}
                </button>
            </div>
            {message ? <p role="alert" className="mt-2 text-base text-red-300">{message}</p> : null}
            <p className="label-sm mt-3">{words.privacy}</p>
        </form>
    );
}
