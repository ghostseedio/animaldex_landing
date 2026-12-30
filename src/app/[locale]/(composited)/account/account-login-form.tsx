"use client";

import {FormEvent, useEffect, useState} from "react";
import {useSearchParams} from "next/navigation";
import Link from "@/app/[locale]/_components/link";
import {COMMUNITY_GUIDELINES_HREF, SIGNUP_TERMS_FIELD, SIGNUP_TERMS_SHOWN, TERMS_HREF} from "@/lib/signup-terms";

type AccountLoginFormProps = {
    labels: {
        emailLabel: string;
        passwordLabel: string;
        submit: string;
        loading: string;
        errorGeneric: string;
        browseAnimalsLink: string;
        downloadPrompt: string;
        downloadApp: string;
        loginFormTitle: string;
        /** The small word over the form's title. */
        loginFormEyebrow?: string;
        emailPlaceholder?: string;
        /** "By continuing you agree to the {terms} and {guidelines}. Read our {privacy}." (R14) */
        termsLine: string;
        termsLink: string;
        /** The Community Guidelines: the Terms' community sections (User Content to User Responsibilities). */
        guidelinesLink: string;
        privacyLink: string;
        continueWithGoogle: string;
        continueWithApple: string;
        emailSeparator: string;
    };
    redirectTo: string;
};

const OAUTH_CLASS = "flex h-12 items-center justify-center gap-3 rounded-control px-5 text-[0.9375rem] font-bold transition-colors disabled:cursor-wait disabled:opacity-60";

/** The Terms line with its links in place of `{terms}`, `{guidelines}` and `{privacy}`. */
function TermsLine({template, termsLink, guidelinesLink, privacyLink}: {template: string; termsLink: string; guidelinesLink: string; privacyLink: string}) {
    const linkClass = "font-semibold text-ink-200 underline underline-offset-2 transition-colors hover:text-primary-100";
    const links: Record<string, {href: string; label: string}> = {
        "{terms}": {href: TERMS_HREF, label: termsLink},
        "{guidelines}": {href: COMMUNITY_GUIDELINES_HREF, label: guidelinesLink},
        "{privacy}": {href: "/legal/privacy", label: privacyLink}
    };
    return (
        <p className="text-[13px] leading-6 text-ink-300" data-testid="signup-terms-line">
            {template.split(/(\{terms\}|\{guidelines\}|\{privacy\})/).map((part, index) => links[part] ? (
                <Link key={index} href={links[part].href} className={linkClass}>{links[part].label}</Link>
            ) : part)}
        </p>
    );
}

function GoogleMark() {
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
            <path fill="#4285F4" d="M21.6 12.23c0-.72-.06-1.41-.18-2.08H12v3.93h5.38a4.6 4.6 0 0 1-1.99 3.02v2.51h3.23c1.89-1.74 2.98-4.3 2.98-7.38z" />
            <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.39l-3.23-2.51c-.9.6-2.04.95-3.39.95-2.6 0-4.8-1.76-5.59-4.12H3.08v2.59A9.99 9.99 0 0 0 12 22z" />
            <path fill="#FBBC05" d="M6.41 13.93A6 6 0 0 1 6.1 12c0-.67.11-1.32.31-1.93V7.48H3.08A9.99 9.99 0 0 0 2 12c0 1.61.39 3.13 1.08 4.52l3.33-2.59z" />
            <path fill="#EA4335" d="M12 5.95c1.47 0 2.78.5 3.82 1.49l2.87-2.87C16.95 2.95 14.7 2 12 2a9.99 9.99 0 0 0-8.92 5.48l3.33 2.59C7.2 7.71 9.4 5.95 12 5.95z" />
        </svg>
    );
}

function AppleMark() {
    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
            <path d="M16.64 13.04c-.02-2.08 1.7-3.08 1.78-3.13-1-1.45-2.52-1.65-3.04-1.67-1.28-.13-2.52.76-3.17.76-.66 0-1.67-.74-2.75-.72-1.41.02-2.72.83-3.45 2.1-1.48 2.56-.38 6.33 1.04 8.4.71 1.02 1.54 2.16 2.63 2.12 1.06-.04 1.46-.68 2.74-.68 1.27 0 1.64.68 2.75.66 1.15-.02 1.87-1.02 2.55-2.05.82-1.17 1.14-2.32 1.15-2.38-.03-.01-2.21-.85-2.23-3.41z" />
            <path d="M14.54 6.88c.57-.71.96-1.67.85-2.65-.83.04-1.87.58-2.46 1.27-.53.61-1 1.61-.87 2.55.94.07 1.9-.47 2.48-1.17z" />
        </svg>
    );
}

/**
 * Starts OAuth with a POST, not a link: each start writes a new PKCE verifier,
 * so a browser preloading a link on hover (or a second click) would replace the
 * one Google's return needs. Browsers never preload a POST, and it is sent once.
 *
 * The button sits inside the email sign-in <form>, and forms cannot nest, so it
 * submits a form of its own built on <body>.
 */
