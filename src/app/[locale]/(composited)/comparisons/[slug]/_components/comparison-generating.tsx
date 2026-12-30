"use client";

import {useCallback, useEffect, useState} from "react";
import {useRouter} from "next/navigation";
import Link from "@/app/[locale]/_components/link";

export type ComparisonGeneratingCopy = {
    idleDescription: string;
    startLabel: string;
    eyebrow: string;
    title: string;
    description: string;
    steps: string[];
    elapsedLabel: string;
    errorTitle: string;
    errorDescription: string;
    rateLimitTitle: string;
    rateLimitDescription: string;
    signInTitle: string;
    signInDescription: string;
    signInLabel: string;
    offTitle: string;
    offDescription: string;
    retryLabel: string;
    browseLabel: string;
};

type ComparisonGeneratingProps = {
    /** Locale-prefixed `/comparisons` base, resolved on the server. */
    basePath: string;
    slug: string;
    animalAName: string;
    animalBName: string;
    animalAArtwork: string;
    animalBArtwork: string;
    copy: ComparisonGeneratingCopy;
};

const STEP_INTERVAL_MS = 9000;
const POLL_INTERVAL_MS = 4000;
const POLL_TIMEOUT_MS = 4 * 60 * 1000;

export default function ComparisonGenerating({
    basePath,
    slug,
    animalAName,
    animalBName,
    animalAArtwork,
    animalBArtwork,
    copy
}: ComparisonGeneratingProps) {
    const router = useRouter();
    // Generation is paid, so it never starts on page load: the screen checks
    // status, then waits for a person to press Generate (bots crawled these
    // pages and auto-started hundreds of comparisons). Since Nov 2026 only a
    // signed-in account can generate; anyone else is asked to sign in. Since
    // 16 Nov 2026 the web makes no new pairs at all unless the server flag
    // COMPARISONS_GENERATE is on: the screen then says so ("off").
    const [status, setStatus] = useState<"checking" | "idle" | "working" | "error" | "rate-limited" | "sign-in" | "off">("checking");
    const [intent, setIntent] = useState<string | null>(null);
    const [stepIndex, setStepIndex] = useState(0);
    const [seconds, setSeconds] = useState(0);
    const [attempt, setAttempt] = useState(0);

    const finish = useCallback((readySlug: string) => {
        // The canonical row may live under the reversed pair slug.
        if (readySlug !== slug) {
            router.replace(`${basePath}/${readySlug}`);
            return;
        }

        // The row is ready but this view re-mounts on every refresh; stop after
        // a few attempts instead of looping against a stale cache.
        const refreshKey = `animaldex:comparison-refresh:${slug}`;
        const refreshes = Number.parseInt(window.sessionStorage.getItem(refreshKey) ?? "0", 10) || 0;
        if (refreshes >= 3) {
            window.sessionStorage.removeItem(refreshKey);
            setStatus("error");
            return;
        }
        window.sessionStorage.setItem(refreshKey, String(refreshes + 1));
        router.refresh();
    }, [basePath, router, slug]);

    const check = useCallback(async () => {
        setStatus("checking");
        try {
            const response = await fetch(
                `/api/comparisons/generate?slug=${encodeURIComponent(slug)}`,
                {cache: "no-store"}
            );
            const payload = response.ok
                ? (await response.json()) as {status?: string; slug?: string; intent?: string | null; signInRequired?: boolean; generationOff?: boolean}
                : null;
            if (payload?.status === "ready" && payload.slug) {
                finish(payload.slug);
                return;
            }
            if (payload?.generationOff) {
                setStatus("off");
                return;
            }
            if (payload?.signInRequired) {
                setStatus("sign-in");
                return;
            }
            setIntent(payload?.intent ?? null);
            setStatus("idle");
        } catch {
            setStatus("error");
        }
    }, [finish, slug]);

    const generate = useCallback(async () => {
        if (!intent) {
            setStatus("error");
            return;
        }
        setStatus("working");
        setStepIndex(0);
        setSeconds(0);

        let settled = false;
        const startedAt = Date.now();

        // Generation can outlive the serverless function that kicked it off, so
        // the POST is a trigger and this poll is the source of truth.
        const poll = async (): Promise<boolean> => {
            try {
                const response = await fetch(
                    `/api/comparisons/generate?slug=${encodeURIComponent(slug)}`,
                    {cache: "no-store"}
                );
                if (!response.ok) return false;
                const payload = (await response.json()) as {status?: string; slug?: string};
                if (payload.status === "ready" && payload.slug) {
                    settled = true;
                    finish(payload.slug);
                    return true;
                }
            } catch {
                // Transient: the next tick tries again.
            }
            return false;
        };

        const pollTimer = window.setInterval(async () => {
            if (settled) {
                window.clearInterval(pollTimer);
                return;
            }
            if (Date.now() - startedAt > POLL_TIMEOUT_MS) {
                window.clearInterval(pollTimer);
                if (!settled) {
                    settled = true;
                    setStatus("error");
                }
                return;
            }
            if (await poll()) window.clearInterval(pollTimer);
        }, POLL_INTERVAL_MS);

        try {
            const response = await fetch("/api/comparisons/generate", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({slug, intent})
            });

            if (settled) return;

            if (response.status === 401) {
                settled = true;
                window.clearInterval(pollTimer);
                setStatus("sign-in");
                return;
            }

            if (response.status === 403) {
                settled = true;
                window.clearInterval(pollTimer);
                // An expired token just needs a fresh one; anything else is refused.
                const payload = (await response.json().catch(() => null)) as {error?: string} | null;
                if (payload?.error === "intent_expired") {
                    void check();
                } else if (payload?.error === "generation_off") {
                    setStatus("off");
                } else {
                    setStatus("error");
                }
                return;
            }

            if (response.status === 429) {
                settled = true;
                window.clearInterval(pollTimer);
                setStatus("rate-limited");
                return;
            }

            if (response.ok) {
                const payload = (await response.json()) as {status?: string; slug?: string};
                if (payload.status === "ready" && payload.slug) {
                    settled = true;
                    window.clearInterval(pollTimer);
                    finish(payload.slug);
                    return;
                }
            }

            // 4xx on the pair itself is terminal; anything else (timeout, 5xx,
            // gateway cut-off) may still be finishing upstream — keep polling.
            if (response.status >= 400 && response.status < 500) {
                settled = true;
                window.clearInterval(pollTimer);
                setStatus("error");
            }
        } catch {
            // Network drop or function timeout: the poll keeps watching.
        }
    }, [check, finish, intent, slug]);

    useEffect(() => {
        void check();
    }, [attempt, check]);

    useEffect(() => {
        if (status !== "working") return;
        const stepTimer = window.setInterval(() => {
            setStepIndex((index) => Math.min(index + 1, copy.steps.length - 1));
        }, STEP_INTERVAL_MS);
        const secondTimer = window.setInterval(() => setSeconds((value) => value + 1), 1000);
        return () => {
            window.clearInterval(stepTimer);
            window.clearInterval(secondTimer);
        };
    }, [copy.steps.length, status]);

    // Back to this page after signing in.
    const signInHref = `/account?next=${encodeURIComponent(`${basePath}/${slug}`)}`;

    const browse = <Link href="/comparisons" className={`btn ${status === "off" ? "btn-main" : "btn-second"}`}>{copy.browseLabel}</Link>;
    const [title, description] = status === "off"
        ? [copy.offTitle, copy.offDescription]
        : status === "sign-in"
            ? [copy.signInTitle, copy.signInDescription]
            : status === "rate-limited"
                ? [copy.rateLimitTitle, copy.rateLimitDescription]
                : status === "error"
                    ? [copy.errorTitle, copy.errorDescription]
                    // While it is being looked up, nothing is promised yet.
                    : [copy.title, status === "working" ? copy.description : status === "idle" ? copy.idleDescription : null];

    return (
        <div className="page">
            <div className="page-head">
                <ul className="mb-6 grid max-w-md grid-cols-2 gap-3">
                    {([[animalAName, animalAArtwork], [animalBName, animalBArtwork]] as const).map(([name, artwork]) => (
                        <li key={name}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={artwork} alt="" className="box aspect-square w-full object-contain" />
                            <span className="mt-2 block font-semibold text-white">{name}</span>
                        </li>
                    ))}
                </ul>
                <h1>{title}</h1>
                {description ? <p>{description}</p> : null}
            </div>

            {status === "working" ? (
                <div className="mt-6 max-w-md" role="status" aria-live="polite">
                    {/* (Nobody knows how long it takes: a bar without a value runs to and fro by itself.) */}
                    <progress aria-label={copy.eyebrow} className="w-full" />
                    <p className="mt-2 font-semibold text-white">{copy.steps[stepIndex]}</p>
                    <p className="mt-1 text-sm text-ink-300">{copy.elapsedLabel.replace("{seconds}", String(seconds))}</p>
                </div>
            ) : (
                <div className="mt-6 flex flex-wrap items-center gap-3">
                    {status === "sign-in" ? <Link href={signInHref} className="btn btn-main">{copy.signInLabel}</Link> : null}
                    {status === "error" ? <button type="button" onClick={() => setAttempt((value) => value + 1)} className="btn btn-main">{copy.retryLabel}</button> : null}
                    {status === "idle" ? <button type="button" onClick={() => void generate()} className="btn btn-main">{copy.startLabel}</button> : null}
                    {browse}
                </div>
            )}
        </div>
    );
}
