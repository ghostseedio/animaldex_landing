"use client";

/** Port of the iOS `ProfileHeadToHeadSheet`. */

import Image from "next/image";
import {useEffect, useState} from "react";
import {THEME} from "@/app/[locale]/(composited)/u/[handle]/profile-stats-panels";
import {formatDiscoveryDistance} from "@/lib/format-discovery-distance";
import {CloseIconButton} from "@/components/ui/icon-buttons";
import {fillProfileWords, type PageProfileWords} from "@/lib/page-profile-words";

type ComparisonSide = {
    collectorScore: number;
    powerSetScore: number;
    overallScore: number;
    /** Ark 3.3: the world score (0–100), the headline; null when that side is not in the Ark at all. */
    arkScore?: number | null;
    indexedSpeciesCount: number;
    wildObservationCount: number;
    rareObservationCount: number;
    averageDominance: number | null;
    averageSpeed: number | null;
    averageSize: number | null;
    averageIntelligence: number | null;
    averageRarity: number | null;
    discoveryDistanceMeters: number | null;
};

type Comparison = {
    viewer: ComparisonSide;
    member: ComparisonSide;
};

type Person = {
    displayName: string;
    username: string;
    avatarUrl: string | null;
};

function Avatar({person}: {person: Person}) {
    if (person.avatarUrl) {
        return (
            <Image
                src={person.avatarUrl}
                alt=""
                width={38}
                height={38}
                unoptimized
                className="h-[38px] w-[38px] shrink-0 rounded-full object-cover"
            />
        );
    }

    return (
        <span className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full bg-white/[0.08] text-sm font-bold text-white/[0.62]">
            {person.displayName.slice(0, 1).toUpperCase()}
        </span>
    );
}

function ComparisonRow({
    label,
    viewer,
    member,
    viewerDisplay,
    memberDisplay
}: {
    label: string;
    viewer: number | null;
    member: number | null;
    viewerDisplay?: string | null;
    memberDisplay?: string | null;
}) {
    const viewerWins = (viewer ?? Number.NEGATIVE_INFINITY) > (member ?? Number.NEGATIVE_INFINITY);
    const memberWins = (member ?? Number.NEGATIVE_INFINITY) > (viewer ?? Number.NEGATIVE_INFINITY);
    const maximum = Math.max(Math.max(viewer ?? 0, member ?? 0), 1);

    return (
        <div className="flex flex-col gap-[9px] px-4 py-2.5 text-[15px] font-bold">
            <div className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-left" style={{color: viewerWins ? THEME.neon : "#ffffff"}}>
                    {viewerDisplay ?? viewer?.toString() ?? "–"}
                </span>
                <span className="min-w-0 flex-1 text-center text-xs font-medium text-white/[0.62]">{label}</span>
                <span className="w-16 shrink-0 text-right" style={{color: memberWins ? THEME.neon : "#ffffff"}}>
                    {memberDisplay ?? member?.toString() ?? "–"}
                </span>
            </div>
            <div className="flex h-[3px] items-stretch gap-1">
                <div className="flex flex-1 justify-end">
                    <span
                        className="rounded-full"
                        style={{
                            width: `${((viewer ?? 0) / maximum) * 100}%`,
                            backgroundColor: viewerWins ? THEME.neon : "rgba(255,255,255,0.16)"
                        }}
                    />
                </div>
                <div className="flex flex-1 justify-start">
                    <span
                        className="rounded-full"
                        style={{
                            width: `${((member ?? 0) / maximum) * 100}%`,
                            backgroundColor: memberWins ? THEME.neon : "rgba(255,255,255,0.16)"
                        }}
                    />
                </div>
            </div>
        </div>
    );
}

function ComparisonSection({title, children}: {title: string; children: React.ReactNode}) {
    return (
        <section className="flex flex-col gap-2">
            <p className="px-4 text-[11px] font-semibold text-white/40">{title}</p>
            {children}
        </section>
    );
}

