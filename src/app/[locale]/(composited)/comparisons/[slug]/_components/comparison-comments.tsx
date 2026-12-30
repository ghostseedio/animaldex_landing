"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import type {ComparisonComment} from "@/data/comparison-engagement";
import {useHeaderAuth} from "@/app/[locale]/(composited)/_components/header-auth-provider";

export type ComparisonCommentsCopy = {
    title: string;
    description: string;
    placeholder: string;
    submit: string;
    submitting: string;
    signedOutPrompt: string;
    signIn: string;
    empty: string;
    delete: string;
    report: string;
    reported: string;
    errorMessage: string;
    rateLimitMessage: string;
    tooShort: string;
    remaining: string;
    linksStrippedHint: string;
};

type ComparisonCommentsProps = {
    slug: string;
    signInHref: string;
    maxLength: number;
    copy: ComparisonCommentsCopy;
};

function initialsFor(name: string) {
    return name.trim().charAt(0).toUpperCase() || "A";
}

/**
 * What readers say about the two. The page is a static file, so the comments are read when a reader opens the fold (or
 * comes back to #comments after signing in), and "no comments yet" is said only when that is known.
 */
export default function ComparisonComments({slug, signInHref, maxLength, copy}: ComparisonCommentsProps) {
    const {session} = useHeaderAuth();
    const signedIn = Boolean(session.user);
    const fold = useRef<HTMLDetailsElement>(null);
    const asked = useRef(false);
    /** null: not read yet. */
    const [comments, setComments] = useState<ComparisonComment[] | null>(null);
    const [draft, setDraft] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reported, setReported] = useState<string[]>([]);

    const load = useCallback(() => {
        if (asked.current || !fold.current?.open) return;
        asked.current = true;
        fetch(`/api/comparisons/comments?slug=${encodeURIComponent(slug)}`, {cache: "no-store"})
            .then((response) => {
                if (!response.ok) throw new Error(`comments: ${response.status}`);
                return response.json() as Promise<{comments?: ComparisonComment[]}>;
            })
            // A comment posted in the meantime has brought the list already.
            .then((payload) => setComments((current) => current ?? payload.comments ?? null))
            .catch(() => {
                asked.current = false;
            });
    }, [slug]);

    // The browser opens the fold for a link to #comments before this code has loaded.
    useEffect(load, [load]);

    const submit = useCallback(async () => {
        const body = draft.trim();
        if (body.length < 2) {
            setError(copy.tooShort);
            return;
        }

        setBusy(true);
        setError(null);

        try {
            const response = await fetch("/api/comparisons/comments", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({slug, body})
            });

            if (!response.ok) {
                setError(response.status === 429 ? copy.rateLimitMessage : copy.errorMessage);
                return;
            }

            const payload = (await response.json()) as {comments?: ComparisonComment[]};
            if (payload.comments) setComments(payload.comments);
            setDraft("");
        } catch {
            setError(copy.errorMessage);
        } finally {
            setBusy(false);
        }
    }, [copy.errorMessage, copy.rateLimitMessage, copy.tooShort, draft, slug]);

    const remove = useCallback(async (id: string) => {
        setBusy(true);
        try {
            const response = await fetch(
                `/api/comparisons/comments?id=${encodeURIComponent(id)}&slug=${encodeURIComponent(slug)}`,
                {method: "DELETE"}
            );
            if (!response.ok) {
                setError(copy.errorMessage);
                return;
            }
            const payload = (await response.json()) as {comments?: ComparisonComment[]};
            if (payload.comments) setComments(payload.comments);
        } catch {
            setError(copy.errorMessage);
        } finally {
            setBusy(false);
        }
    }, [copy.errorMessage, slug]);

    const report = useCallback(async (id: string) => {
        setReported((current) => [...current, id]);
        try {
            await fetch("/api/comparisons/comments/report", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({commentId: id})
            });
        } catch {
            // The optimistic "reported" state is good enough here.
        }
    }, []);

    return (
        <details ref={fold} onToggle={load} suppressHydrationWarning className="fold mt-6 max-w-3xl border-t border-white/10">
            <summary><h2>{copy.title}</h2></summary>
            <div id="comments" className="!max-w-none scroll-mt-32">
                <p>{copy.description}</p>
                {signedIn ? (
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            void submit();
                        }}
                        className="mt-3"
                    >
                        <textarea
                            value={draft}
                            onChange={(event) => setDraft(event.target.value)}
                            aria-label={copy.placeholder}
                            placeholder={copy.placeholder}
                            maxLength={maxLength}
                            rows={3}
                            className="field [field-sizing:content]"
                        />
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm text-ink-300">{copy.remaining.replace("{count}", String(maxLength - draft.length))} · {copy.linksStrippedHint}</span>
                            <button type="submit" disabled={busy || draft.trim().length < 2} className="btn btn-main btn-sm">{busy ? copy.submitting : copy.submit}</button>
                        </div>
                    </form>
                ) : (
                    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                        {copy.signedOutPrompt}
                        <Link href={signInHref} className="btn btn-second btn-sm">{copy.signIn}</Link>
                    </p>
                )}
                {error ? <p role="alert" className="mt-3 font-semibold text-amber-300">{error}</p> : null}

                {comments?.length ? (
                    <ol className="rows mt-5">
                        {comments.map((comment) => (
                            <li key={comment.id} className="flex items-start gap-3 py-4">
                                {comment.authorAvatarUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={comment.authorAvatarUrl} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                                ) : (
                                    <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 font-semibold text-ink-100">{initialsFor(comment.authorName)}</span>
                                )}
                                <div className="min-w-0 flex-1">
                                    <p className="flex flex-wrap items-baseline gap-x-2 leading-6">
                                        {comment.authorUsername
                                            ? <Link href={`/u/${comment.authorUsername}`} className="font-semibold text-white hover:text-primary-200">{comment.authorName}</Link>
                                            : <span className="font-semibold text-white">{comment.authorName}</span>}
                                        <time dateTime={comment.createdAt} className="text-sm text-ink-300">{new Date(comment.createdAt).toLocaleDateString()}</time>
                                    </p>
                                    <p className="mt-1 whitespace-pre-line leading-6">{comment.body}</p>
                                    {comment.isOwn || Boolean(session.username && comment.authorUsername === session.username) ? (
                                        <button type="button" onClick={() => remove(comment.id)} disabled={busy} className="btn btn-text btn-sm -ml-3.5">{copy.delete}</button>
                                    ) : signedIn ? (
                                        <button type="button" onClick={() => report(comment.id)} disabled={reported.includes(comment.id)} className="btn btn-text btn-sm -ml-3.5">
                                            {reported.includes(comment.id) ? copy.reported : copy.report}
                                        </button>
                                    ) : null}
                                </div>
                            </li>
                        ))}
                    </ol>
                ) : comments ? <p className="mt-4 text-ink-300">{copy.empty}</p> : null}
            </div>
        </details>
    );
}
