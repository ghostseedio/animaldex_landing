"use client";

import dynamic from "next/dynamic";
import {type FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState} from "react";

const MAP_SIZE = "h-[18rem] w-full md:h-[24rem]";

const NearbyRouteMap = dynamic(
    () => import("@/app/[locale]/(composited)/locations/_components/nearby-route-map"),
    {ssr: false, loading: () => <div className={`${MAP_SIZE} animate-pulse rounded-control bg-white/[0.06]`} />}
);

export type NearbyExplorerCopy = {
    locationLabel: string;
    locationPlaceholder: string;
    useMyLocation: string;
    locating: string;
    locationDenied: string;
    noPlacesFound: string;
    animalLabel: string;
    animalPlaceholder: string;
    findButton: string;
    findingButton: string;
    guideLoading: string;
    guideTitle: string;
    bandsTitle: string;
    venuesTitle: string;
    openNow: string;
    resultTitle: string;
    likelihoodLabel: string;
    distanceLabel: string;
    directionsButton: string;
    tipsTitle: string;
    safetyTitle: string;
    errorMessage: string;
    rateLimited: string;
    /** What to do first, while no place is set. */
    start: string;
    scopeLabels: Record<string, string>;
};

type Place = {label: string; latitude: number; longitude: number; countryCode: string | null};

type Guide = {
    placeSummary: string;
    animals: Array<{
        commonName: string;
        scientificName: string | null;
        notes: string | null;
        likelihood: string;
        bandKey: string;
        bandLabel: string;
    }>;
    venues: Array<{
        name: string;
        kind: string;
        notes: string | null;
        approxDistanceLabel: string | null;
        googleMapsUri: string | null;
        googlePhotoUri: string | null;
        latitude: number | null;
        longitude: number | null;
        notableAnimals: string[];
        openNow: boolean | null;
    }>;
};

type LookupResult = {
    animalName: string;
    placeName: string;
    latitude: number;
    longitude: number;
    likelihood: string;
    distanceScope: string;
    reason: string;
    safetyNote: string | null;
    distanceKm: number;
    bearing: string;
};

type NearbyWildlifeExplorerProps = {
    locale: string;
    animalNames: string[];
    copy: NearbyExplorerCopy;
};

const STORAGE_KEY = "animaldex.locations.origin.v1";
const NO_PLACES: {typed: string; places: Place[]} = {typed: "", places: []};
/** What was found under a field: buttons in the page, not a menu over it. */
const FINDS = "mt-2 flex flex-wrap gap-2 [&>li]:max-w-full [&_button]:max-w-full [&_button]:[text-align:start]";
const SMALL = "text-[0.9375rem] leading-6 text-ink-300";

/** The places of that name. Null: no answer, because the reader is offline or typed on. */
async function searchPlaces(typed: string, signal?: AbortSignal): Promise<Place[] | null> {
    try {
        const response = await fetch(`/api/locations/geocode?q=${encodeURIComponent(typed)}`, {signal});
        if (!response.ok) return null;
        return ((await response.json()) as {places?: Place[]}).places ?? [];
    } catch {
        return null;
    }
}

