"use client";

import {type FormEvent, useEffect, useId, useRef, useState} from "react";
import Link from "@/app/[locale]/_components/link";
import {getSpeciesArtworkRoute} from "@/data/species-artwork";
import {fillHybrids, hybridsStatLabel, splitHybridsLink, type PageHybridsWords} from "@/lib/page-hybrids-words";

type PickedSpecies = {slug: string; name: string; principle: string};

/** One of the two fields: what stands in it, and the animal picked for it. */
type Side = {text: string; animal: PickedSpecies | null};

type FusionResult = {
    href: string | null;
    entry: {slug: string; name: string; expression: string; receiverPrinciple: string; donorPrinciple: string; scenarioTags: string[]; primaryStat: string | null; secondaryStat: string | null; boostPrimary: number; boostSecondary: number};
    receiver: {slug: string; name: string};
    donor: {slug: string; name: string};
};

type FuseState =
    | {kind: "idle"}
    | {kind: "result"; result: FusionResult}
    | {kind: "fusing"}
    | {kind: "sign-in"; hybrid: {title: string; href: string} | null}
    | {kind: "error"; message: string};

const EMPTY: Side = {text: "", animal: null};
const picked = (animal: PickedSpecies | null | undefined): Side => animal ? {text: animal.name, animal} : EMPTY;

async function searchSpecies(text: string, signal?: AbortSignal): Promise<PickedSpecies[]> {
    const response = await fetch(`/api/animal-fusions/species?q=${encodeURIComponent(text)}`, {signal});
    return ((await response.json()) as {species?: PickedSpecies[]}).species ?? [];
}

/** A name typed in full, without a tap on a suggestion, is as good as a picked one. */
async function animalOf(side: Side): Promise<PickedSpecies | null> {
    const name = side.text.trim().toLowerCase();
    return side.animal ?? (await searchSpecies(name)).find((species) => species.name.toLowerCase() === name) ?? null;
}

/** The API's error codes, as the words that explain them. */
function errorMessages(words: PageHybridsWords): Record<string, string> {
    return {
        same_animal: words.fuseErrorSameAnimal,
        unknown_animal: words.fuseErrorUnknownAnimal,
        rate_limited: words.fuseErrorRateLimited,
        generation_unavailable: words.fuseErrorUnavailable,
        principle_missing: words.fuseErrorPrincipleMissing
    };
}

function Picture({slug, className = "h-[56px] w-[56px]"}: {slug?: string; className?: string}) {
    const look = `shrink-0 rounded-control bg-white/[0.06] object-contain p-1 ${className}`;
    // eslint-disable-next-line @next/next/no-img-element
    return slug ? <img src={getSpeciesArtworkRoute(slug, 96)} alt="" width={56} height={56} loading="lazy" className={look} /> : <span aria-hidden="true" className={look} />;
}