function OAuthButton({provider, redirectTo, className, children}: {
    provider: "google" | "apple";
    redirectTo: string;
    className: string;
    children: React.ReactNode;
}) {
    const [submitted, setSubmitted] = useState(false);
    // Back from Google restores this page from the back/forward cache with the
    // button still marked as sent; let it be pressed again.
    useEffect(() => {
        const reset = () => setSubmitted(false);
        window.addEventListener("pageshow", reset);
        return () => window.removeEventListener("pageshow", reset);
    }, []);
    return (
        <button
            type="button"
            disabled={submitted}
            onClick={() => {
                if (submitted) return;
                setSubmitted(true);
                const form = document.createElement("form");
                form.method = "post";
                form.action = "/api/auth/oauth";
                form.hidden = true;
                // The Terms line is on this screen (R14): the callback records the agreement if this makes a new account.
                for (const [name, value] of [["provider", provider], ["next", redirectTo], [SIGNUP_TERMS_FIELD, SIGNUP_TERMS_SHOWN]]) {
                    const input = document.createElement("input");
                    input.type = "hidden";
                    input.name = name;
                    input.value = value;
                    form.appendChild(input);
                }
                document.body.appendChild(form);
                form.submit();
            }}
            className={`w-full ${className}`}
        >
            {children}
        </button>
    );
}

export default function AccountLoginForm({labels, redirectTo}: AccountLoginFormProps) {
    const searchParams = useSearchParams();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [hasDismissedUrlError, setHasDismissedUrlError] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const callbackError = hasDismissedUrlError ? null : searchParams.get("error");
    const displayedError = errorMessage ?? callbackError;

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setHasDismissedUrlError(true);
        setErrorMessage(null);
        setIsSubmitting(true);

        try {
            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    email: email.trim(),
                    password
                })
            });

            const payload = await response.json() as {error?: string; ok?: boolean};

            if (!response.ok) {
                setErrorMessage(payload.error || labels.errorGeneric);
                setIsSubmitting(false);
                return;
            }

            // A page of its own, and not the router: the header then knows the reader, and what the visit kept in memory is gone.
            window.location.assign(redirectTo);
        } catch {
            setErrorMessage(labels.errorGeneric);
            setIsSubmitting(false);
        }
    }

    return (
        <div className="mx-auto w-full max-w-[28rem]">
            <form onSubmit={handleSubmit} className="flex flex-col gap-6 rounded-control bg-canvas-950 p-6 sm:p-8">
                <h2 className="part-title">{labels.loginFormTitle}</h2>

                <div className="flex flex-col gap-3">
                    <OAuthButton
                        provider="google"
                        redirectTo={redirectTo}
                        className={`${OAUTH_CLASS} border border-line-300 bg-white text-black hover:bg-white/90 light:border-black/15`}
                    >
                        <GoogleMark />
                        {labels.continueWithGoogle}
                    </OAuthButton>
                    <OAuthButton
                        provider="apple"
                        redirectTo={redirectTo}
                        className={`${OAUTH_CLASS} border border-line-300 bg-black text-[#fff] hover:bg-black/80`}
                    >
                        <AppleMark />
                        {labels.continueWithApple}
                    </OAuthButton>
                    {/* Google and Apple make the account on first use, so the line sits by their buttons (R14). The email
                        form below only signs in existing accounts. */}
                    <TermsLine template={labels.termsLine} termsLink={labels.termsLink} guidelinesLink={labels.guidelinesLink} privacyLink={labels.privacyLink} />
                </div>

                <div className="flex items-center gap-3">
                    <span className="h-px flex-1 bg-line-300" />
                    <span className="label-sm">{labels.emailSeparator}</span>
                    <span className="h-px flex-1 bg-line-300" />
                </div>

                <div className="flex flex-col gap-5">
                    <label className="flex flex-col gap-2">
                        <span className="label">{labels.emailLabel}</span>
                        <input
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            placeholder={labels.emailPlaceholder ?? "you@example.com"}
                            className="field"
                        />
                    </label>

                    <label className="flex flex-col gap-2">
                        <span className="label">{labels.passwordLabel}</span>
                        <input
                            type="password"
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            className="field"
                        />
                    </label>

                    {displayedError ? (
                        <p role="alert" className="rounded-control bg-rose-400/10 px-4 py-3 text-[15px] text-rose-100 light:text-rose-800">
                            {displayedError}
                        </p>
                    ) : null}

                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="btn btn-main"
                    >
                        {isSubmitting ? labels.loading : labels.submit}
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-5">
                    <p className="mb-2 w-full text-[15px] text-ink-300">{labels.downloadPrompt}</p>
                    <Link
                        href="/#download"
                        className="btn btn-second btn-sm"
                    >
                        {labels.downloadApp}
                    </Link>
                    <Link
                        href="/animals"
                        className="link inline-block py-2.5 text-[15px]"
                    >
                        {labels.browseAnimalsLink}
                    </Link>
                </div>
            </form>
        </div>
    );
}