/** Two fields and a button: where you are, which animal. The answer, the map and what lives around you come under them. */
export default function NearbyWildlifeExplorer({locale, animalNames, copy}: NearbyWildlifeExplorerProps) {
    const id = useId();
    const animalInput = useRef<HTMLInputElement | null>(null);
    const [place, setPlace] = useState<Place | null>(null);
    const [placeText, setPlaceText] = useState("");
    const [placeFinds, setPlaceFinds] = useState(NO_PLACES);
    const [locating, setLocating] = useState(false);
    const [locationError, setLocationError] = useState<string | null>(null);

    const [animalText, setAnimalText] = useState("");
    /** The name that was picked or looked up: nothing more to suggest for it. */
    const [animalSettled, setAnimalSettled] = useState("");
    const [animalHits, setAnimalHits] = useState<Array<{slug: string; name: string; scientificName: string; artworkUrl: string}>>([]);
    const [guide, setGuide] = useState<Guide | null>(null);
    const [guideLoading, setGuideLoading] = useState(false);
    const [result, setResult] = useState<LookupResult | null>(null);
    const [lookupState, setLookupState] = useState<"idle" | "loading" | "error" | "rate-limited">("idle");

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (!raw) return;
            const stored = JSON.parse(raw) as Place;
            setPlace(stored);
            setPlaceText(stored.label);
        } catch {
            // Ignore unreadable storage.
        }
    }, []);

    const choosePlace = useCallback((next: Place) => {
        // The same place again leaves its guide alone, also one that is still on its way.
        setPlace((now) => now?.label === next.label && now.latitude === next.latitude && now.longitude === next.longitude ? now : next);
        setPlaceText(next.label);
        setPlaceFinds(NO_PLACES);
        setLocationError(null);
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            // Non-fatal.
        }
    }, []);

    // Pull the ambient guide whenever the origin changes, like the app's tab does.
    useEffect(() => {
        if (!place) return;
        let cancelled = false;
        setGuideLoading(true);
        setGuide(null);

        (async () => {
            try {
                const response = await fetch("/api/locations/nearby", {
                    method: "POST",
                    headers: {"Content-Type": "application/json"},
                    body: JSON.stringify({
                        latitude: place.latitude,
                        longitude: place.longitude,
                        placeLabel: place.label,
                        countryCode: place.countryCode,
                        locale
                    })
                });
                if (!response.ok) return;
                const found = (await response.json()) as Guide;
                if (!cancelled) setGuide(found);
            } catch {
                // Guide is supplementary; the animal search still works.
            } finally {
                if (!cancelled) setGuideLoading(false);
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [locale, place]);

    // Suggest places as the visitor types instead of making them hit enter.
    useEffect(() => {
        const typed = placeText.trim();
        if (typed === place?.label || typed.length < 3) {
            setPlaceFinds(NO_PLACES);
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            const places = await searchPlaces(typed, controller.signal);
            if (!places || controller.signal.aborted) return;
            setPlaceFinds({typed, places});
            setLocationError(places.length ? null : copy.noPlacesFound);
        }, 320);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [copy.noPlacesFound, place, placeText]);

    // Animal suggestions over the whole catalog, local matches first so the
    // list never sits empty while the request is in flight.
    useEffect(() => {
        const typed = animalText.trim();
        if (typed.length < 2 || animalText === animalSettled) {
            setAnimalHits([]);
            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(
                    `/api/comparisons/animals?q=${encodeURIComponent(typed)}&limit=8`,
                    {signal: controller.signal}
                );
                if (!response.ok) return;
                const payload = (await response.json()) as {
                    animals?: Array<{slug: string; name: string; scientificName: string; artworkUrl: string}>;
                };
                setAnimalHits(payload.animals ?? []);
            } catch {
                // Local matches still stand.
            }
        }, 200);

        return () => {
            controller.abort();
            window.clearTimeout(timer);
        };
    }, [animalSettled, animalText]);

    const useBrowserLocation = useCallback(() => {
        if (!navigator.geolocation) {
            setLocationError(copy.locationDenied);
            return;
        }
        setLocating(true);
        setLocationError(null);

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const {latitude, longitude} = position.coords;
                try {
                    const response = await fetch(`/api/locations/geocode?lat=${latitude}&lon=${longitude}`);
                    const payload = (await response.json()) as {places?: Place[]};
                    const resolved = payload.places?.[0];
                    choosePlace(resolved ?? {
                        label: `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
                        latitude,
                        longitude,
                        countryCode: null
                    });
                } catch {
                    choosePlace({
                        label: `${latitude.toFixed(3)}, ${longitude.toFixed(3)}`,
                        latitude,
                        longitude,
                        countryCode: null
                    });
                } finally {
                    setLocating(false);
                }
            },
            () => {
                setLocating(false);
                setLocationError(copy.locationDenied);
            },
            {timeout: 10000, maximumAge: 300000}
        );
    }, [choosePlace, copy.locationDenied]);

    const findAnimal = async (origin: Place, animalName: string) => {
        setLookupState("loading");
        setResult(null);

        try {
            const response = await fetch("/api/locations/animal-lookup", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({
                    latitude: origin.latitude,
                    longitude: origin.longitude,
                    animalName,
                    placeLabel: origin.label,
                    locale
                })
            });

            if (response.status === 429) {
                setLookupState("rate-limited");
                return;
            }
            if (!response.ok) {
                setLookupState("error");
                return;
            }

            setResult((await response.json()) as LookupResult);
            setLookupState("idle");
        } catch {
            setLookupState("error");
        }
    };

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const typed = placeText.trim();
        let origin = place;
        // A place typed but not picked: the first one of that name.
        if (typed !== place?.label) {
            const places = placeFinds.typed === typed ? placeFinds.places : await searchPlaces(typed);
            origin = places?.[0] ?? null;
            if (origin) choosePlace(origin);
            else setLocationError(copy.noPlacesFound);
        }
        if (!origin) return;
        const animalName = animalText.trim();
        if (!animalName) {
            animalInput.current?.focus();
            return;
        }
        setAnimalSettled(animalText);
        await findAnimal(origin, animalName);
    };

    const animalSuggestions = useMemo(() => {
        const normalized = animalText.trim().toLowerCase();
        if (normalized.length < 2 || animalText === animalSettled) return [];

        const scored = animalNames
            .map((name) => {
                const lower = name.toLowerCase();
                if (lower === normalized) return {name, score: 100};
                if (lower.startsWith(normalized)) return {name, score: 80};
                if (lower.includes(normalized)) return {name, score: 50};
                return null;
            })
            .filter((item): item is {name: string; score: number} => item !== null)
            .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name));

        const merged = new Map<string, {name: string; artworkUrl: string | null}>();
        for (const {name, artworkUrl} of [...animalHits, ...scored.map(({name}) => ({name, artworkUrl: null}))]) {
            const key = name.toLowerCase();
            if (!merged.has(key)) merged.set(key, {name, artworkUrl});
        }
        return Array.from(merged.values()).slice(0, 8);
    }, [animalHits, animalNames, animalSettled, animalText]);

    // The map draws again when these change, and not at every letter that is typed.
    const destination = useMemo(() => result ? {latitude: result.latitude, longitude: result.longitude, label: result.placeName} : null, [result]);
    const venuePoints = useMemo(() => (guide?.venues ?? [])
        .filter((venue) => venue.latitude != null && venue.longitude != null)
        .map((venue) => ({
            latitude: venue.latitude as number,
            longitude: venue.longitude as number,
            label: venue.name
        })), [guide]);

    const bands = useMemo(() => {
        if (!guide) return [];
        const order = ["0_5m", "5_20m", "20_50m", "uncommon"];
        const grouped = new Map<string, {label: string; animals: Guide["animals"]}>();
        for (const animal of guide.animals) {
            const existing = grouped.get(animal.bandKey);
            if (existing) existing.animals.push(animal);
            else grouped.set(animal.bandKey, {label: animal.bandLabel, animals: [animal]});
        }
        return order
            .filter((key) => grouped.has(key))
            .map((key) => ({key, ...grouped.get(key)!}));
    }, [guide]);

    const searching = lookupState === "loading";
    const status = lookupState === "rate-limited" ? copy.rateLimited
        : lookupState === "error" ? copy.errorMessage
            : guideLoading ? copy.guideLoading
                : place ? "" : copy.start;

    return (
        <div>
            {/* (`dialog`: sent before the script is there it goes nowhere, and nobody's place lands in the address.) */}
            <form
                method="dialog"
                role="search"
                aria-label={copy.animalLabel}
                toolname="find_animal_near_place"
                tooldescription="Find the nearest credible place to see an animal, starting from a city, park or address"
                onSubmit={submit}
                className="grid max-w-5xl gap-x-4 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
                <div>
                    <label htmlFor={`${id}-place`} className="label block">{copy.locationLabel}</label>
                    <input
                        id={`${id}-place`}
                        name="place"
                        type="search"
                        required
                        value={placeText}
                        onChange={(event) => setPlaceText(event.target.value)}
                        placeholder={copy.locationPlaceholder}
                        autoComplete="off"
                        enterKeyHint="search"
                        toolparamdescription="Where to start: a city, a park or an address"
                        className="field mt-2"
                    />
                    {placeFinds.places.length ? (
                        <ul className={FINDS}>
                            {placeFinds.places.map((found) => (
                                <li key={`${found.latitude},${found.longitude}`}>
                                    <button type="button" onClick={() => choosePlace(found)} className="chip chip-link">{found.label}</button>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                    {locationError ? <p role="alert" className="mt-2 text-[0.9375rem] font-semibold text-amber-300">{locationError}</p> : null}
                    <button type="button" onClick={useBrowserLocation} disabled={locating} className="btn btn-second btn-sm mt-2">
                        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                            <path d="M12 21s7-5.7 7-11a7 7 0 1 0-14 0c0 5.3 7 11 7 11Z" strokeLinejoin="round" />
                            <circle cx="12" cy="10" r="2.6" />
                        </svg>
                        {locating ? copy.locating : copy.useMyLocation}
                    </button>
                </div>

                <div>
                    <label htmlFor={`${id}-animal`} className="label block">{copy.animalLabel}</label>
                    <input
                        ref={animalInput}
                        id={`${id}-animal`}
                        name="animal"
                        type="search"
                        value={animalText}
                        onChange={(event) => setAnimalText(event.target.value)}
                        placeholder={copy.animalPlaceholder}
                        autoComplete="off"
                        enterKeyHint="search"
                        toolparamdescription="The animal's name, such as Komodo dragon"
                        className="field mt-2"
                    />
                    {animalSuggestions.length ? (
                        <ul className={FINDS}>
                            {animalSuggestions.map(({name, artworkUrl}) => (
                                <li key={name}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAnimalText(name);
                                            setAnimalSettled(name);
                                        }}
                                        className="chip chip-link"
                                    >
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        {artworkUrl ? <img src={artworkUrl} alt="" loading="lazy" className="-ml-1 h-7 w-7 object-contain" /> : null}
                                        {name}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </div>

                {/* As far down as the fields' labels are high. */}
                <button type="submit" disabled={searching} className="btn btn-main md:mt-7 md:self-start md:px-8">
                    {searching ? copy.findingButton : copy.findButton}
                </button>
                <p role="status" className={`${SMALL} md:col-span-3`}>{status}</p>
            </form>

            <div aria-live="polite">
                {result && place ? (
                    <article className="mt-8 max-w-3xl">
                        <p className="label">{copy.resultTitle}</p>
                        <h2 className="part-title mt-1">{result.placeName}</h2>
                        <dl className="mt-4 grid grid-cols-3 gap-3 border-y border-white/10 py-4 [&_dd]:mt-1 [&_dd]:text-[1.0625rem] [&_dd]:font-semibold [&_dd]:leading-6 [&_dd]:text-white">
                            <div>
                                <dt className="label-sm">{copy.distanceLabel}</dt>
                                <dd>{result.distanceKm.toLocaleString()} km · {result.bearing}</dd>
                            </div>
                            <div>
                                <dt className="label-sm">{copy.likelihoodLabel}</dt>
                                <dd className="capitalize">{result.likelihood}</dd>
                            </div>
                            <div>
                                <dt className="label-sm">{copy.scopeLabels.title}</dt>
                                <dd>{copy.scopeLabels[result.distanceScope] ?? result.distanceScope}</dd>
                            </div>
                        </dl>
                        {result.reason ? (
                            <>
                                <h3 className="label mt-5">{copy.tipsTitle}</h3>
                                <p className="mt-1 max-w-[44rem] text-base leading-7 text-ink-200">{result.reason}</p>
                            </>
                        ) : null}
                        {result.safetyNote ? (
                            <>
                                <h3 className="label mt-5">{copy.safetyTitle}</h3>
                                <p className="mt-1 max-w-[44rem] text-base leading-7 text-ink-200">{result.safetyNote}</p>
                            </>
                        ) : null}
                        <a
                            href={`https://www.google.com/maps/dir/?api=1&origin=${place.latitude},${place.longitude}&destination=${result.latitude},${result.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-second mt-5"
                        >
                            {copy.directionsButton}
                        </a>
                    </article>
                ) : null}
            </div>

            {place ? (
                <div className="mt-8">
                    <NearbyRouteMap origin={place} destination={destination} venues={venuePoints} className={MAP_SIZE} />
                </div>
            ) : null}

            {guide?.placeSummary ? (
                <section className="mt-8">
                    <h2 className="part-title-sm">{copy.guideTitle}</h2>
                    <p className="mt-2 max-w-[44rem] text-base leading-7 text-ink-200">{guide.placeSummary}</p>
                </section>
            ) : null}

            {bands.length ? (
                <section className="mt-8">
                    <h2 className="part-title-sm">{copy.bandsTitle}</h2>
                    <div className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2">
                        {bands.map((band) => (
                            <div key={band.key}>
                                <h3 className="label">{band.label}</h3>
                                <ul className="mt-2 border-t border-white/10 [&>li]:border-b [&>li]:border-white/10 [&>li]:py-2">
                                    {band.animals.slice(0, 8).map((animal) => (
                                        <li key={`${band.key}-${animal.commonName}`} className={SMALL}>
                                            <b className="font-semibold text-white">{animal.commonName}</b> · {animal.likelihood}
                                            {animal.notes ? <span className="block">{animal.notes}</span> : null}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </section>
            ) : null}

            {guide?.venues.length ? (
                <section className="mt-8">
                    <h2 className="part-title-sm">{copy.venuesTitle}</h2>
                    <ul className="mt-4 grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                        {guide.venues.map((venue) => {
                            const facts = [venue.openNow ? copy.openNow : null, venue.approxDistanceLabel].filter(Boolean).join(" · ");
                            return (
                                <li key={venue.name} className={SMALL}>
                                    {venue.googlePhotoUri ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={venue.googlePhotoUri} alt="" loading="lazy" className="mb-2 h-40 w-full rounded-control object-cover" />
                                    ) : null}
                                    <h3 className="font-sans text-[1.0625rem] font-semibold text-white">{venue.name}</h3>
                                    {facts ? <p>{facts}</p> : null}
                                    {venue.notes ? <p className="mt-1 text-ink-200">{venue.notes}</p> : null}
                                    {venue.notableAnimals.length ? <p className="mt-1">{venue.notableAnimals.slice(0, 5).join(" · ")}</p> : null}
                                    {venue.googleMapsUri ? (
                                        <a href={venue.googleMapsUri} target="_blank" rel="noopener noreferrer nofollow" className="link mt-1 inline-block py-1">
                                            {copy.directionsButton}
                                        </a>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ) : null}
        </div>
    );
}
