"use client";

import {useCallback, useEffect, useRef, useState} from "react";
import {closeOnBackdrop} from "@/lib/close-on-backdrop";
import Link from "@/app/[locale]/_components/link";
import type {PageProfileWords} from "@/lib/page-profile-words";

type FollowEntry = {
    userId: string;
    displayName: string | null;
    username: string | null;
    avatarUrl: string | null;
    isPro: boolean;
    viewerFollows: boolean;
};

/** iOS `ProfileFollowListView`: Followers or Following, 50 a page; a row opens that profile. */
export default function ProfileFollowListSheet({
    userId,
    kind,
    onClose,
    words
}: {
    userId: string;
    kind: "followers" | "following";
    onClose: () => void;
    words: PageProfileWords;
}) {
    const [entries, setEntries] = useState<FollowEntry[]>([]);
    const [viewerId, setViewerId] = useState<string | null>(null);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async (offset: number) => {
        setLoading(true);
        try {
            const response = await fetch(`/api/app/profile/follows?userId=${encodeURIComponent(userId)}&kind=${kind}&offset=${offset}`, {cache: "no-store"});
            const payload = await response.json().catch(() => ({})) as {entries?: FollowEntry[]; viewerId?: string; hasMore?: boolean; error?: string};
            if (!response.ok) throw new Error(payload.error ?? words.followListFailed);
            setViewerId(payload.viewerId ?? null);
            setHasMore(Boolean(payload.hasMore));
            setEntries((current) => {
                const seen = new Set(current.map((entry) => entry.userId));
                return [...current, ...(payload.entries ?? []).filter((entry) => !seen.has(entry.userId))];
            });
            setError(null);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : words.followListFailed);
        } finally {
            setLoading(false);
        }
    }, [kind, userId, words.followListFailed]);

    useEffect(() => {
        void load(0);
    }, [load]);

    const sheet = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (!sheet.current?.open) sheet.current?.showModal();
    }, []);

    const title = kind === "followers" ? words.followers : words.following;

    return (
        <dialog ref={sheet} closedby="any" onClose={onClose} aria-labelledby="follow-list" onClick={closeOnBackdrop} className="sheet sheet-foot">
            <form method="dialog" className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-canvas-950 px-4 py-3 md:px-6">
                <h2 id="follow-list" className="part-title-sm">{title}</h2>
                <button className="btn btn-text btn-sm -mr-3">{words.done}</button>
            </form>
            <div className="pb-[env(safe-area-inset-bottom)] md:px-2">
                {entries.map((entry) => {
                    const name = entry.displayName ?? entry.username ?? words.collector;
                    const row = (
                        <>
                            {entry.avatarUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={entry.avatarUrl} alt="" className="h-[38px] w-[38px] shrink-0 rounded-full object-cover" />
                            ) : (
                                <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-white/[0.08] text-sm font-bold text-primary-100">{name.slice(0, 1).toUpperCase()}</span>
                            )}
                            <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1 truncate text-[15px] font-semibold text-white">
                                    {name}
                                    {entry.isPro ? <span aria-label={words.proAria} className="text-[12px] text-primary-300">✔︎</span> : null}
                                </span>
                                {entry.username ? <span className="block truncate text-sm text-ink-300">@{entry.username}</span> : null}
                            </span>
                            {entry.viewerFollows && entry.userId !== viewerId ? (
                                <span className="shrink-0 rounded-tag bg-white/[0.08] px-2 py-1 text-[0.8125rem] font-semibold text-ink-200">{words.following}</span>
                            ) : null}
                        </>
                    );
                    const className = "flex items-center gap-3 border-b border-white/[0.06] px-4 py-3 transition hover:bg-white/[0.04]";
                    return entry.username ? (
                        <Link key={entry.userId} href={`/u/${encodeURIComponent(entry.username)}`} className={className} onClick={onClose}>{row}</Link>
                    ) : (
                        <div key={entry.userId} className={className}>{row}</div>
                    );
                })}
                {!loading && !error && entries.length === 0 ? (
                    <p className="px-6 py-10 text-center text-ink-300">
                        {kind === "followers" ? words.noFollowers : words.noFollowing}
                    </p>
                ) : null}
                {error && entries.length === 0 ? <p className="px-6 py-10 text-center text-ink-300">{error}</p> : null}
                {loading ? (
                    <div className="flex justify-center py-5"><span className="h-5 w-5 animate-spin rounded-full border-2 border-primary-400 border-t-transparent" /></div>
                ) : hasMore ? (
                    <button type="button" onClick={() => void load(entries.length)} className="btn btn-text w-full">{words.loadMore}</button>
                ) : null}
            </div>
        </dialog>
    );
}