export default function ProfileHeadToHeadSheet({
    viewerPerson,
    memberPerson,
    memberUserId,
    onClose,
    words
}: {
    viewerPerson: Person;
    memberPerson: Person;
    memberUserId: string;
    onClose: () => void;
    words: PageProfileWords;
}) {
    const [comparison, setComparison] = useState<Comparison | null>(null);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;

        async function load() {
            try {
                const response = await fetch(
                    `/api/app/profile/head-to-head?userId=${encodeURIComponent(memberUserId)}`
                );
                const payload = await response.json().catch(() => ({}));
                if (cancelled) return;
                if (!response.ok) {
                    setErrorMessage(payload.error ?? words.h2hUnavailableLine);
                    return;
                }
                setComparison(payload as Comparison);
            } catch {
                if (!cancelled) setErrorMessage(words.h2hUnavailableLine);
            }
        }

        load();
        return () => {
            cancelled = true;
        };
    }, [memberUserId, words.h2hUnavailableLine]);
    // Life Sim (contract section 9): Ark Score in place of Overall once both have one.
    // Ark 3.3 (docs/ark-spec.md section 7.6): the world score both sides, with no Overall fallback;
    // a side without one says so. Collection points stay in the sections below.
    const headline = {label: words.h2hArkScore, viewer: comparison?.viewer.arkScore ?? null, member: comparison?.member.arkScore ?? null};
    const bothScored = headline.viewer !== null && headline.member !== null;
    const scoreText = (value: number | null) => (value === null ? <span className="text-[13px] font-bold text-white/50">{words.h2hNotInArk}</span> : value);

    return (
        <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 md:items-center md:p-4"
            role="dialog"
            aria-modal="true"
            aria-label={words.h2hTitle}
        >
            <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden bg-black md: md:border md:border-white/10">
                <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
                    <h2 className="text-[17px] font-semibold text-white">{words.h2hTitle}</h2>
                    <CloseIconButton onClick={onClose} color={THEME.neon} label={words.close} />
                </header>

                <div className="min-h-0 flex-1 overflow-y-auto py-4">
                    {errorMessage ? (
                        <div className="px-6 py-16 text-center">
                            <p className="text-[17px] font-semibold text-white">{words.h2hUnavailableTitle}</p>
                            <p className="mt-2 text-sm text-white/[0.62]">{errorMessage}</p>
                        </div>
                    ) : !comparison ? (
                        <p className="px-6 py-16 text-center text-sm text-white/[0.62]">{words.h2hComparing}</p>
                    ) : (
                        <div className="flex flex-col gap-4">
                            <div className="flex items-center gap-2.5 px-4 text-[15px] font-extrabold text-white">
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                    <Avatar person={viewerPerson} />
                                    <div className="flex min-w-0 flex-col gap-0.5">
                                        <span className="text-[11px] font-semibold text-white/40">{words.h2hYou}</span>
                                        <span className="truncate">@{viewerPerson.username}</span>
                                    </div>
                                </div>
                                <span className="text-[11px] font-black" style={{color: THEME.neon}}>{words.h2hVs}</span>
                                <div className="flex min-w-0 flex-1 items-center justify-end gap-2.5">
                                    <div className="flex min-w-0 flex-col items-end gap-0.5">
                                        <span className="text-[11px] font-semibold text-white/40">{words.h2hThem}</span>
                                        <span className="truncate">@{memberPerson.username}</span>
                                    </div>
                                    <Avatar person={memberPerson} />
                                </div>
                            </div>

                            <div className="flex flex-col items-center gap-2.5 px-4 py-[18px]">
                                <p className="text-[11px] font-semibold text-white/40">{headline.label}</p>
                                <div className="flex w-full items-center text-[34px] font-black">
                                    <span style={{color: bothScored && headline.viewer! > headline.member! ? THEME.neon : "#ffffff"}} data-testid="head-to-head-viewer-ark">
                                        {scoreText(headline.viewer)}
                                    </span>
                                    <span className="mx-auto text-[10px] font-extrabold text-white/[0.62]">
                                        {!bothScored
                                            ? null
                                            : headline.viewer === headline.member
                                                ? words.h2hTied
                                                : fillProfileWords(words.h2hLeadsBy, {count: Math.abs(headline.viewer! - headline.member!)})}
                                    </span>
                                    <span style={{color: bothScored && headline.member! > headline.viewer! ? THEME.neon : "#ffffff"}} data-testid="head-to-head-member-ark">
                                        {scoreText(headline.member)}
                                    </span>
                                </div>
                            </div>

                            <ComparisonSection title={words.h2hCollection}>
                                <ComparisonRow label={words.h2hCollectorScore} viewer={comparison.viewer.collectorScore} member={comparison.member.collectorScore} />
                                <ComparisonRow label={words.h2hIndexedSpecies} viewer={comparison.viewer.indexedSpeciesCount} member={comparison.member.indexedSpeciesCount} />
                                <ComparisonRow label={words.h2hWildCaptures} viewer={comparison.viewer.wildObservationCount} member={comparison.member.wildObservationCount} />
                                <ComparisonRow label={words.h2hRareFinds} viewer={comparison.viewer.rareObservationCount} member={comparison.member.rareObservationCount} />
                                <ComparisonRow
                                    label={words.statDiscoveryDistance}
                                    viewer={comparison.viewer.discoveryDistanceMeters}
                                    member={comparison.member.discoveryDistanceMeters}
                                    viewerDisplay={comparison.viewer.discoveryDistanceMeters != null
                                        ? formatDiscoveryDistance(comparison.viewer.discoveryDistanceMeters)
                                        : null}
                                    memberDisplay={comparison.member.discoveryDistanceMeters != null
                                        ? formatDiscoveryDistance(comparison.member.discoveryDistanceMeters)
                                        : null}
                                />
                            </ComparisonSection>

                            <ComparisonSection title={words.averageTraits}>
                                <ComparisonRow label={words.traitDominance} viewer={comparison.viewer.averageDominance} member={comparison.member.averageDominance} />
                                <ComparisonRow label={words.traitSpeed} viewer={comparison.viewer.averageSpeed} member={comparison.member.averageSpeed} />
                                <ComparisonRow label={words.traitSize} viewer={comparison.viewer.averageSize} member={comparison.member.averageSize} />
                                <ComparisonRow label={words.traitIntelligence} viewer={comparison.viewer.averageIntelligence} member={comparison.member.averageIntelligence} />
                                <ComparisonRow label={words.traitRarity} viewer={comparison.viewer.averageRarity} member={comparison.member.averageRarity} />
                            </ComparisonSection>

                            <ComparisonSection title={words.h2hSets}>
                                <ComparisonRow label={words.h2hPowerSets} viewer={comparison.viewer.powerSetScore} member={comparison.member.powerSetScore} />
                            </ComparisonSection>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