function SpeciesPicker({name, label, hint, side, onChange, words}: {name: string; label: string; hint: string; side: Side; onChange: (side: Side) => void; words: PageHybridsWords}) {
    const id = useId();
    const field = useRef<HTMLInputElement>(null);
    const [results, setResults] = useState<PickedSpecies[]>([]);
    const text = side.text.trim();
    const wanted = side.animal || text.length < 2 ? "" : text;

    useEffect(() => {
        if (!wanted) {
            setResults([]);
            return undefined;
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => {
            searchSpecies(wanted, controller.signal).then(setResults).catch(() => undefined);
        }, 150);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [wanted]);

    return (
        <div className="min-w-0">
            <div className="flex items-end gap-3">
                <Picture slug={side.animal?.slug} className="h-[3.25rem] w-[3.25rem]" />
                <div className="min-w-0 flex-1">
                    <label htmlFor={id} className="label">{label}</label>
                    <input
                        ref={field}
                        id={id}
                        name={name}
                        required
                        value={side.text}
                        onChange={(event) => onChange({text: event.target.value, animal: null})}
                        placeholder={words.fuseSearchPlaceholder}
                        autoComplete="off"
                        aria-describedby={`${id}-hint`}
                        toolparamdescription={`${hint}: the full name of an animal, such as African Pygmy Hedgehog`}
                        className="field mt-1"
                    />
                </div>
            </div>
            <p id={`${id}-hint`} aria-live="polite" className="label-sm mt-1.5">{side.animal ? fillHybrids(words.fusePower, {principle: side.animal.principle}) : hint}</p>
            {results.length > 0 ? (
                <ul className="mt-2 max-h-72 divide-y divide-white/10 overflow-y-auto">
                    {results.map((species) => (
                        <li key={species.slug}>
                            <button
                                type="button"
                                onClick={(event) => {
                                    onChange(picked(species));
                                    // Picked with the keyboard: back to the field, which now says the animal.
                                    if (event.detail === 0) field.current?.focus();
                                }}
                                className="flex min-h-[3.5rem] w-full items-center gap-3 py-1 text-start hover:bg-white/[0.04]"
                            >
                                <Picture slug={species.slug} className="h-[48px] w-[48px]" />
                                <span>
                                    <span className="block font-semibold leading-5 text-white">{species.name}</span>
                                    <span className="block text-sm text-ink-300">{species.principle}</span>
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            ) : null}
        </div>
    );
}

function FusionResultCard({result, words}: {result: FusionResult; words: PageHybridsWords}) {
    const {entry, receiver, donor} = result;
    const boosts = [
        entry.primaryStat && entry.boostPrimary > 0 ? `+${entry.boostPrimary} ${hybridsStatLabel(words, entry.primaryStat)}` : null,
        entry.secondaryStat && entry.boostSecondary > 0 ? `+${entry.boostSecondary} ${hybridsStatLabel(words, entry.secondaryStat)}` : null
    ].filter(Boolean);

    return (
        <div className="mt-6 flex max-w-2xl flex-col gap-3 border-t border-white/10 pt-6">
            <div className="flex gap-2">
                <Picture slug={receiver.slug} className="h-[96px] w-[96px]" />
                <Picture slug={donor.slug} className="h-[96px] w-[96px]" />
            </div>
            <p className="label">{receiver.name} + {donor.name}</p>
            <h3 className="part-title">{entry.name}</h3>
            <p className="text-lg leading-7 text-ink-100">{entry.expression}</p>
            <p className="text-ink-300">
                {fillHybrids(words.fuseResultLearns, {receiver: receiver.name, receiverPrinciple: entry.receiverPrinciple, donor: donor.name, donorPrinciple: entry.donorPrinciple})}
                {boosts.length > 0 ? ` ${boosts.join(" · ")}.` : ""}
            </p>
            {result.href ? null : <p className="text-[0.9375rem] text-ink-300">{words.fuseResultNew}</p>}
        </div>
    );
}

/**
 * Pick two animals and fuse them with the app's Principle Fusion. A pair with
 * its own page opens it; a pair fused since the last site update shows here,
 * with a `?fusion=` link that reopens it. A new pair needs a signed-in viewer
 * because it costs an AI call. `?receiver=&donor=` prefills the pickers.
 */
export default function AnimalFuseTool({words}: {words: PageHybridsWords}) {
    const [receiver, setReceiver] = useState<Side>(EMPTY);
    const [donor, setDonor] = useState<Side>(EMPTY);
    const [state, setState] = useState<FuseState>({kind: "idle"});

    function showResult(result: FusionResult) {
        setState({kind: "result", result});
        const url = new URL(window.location.href);
        url.searchParams.delete("receiver");
        url.searchParams.delete("donor");
        url.searchParams.set("fusion", result.entry.slug);
        url.hash = "fuse";
        window.history.replaceState(window.history.state, "", url);
    }

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const fusionSlug = params.get("fusion");
        if (fusionSlug) {
            fetch(`/api/animal-fusions?slug=${encodeURIComponent(fusionSlug)}`)
                .then((response) => (response.ok ? response.json() : null))
                .then((data: FusionResult | null) => {
                    if (!data) return;
                    if (data.href) {
                        window.location.replace(data.href);
                        return;
                    }
                    setReceiver(picked({...data.receiver, principle: data.entry.receiverPrinciple}));
                    setDonor(picked({...data.donor, principle: data.entry.donorPrinciple}));
                    setState({kind: "result", result: data});
                    document.getElementById("fuse")?.scrollIntoView();
                })
                .catch(() => undefined);
            return;
        }

        const slugs = [params.get("receiver"), params.get("donor")];
        if (!slugs[0] || !slugs[1]) return;

        fetch(`/api/animal-fusions/species?slugs=${encodeURIComponent(slugs.join(","))}`)
            .then((response) => response.json())
            .then((data: {species?: PickedSpecies[]}) => {
                const bySlug = new Map((data.species ?? []).map((species) => [species.slug, species]));
                setReceiver(picked(bySlug.get(slugs[0]!)));
                setDonor(picked(bySlug.get(slugs[1]!)));
            })
            .catch(() => undefined);
    }, []);

    async function fuse(event: FormEvent) {
        event.preventDefault();
        if (state.kind === "fusing") return;
        setState({kind: "fusing"});
        try {
            const [learner, teacher] = await Promise.all([animalOf(receiver), animalOf(donor)]);
            if (!learner || !teacher) {
                setState({kind: "error", message: words.fuseErrorUnknownAnimal});
                return;
            }
            setReceiver(picked(learner));
            setDonor(picked(teacher));
            const response = await fetch("/api/animal-fusions", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({receiver: learner.slug, donor: teacher.slug})
            });
            const data = (await response.json()) as Partial<FusionResult> & {error?: string; hybrid?: {title: string; href: string} | null};
            if (response.ok && data.href) {
                window.location.assign(data.href);
                return;
            }
            if (response.ok && data.entry && data.receiver && data.donor) {
                showResult(data as FusionResult);
                return;
            }
            if (response.status === 401) {
                setState({kind: "sign-in", hybrid: data.hybrid ?? null});
                return;
            }
            setState({kind: "error", message: errorMessages(words)[data.error ?? ""] ?? words.fuseErrorGeneric});
        } catch {
            setState({kind: "error", message: words.fuseErrorGeneric});
        }
    }

    const [signInBefore, signInAfter] = splitHybridsLink(words.fuseSignInPrompt);
    const [orReadBefore, orReadAfter] = splitHybridsLink(words.fuseOrRead);
    const nextPath = receiver.animal && donor.animal ? `/animal-hybrids?receiver=${receiver.animal.slug}&donor=${donor.animal.slug}#fuse` : "/animal-hybrids#fuse";

    return (
        <section id="fuse" className="box scroll-mt-28 md:p-8">
            <h2 className="part-title">{words.fuseTitle}</h2>
            {/* (`dialog`: sent before the script is there it goes nowhere, and both animals stay.) */}
            <form
                method="dialog"
                toolname="fuse_two_animals"
                tooldescription="Fuse two real animals and read which lesson the first one learns from the second. The order matters."
                onSubmit={fuse}
                className="mt-4 grid gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
            >
                <SpeciesPicker name="learner" label={words.fuseLearner} hint={words.fuseLearnerHint} side={receiver} onChange={setReceiver} words={words} />
                <button
                    type="button"
                    onClick={() => {
                        setReceiver(donor);
                        setDonor(receiver);
                    }}
                    disabled={receiver === EMPTY && donor === EMPTY}
                    className="btn-icon justify-self-center md:mt-9"
                    aria-label={words.fuseSwapLabel}
                >
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 rotate-90 md:rotate-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4" />
                    </svg>
                </button>
                <SpeciesPicker name="teacher" label={words.fuseTeacher} hint={words.fuseTeacherHint} side={donor} onChange={setDonor} words={words} />
                <button type="submit" aria-disabled={state.kind === "fusing"} className="btn btn-main mt-2 md:col-span-3 md:min-w-[10rem] md:justify-self-start">
                    {state.kind === "fusing" ? words.fusing : words.fuseButton}
                </button>
            </form>

            <div aria-live="polite">
                {state.kind === "sign-in" ? (
                    <p className="mt-4 text-ink-200">
                        {signInBefore}
                        <Link href={`/account?next=${encodeURIComponent(nextPath)}`} className="link">{words.fuseSignInLink}</Link>
                        {signInAfter}
                        {state.hybrid ? (
                            <>
                                {" "}{orReadBefore}
                                <Link href={state.hybrid.href} className="link">{state.hybrid.title}</Link>
                                {orReadAfter}
                            </>
                        ) : null}
                    </p>
                ) : null}
                {state.kind === "error" ? <p className="mt-4 text-red-300">{state.message}</p> : null}
                {state.kind === "result" ? <FusionResultCard result={state.result} words={words} /> : null}
            </div>

            <p className="mt-5 max-w-2xl text-[0.9375rem] leading-6 text-ink-300">{words.fuseLead}</p>
        </section>
    );
}
