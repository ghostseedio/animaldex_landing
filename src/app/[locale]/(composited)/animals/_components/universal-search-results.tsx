"use client";

/* eslint-disable @next/next/no-img-element -- ready-made drawings from the artwork route */
import {type ReactNode, useEffect, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {besidesLesson} from "@/lib/lesson-lines";
import {
    UniversalSearchDynamicsBand,
    UniversalSearchTrialRow
} from "@/app/[locale]/(composited)/animals/_components/universal-search-animal-layers";
import type {
    UniversalSearchIntent,
    UniversalSearchResponse,
    UniversalSearchSpeciesHit,
    UniversalSearchStatPreset
} from "@/data/universal-search";

export type UniversalSearchResultsCopy = {
    loading: string;
    loadingHint: string;
    errorTitle: string;
    errorBody: string;
    rateLimited: string;
    emptyTitle: string;
    emptyBody: string;
    retry: string;
    previewTitle: string;
    speciesTitle: string;
    comparisonsTitle: string;
    locationsTitle: string;
    learnTitle: string;
    factsTitle: string;
    helpTitle: string;
    viewOnMaps: string;
    poweredNote: string;
};

type UniversalSearchResultsProps = {
    query: string;
    locale: string;
    previewSpecies: Array<{slug: string; pageSlug: string; name: string; scientificName: string; category: string}>;
    copy: UniversalSearchResultsCopy;
};

/** Mirrors `databaseSpeciesCanonicalSlug`: catalog slugs carry a dex-number suffix. */
function resolveSpeciesSlug(hit: UniversalSearchSpeciesHit) {
    const raw = hit.landing_page_slug?.trim()
        || hit.normalized_identity_key?.trim().replace(/_/g, "-")
        || "";
    if (!raw) return null;

    const suffix = hit.animaldex_number ? `-${hit.animaldex_number}` : "";
    const slug = suffix && raw.endsWith(suffix) ? raw.slice(0, -suffix.length) : raw;
    return slug || null;
}

/** Null until the animal has a page: the live catalog lists it before then. */
function resolveSpeciesHref(hit: UniversalSearchSpeciesHit) {
    return hit.page_slug ? `/animals/${hit.page_slug}` : null;
}

/**
 * Mirrors `AnimalDexSortOption.catalogListStatChip` on iOS: a stat-preset search
 * ("fastest animals") labels every hit with the stat that ranked it, value included.
 */
const STAT_PRESET_CHIPS: Record<UniversalSearchStatPreset, {
    label: string;
    key: keyof UniversalSearchSpeciesHit;
}> = {
    fastest: {label: "Speed", key: "speed"},
    slowest: {label: "Speed", key: "speed"},
    rarest: {label: "Rarity", key: "rarity"},
    strongest: {label: "Dominance", key: "dominance"},
    smartest: {label: "Intelligence", key: "intelligence"},
    biggest: {label: "Size", key: "size"},
    smallest: {label: "Size", key: "size"},
    longestLived: {label: "Lifespan", key: "lifespan_estimate"},
    shortestLived: {label: "Lifespan", key: "lifespan_estimate"},
    mostCaptures: {label: "Captures", key: "public_capture_count"}
};

/** The edge function reports which field matched; these are its internal labels. */
const MATCH_REASON_LABELS: Record<string, string> = {
    principle: "Principle match",
    lesson: "Lesson match",
    expression: "Expression match",
    biology: "Biology match",
    motto: "Motto match",
    application: "Application match",
    subtitle: "Story match",
    "best for": "Best for match",
    name: "Name match"
};

function resolveStatPresets(intent: UniversalSearchIntent | null): UniversalSearchStatPreset[] {
    if (!intent) return [];
    const presets = intent.stat_presets?.length
        ? intent.stat_presets
        : intent.stat_preset ? [intent.stat_preset] : [];
    return presets.filter((preset) => preset in STAT_PRESET_CHIPS).slice(0, 3);
}

function getStatChips(hit: UniversalSearchSpeciesHit, presets: UniversalSearchStatPreset[]) {
    return presets.flatMap((preset) => {
        const meta = STAT_PRESET_CHIPS[preset];
        const raw = hit[meta.key];
        if (raw == null || raw === "") return [];

        const value = typeof raw === "number"
            ? `${Number.isInteger(raw) ? raw : raw.toFixed(1)}`
            : String(raw);

        return [{label: meta.label, value}];
    });
}

/** The animal's drawing, or its first letter. Its name stands beside it, so the picture says nothing of its own. */
function Drawing({slug, name}: {slug: string | null; name: string}) {
    const [failed, setFailed] = useState(false);

    if (!slug || failed) {
        return <span aria-hidden="true" className="grid h-[64px] w-[64px] shrink-0 place-items-center rounded-control bg-white/[0.06] font-display text-2xl font-bold text-ink-300">{name.charAt(0)}</span>;
    }
    return <img src={getSpeciesArtworkRoute(slug, 160)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

function Part({title, children}: {title: string; children: ReactNode}) {
    return (
        <section>
            <h2 className="part-title-sm mb-3">{title}</h2>
            {children}
        </section>
    );
}

/** A result that opens a page is a link; one without a page yet is only words. */
function Hit({href, children}: {href: string | null; children: ReactNode}) {
    return href ? <Link href={href}>{children}</Link> : <div className="flex items-center gap-4 py-3">{children}</div>;
}

export default function UniversalSearchResults({
    query,
    locale,
    previewSpecies,
    copy
}: UniversalSearchResultsProps) {
    const [data, setData] = useState<UniversalSearchResponse | null>(null);
    const [status, setStatus] = useState<"loading" | "ready" | "error" | "rate-limited">("loading");
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        setStatus("loading");
        setData(null);

        (async () => {
            try {
                const response = await fetch("/api/animals/search", {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({query, locale})
                });

                if (cancelled) return;

                if (response.status === 429) {
                    setStatus("rate-limited");
                    return;
                }
                if (!response.ok) {
                    setStatus("error");
                    return;
                }

                const payload = (await response.json()) as UniversalSearchResponse;
                if (cancelled) return;
                setData(payload);
                setStatus("ready");
            } catch {
                if (!cancelled) setStatus("error");
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [attempt, locale, query]);

    if (status === "loading") {
        return (
            <div className="flex flex-col gap-8">
                <div role="status">
                    <progress aria-label={copy.loading} className="block w-full max-w-[48rem] accent-[#A7F432]" />
                    <p className="mt-3 font-semibold text-white">{copy.loading}</p>
                    <p className="text-ink-300">{copy.loadingHint}</p>
                </div>

                {previewSpecies.length ? (
                    <Part title={copy.previewTitle}>
                        <ul className="picks">
                            {previewSpecies.map((item) => (
                                <li key={item.slug}>
                                    <Hit href={`/animals/${item.pageSlug}`}>
                                        <Drawing slug={item.slug} name={item.name} />
                                        <div className="min-w-0">
                                            <h3>{item.name}</h3>
                                            <p><i>{item.scientificName}</i></p>
                                        </div>
                                    </Hit>
                                </li>
                            ))}
                        </ul>
                    </Part>
                ) : null}
            </div>
        );
    }

    if (status === "error" || status === "rate-limited") {
        return (
            <div role="alert" className="max-w-[44rem]">
                <h2 className="part-title-sm">{copy.errorTitle}</h2>
                <p className="part-intro">{status === "rate-limited" ? copy.rateLimited : copy.errorBody}</p>
                {status === "error" ? (
                    <button type="button" onClick={() => setAttempt((value) => value + 1)} className="btn btn-main mt-5">{copy.retry}</button>
                ) : null}
            </div>
        );
    }

    if (!data) return null;

    const statPresets = resolveStatPresets(data.intent);

    const hasAnything = Boolean(
        data.brief
        || data.species.length
        || data.comparisons.length
        || data.locations.length
        || data.learn.length
        || data.facts.length
        || data.help.length
        || data.dynamics.length
        || data.trials.length
    );

    /** The animal's own page, which is where a Trial is taken and Explore lives. */
    const speciesHrefForProfile = (speciesProfileId: string, displayName: string) => {
        const hit = data.species.find((item) => item.species_profile_id === speciesProfileId);
        return hit ? resolveSpeciesHref(hit) : displayName ? `/animals/search?q=${encodeURIComponent(displayName)}` : null;
    };

    // What the query asked for leads: "frequency of a dog" opens on its
    // System Dynamics, "lion trials" on its Trials. Without a focus the first
    // dynamics band and two Trials follow the ranked results.
    const dynamicsSection = (limit?: number) => data.dynamics.length ? (
        <Part title="System Dynamics">
            <div className="rows max-w-[44rem]">
                {data.dynamics.slice(0, limit ?? data.dynamics.length).map((hit) => (
                    <UniversalSearchDynamicsBand key={hit.species_profile_id} hit={hit} href={speciesHrefForProfile(hit.species_profile_id, hit.display_name)} />
                ))}
            </div>
        </Part>
    ) : null;
    const trialsSection = (limit?: number) => data.trials.length ? (
        <Part title="Trials">
            <div className="rows max-w-[44rem]">
                {data.trials.slice(0, limit ?? data.trials.length).map((hit) => (
                    <UniversalSearchTrialRow key={hit.trial_id} hit={hit} href={speciesHrefForProfile(hit.species_profile_id, hit.display_name)} />
                ))}
            </div>
        </Part>
    ) : null;

    if (!hasAnything) {
        return (
            <div className="max-w-[44rem]">
                <h2 className="part-title-sm">{copy.emptyTitle}</h2>
                <p className="part-intro">{copy.emptyBody}</p>
            </div>
        );
    }

    return (
        <div className="flex flex-col gap-10">
            {data.brief ? (
                <section className="max-w-[44rem]">
                    <h2 className="part-title-sm">{data.brief.title}</h2>
                    <p className="mt-2 text-[1.0625rem] leading-7 text-ink-100">{data.brief.summary}</p>
                    {data.brief.bullets.length ? (
                        <ul className="mt-3 list-disc space-y-1.5 pl-5 leading-7 text-ink-200 marker:text-primary-300">
                            {data.brief.bullets.map((bullet) => <li key={bullet}>{bullet}</li>)}
                        </ul>
                    ) : null}
                    {/* Where the answer comes from: an answer written by AI says so. */}
                    <p className="label-sm mt-3">{data.brief.source === "ai_general" ? "AI answer" : "Field brief"}</p>
                </section>
            ) : null}

            {data.focus === "system_dynamics" ? dynamicsSection() : null}
            {data.focus === "trials" ? trialsSection() : null}

            {data.species.length ? (
                <Part title={copy.speciesTitle}>
                    <ul className="picks">
                        {data.species.map((hit) => {
                            const stats = getStatChips(hit, statPresets);
                            // The stats already say what ranked the animal; the match label for one would only repeat it.
                            const reasons = (hit.match_reasons ?? [])
                                .filter((reason) => !stats.some((stat) => stat.label.toLowerCase() === reason.trim().toLowerCase()))
                                .map((reason) => MATCH_REASON_LABELS[reason.trim().toLowerCase()] ?? reason)
                                .slice(0, 2);
                            const small = [...stats.map((stat) => `${stat.label} ${stat.value}`), ...reasons].join(" · ");
                            const line = hit.species_subtitle || hit.core_lesson;

                            return (
                                <li key={`${hit.display_name}-${hit.species_profile_id ?? ""}`}>
                                    <Hit href={resolveSpeciesHref(hit)}>
                                        <Drawing slug={resolveSpeciesSlug(hit)} name={hit.display_name} />
                                        <div className="min-w-0">
                                            <h3>{hit.display_name}</h3>
                                            {line ? <p className="line-clamp-2">{line}</p> : hit.scientific_name ? <p><i>{hit.scientific_name}</i></p> : null}
                                            {small ? <span className="label-sm mt-0.5 block">{small}</span> : null}
                                        </div>
                                    </Hit>
                                </li>
                            );
                        })}
                    </ul>
                </Part>
            ) : null}

            {data.focus == null ? dynamicsSection(1) : null}
            {data.focus == null ? trialsSection(2) : null}

            {data.comparisons.length ? (
                <Part title={copy.comparisonsTitle}>
                    <ul className="rows max-w-[44rem]">
                        {data.comparisons.flatMap((hit) => hit.page_path ? [(
                            <li key={hit.page_path}>
                                <Link href={hit.page_path} className="row">
                                    <span className="min-w-0">
                                        <span className="block text-[1.0625rem] font-semibold text-white">{hit.animal_a_name} vs {hit.animal_b_name}</span>
                                        {hit.quick_verdict ? <span className="mt-0.5 line-clamp-2 text-[0.9375rem] leading-6 text-ink-300">{hit.quick_verdict}</span> : null}
                                    </span>
                                </Link>
                            </li>
                        )] : [])}
                    </ul>
                </Part>
            ) : null}

            {data.locations.length ? (
                <Part title={copy.locationsTitle}>
                    <ul className="rows max-w-[44rem]">
                        {data.locations.map((hit) => (
                            <li key={`${hit.name}-${hit.latitude ?? 0}`} className="py-4">
                                <h3 className="font-sans text-[1.0625rem] font-semibold text-white">
                                    {hit.name}
                                    {hit.approx_distance_label ? <span className="font-medium text-ink-300"> · {hit.approx_distance_label}</span> : null}
                                </h3>
                                {hit.notes ? <p className="mt-1 leading-7 text-ink-200">{hit.notes}</p> : null}
                                {hit.matched_animal_names.length || hit.notable_animal_names.length ? (
                                    <p className="mt-1 text-[0.9375rem] text-ink-300">
                                        {(hit.matched_animal_names.length ? hit.matched_animal_names : hit.notable_animal_names).slice(0, 6).join(", ")}
                                    </p>
                                ) : null}
                                {hit.google_maps_uri ? (
                                    <a href={hit.google_maps_uri} target="_blank" rel="noopener noreferrer nofollow" className="link mt-2 inline-block">{copy.viewOnMaps}</a>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </Part>
            ) : null}

            {data.learn.length ? (
                <Part title={copy.learnTitle}>
                    <ul className="rows max-w-[44rem]">
                        {data.learn.map((hit) => (
                            <li key={`${hit.title}-${hit.display_name}`} className="py-4">
                                <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{hit.title}</h3>
                                {hit.subtitle ? <p className="mt-0.5 text-[0.9375rem] text-ink-300">{hit.subtitle}</p> : null}
                                {besidesLesson(hit.principle_expression, hit.subtitle) ? <p className="mt-1 leading-7 text-ink-200">{hit.principle_expression}</p> : null}
                                {hit.short_motto ? <p className="mt-1 font-semibold text-ink-100">“{hit.short_motto}”</p> : null}
                            </li>
                        ))}
                    </ul>
                </Part>
            ) : null}

            {data.facts.length ? (
                <Part title={copy.factsTitle}>
                    <ul className="rows max-w-[44rem]">
                        {data.facts.map((hit) => (
                            <li key={`fact-${hit.display_name}`} className="py-4">
                                <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{hit.display_name}</h3>
                                {hit.species_spotlight ? <p className="mt-1 leading-7 text-ink-200">{hit.species_spotlight}</p> : null}
                                <dl className="mt-2 space-y-1 leading-7">
                                    {[
                                        ["Habitat", hit.typical_habitat],
                                        ["Diet", hit.diet_summary],
                                        ["Predators", hit.predators_summary],
                                        ["Lifespan", hit.lifespan_estimate],
                                        ["Where to look", hit.where_to_look]
                                    ].filter(([, value]) => Boolean(value)).map(([label, value]) => (
                                        <div key={label}>
                                            <dt className="inline font-semibold text-ink-300">{label}: </dt>
                                            <dd className="inline text-ink-200">{value}</dd>
                                        </div>
                                    ))}
                                </dl>
                                {hit.interesting_facts.length ? (
                                    <ul className="mt-2 list-disc space-y-1 pl-5 leading-7 text-ink-200 marker:text-primary-300">
                                        {hit.interesting_facts.slice(0, 3).map((fact) => <li key={fact}>{fact}</li>)}
                                    </ul>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </Part>
            ) : null}

            {data.help.length ? (
                <Part title={copy.helpTitle}>
                    <div className="max-w-[44rem] border-t border-white/10">
                        {data.help.map((hit) => (
                            <details key={hit.id} className="fold">
                                <summary><h3>{hit.title}</h3></summary>
                                <p>{hit.summary}</p>
                            </details>
                        ))}
                    </div>
                </Part>
            ) : null}

            <p className="text-[0.9375rem] text-ink-300">{copy.poweredNote}</p>
        </div>
    );
}
