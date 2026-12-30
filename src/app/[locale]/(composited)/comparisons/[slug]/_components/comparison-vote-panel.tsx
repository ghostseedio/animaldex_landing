"use client";

import {useCallback, useEffect, useState} from "react";
import type {ComparisonVoteSide, ComparisonVoteTally} from "@/data/comparison-engagement";
import {requestHasSupabaseAuthCookie} from "@/lib/supabase/auth-cookie";

export type ComparisonVoteCopy = {
    title: string;
    description: string;
    votedLabel: string;
    changeHint: string;
    totalVotes: string;
    errorMessage: string;
    rateLimitMessage: string;
    votePrompt: string;
};

type ComparisonVotePanelProps = {
    slug: string;
    animalAName: string;
    animalBName: string;
    animalAArtwork: string;
    animalBArtwork: string;
    initialTally: ComparisonVoteTally;
    initialVote: ComparisonVoteSide | null;
    copy: ComparisonVoteCopy;
};

function share(tally: ComparisonVoteTally, side: ComparisonVoteSide) {
    if (tally.totalVotes <= 0) return 0;
    const value = side === "animalA" ? tally.animalAVotes : tally.animalBVotes;
    return Math.round((value / tally.totalVotes) * 100);
}

export default function ComparisonVotePanel({
    slug,
    animalAName,
    animalBName,
    animalAArtwork,
    animalBArtwork,
    initialTally,
    initialVote,
    copy
}: ComparisonVotePanelProps) {
    const [tally, setTally] = useState(initialTally);
    const [vote, setVote] = useState<ComparisonVoteSide | null>(initialVote);
    const [error, setError] = useState<string | null>(null);
    const [pending, setPending] = useState<ComparisonVoteSide | null>(null);

    useEffect(() => {
        const hasGuest = document.cookie.split(";").some((part) => part.trim().startsWith("animaldex_guest="));
        if (!requestHasSupabaseAuthCookie(document.cookie) && !hasGuest) return;

        let isMounted = true;
        void fetch(`/api/comparisons/vote?slug=${encodeURIComponent(slug)}`, {cache: "no-store"})
            .then((response) => response.ok ? response.json() as Promise<{tally?: ComparisonVoteTally; viewerVote?: ComparisonVoteSide | null}> : null)
            .then((payload) => {
                if (!isMounted || !payload) return;
                if (payload.tally) setTally(payload.tally);
                if (payload.viewerVote) setVote(payload.viewerVote);
            })
            .catch(() => {});

        return () => {
            isMounted = false;
        };
    }, [slug]);

    const castVote = useCallback(async (side: ComparisonVoteSide) => {
        if (pending) return;
        setPending(side);
        setError(null);

        const previousVote = vote;
        const previousTally = tally;

        // Optimistic: move the reader's vote across immediately.
        setVote(side);
        setTally((current) => {
            const next = {...current};
            if (previousVote === side) return current;
            if (previousVote === "animalA") next.animalAVotes = Math.max(0, next.animalAVotes - 1);
            if (previousVote === "animalB") next.animalBVotes = Math.max(0, next.animalBVotes - 1);
            if (!previousVote) next.totalVotes += 1;
            if (side === "animalA") next.animalAVotes += 1;
            else next.animalBVotes += 1;
            return next;
        });

        try {
            const response = await fetch("/api/comparisons/vote", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({slug, side})
            });

            if (!response.ok) {
                setVote(previousVote);
                setTally(previousTally);
                setError(response.status === 429 ? copy.rateLimitMessage : copy.errorMessage);
                return;
            }

            const payload = (await response.json()) as {
                tally?: ComparisonVoteTally;
                viewerVote?: ComparisonVoteSide;
            };
            if (payload.tally) setTally(payload.tally);
            if (payload.viewerVote) setVote(payload.viewerVote);
        } catch {
            setVote(previousVote);
            setTally(previousTally);
            setError(copy.errorMessage);
        } finally {
            setPending(null);
        }
    }, [copy.errorMessage, copy.rateLimitMessage, pending, slug, tally, vote]);

    const options: Array<{side: ComparisonVoteSide; name: string; artwork: string}> = [
        {side: "animalA", name: animalAName, artwork: animalAArtwork},
        {side: "animalB", name: animalBName, artwork: animalBArtwork}
    ];
    const hasVotes = tally.totalVotes > 0;

    return (
        <section id="vote" className="scroll-mt-24">
            <h2 className="part-title">{copy.title}</h2>
            <p className="part-intro">{vote ? copy.changeHint : copy.description}</p>

            <div className="mt-5 grid max-w-3xl grid-cols-2 gap-3">
                {options.map((option) => {
                    const selected = vote === option.side;
                    const percentage = share(tally, option.side);

                    return (
                        <button
                            key={option.side}
                            type="button"
                            onClick={() => castVote(option.side)}
                            aria-pressed={selected}
                            disabled={pending !== null}
                            className={`box flex min-w-0 flex-col text-left transition-colors hover:bg-white/10 disabled:cursor-wait ${selected ? "ring-2 ring-primary-400" : ""}`}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element -- The drawing's own address, small and lazy. */}
                            <img src={option.artwork} alt="" width={240} height={180} loading="lazy" decoding="async" className="aspect-[4/3] w-full object-contain" />
                            <span className="mt-2 block text-[1.0625rem] font-semibold leading-snug text-white">{option.name}</span>
                            <span className="mt-0.5 block text-[0.9375rem] leading-5 text-ink-300">
                                {selected ? <span className="font-semibold text-primary-200">{copy.votedLabel}</span> : null}
                                {selected && hasVotes ? " · " : null}
                                {hasVotes ? `${percentage}%` : selected ? null : copy.votePrompt}
                            </span>
                            {hasVotes ? <meter min={0} max={100} value={percentage} aria-hidden="true" className={`meter mt-2 ${selected ? "" : "meter-quiet"}`} /> : null}
                        </button>
                    );
                })}
            </div>

            <p className="mt-3 text-[0.9375rem] text-ink-300" aria-live="polite">{hasVotes ? copy.totalVotes.replace("{count}", tally.totalVotes.toLocaleString()) : null}</p>
            {error ? <p role="alert" className="mt-2 font-semibold text-amber-300">{error}</p> : null}
        </section>
    );
}
