"use client";

import ArkLifeTag from "@/components/ark/ark-life-tag";
import ArkPlaceLine from "@/components/ark/ark-place-line";
import {ProfileArkLivesSection} from "@/app/[locale]/(composited)/u/[handle]/profile-content";
import CollectionMyAnimals from "@/app/[locale]/(authenticated)/app/collection/collection-my-animals";
import {AppShellChromeContext} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {APP_SHELL_WORDS_EN} from "@/lib/app-shell-words";
import {arkLifeWords} from "@/lib/ark-capture-lives";
import {decodeArkCapturePlaces} from "@/lib/ark-capture-place";
import {PROFILE_STATS_INFO_EN, profileStatsInfoWords, type ProfileArkLifeCounts} from "@/lib/profile-stats-info";
import StatInfo from "@/components/ui/stat-info";

/** Capture ids c1..c8 are the mocked cards below (each a different place / upkeep case). */
const id = (n: number) => `00000000-0000-4000-8000-0000000000c${n}`;
const DAY = 86_400_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

/** S7 rows as the server writes them, built when asked (so "in 2 days" is always 2 days from now). */
function placeRows() {
    const base = {upkeep_free_days: 7, upkeep_period_days: 30, release_reasons: [] as string[], restore_credits: null, pro: false};
    return [
        // c1: a fresh capture's zoo animal, free week, renewal off (free user).
        {...base, capture_id: id(1), animal_id: id(1), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(6.5 * DAY), upkeep_renews: false, release_credits: 15, release_available: true},
        // c2: renewing, next date in 20 days.
        {...base, capture_id: id(2), animal_id: id(2), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(20 * DAY), upkeep_renews: true, release_credits: 15, release_available: false},
        // c3: Pro: upkeep free.
        {...base, capture_id: id(3), animal_id: id(3), place: "zoo", area: "zoo", upkeep_credits: 0, upkeep_due_at: null, upkeep_renews: null, release_credits: 15, release_available: true, pro: true},
        // c4: wild.
        {...base, capture_id: id(4), animal_id: id(4), place: "wild", area: null, upkeep_credits: null, upkeep_free_days: null, upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null},
        // c5: renewing, due in 2 days (amber "Upkeep in 2 days").
        {...base, capture_id: id(5), animal_id: id(5), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(1.6 * DAY), upkeep_renews: true, release_credits: 15, release_available: false},
        // c6: not renewing, due tomorrow (amber "Leaves in 1 day").
        {...base, capture_id: id(6), animal_id: id(6), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(0.5 * DAY), upkeep_renews: false, release_credits: 15, release_available: false},
        // c7: at home.
        {...base, capture_id: id(7), animal_id: id(7), place: "zoo", area: "house", upkeep_credits: 8, upkeep_due_at: at(12 * DAY), upkeep_renews: true, release_credits: null, release_available: null},
        // c8: on a farm, Pro.
        {...base, capture_id: id(8), animal_id: id(8), place: "zoo", area: "farm", upkeep_credits: 0, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null, pro: true}
    ];
}

function lifeRows() {
    return Array.from({length: 8}, (_, i) => ({
        capture_id: id(i + 1), animal_id: id(i + 1), status: "alive", hearts: 3, hearts_max: 3, ark_day_age: 120 + i * 90, died_at: null, death_kind: null,
        killer_species_name: null, revivable_by_heart: false, revive_heart_cost_credits: 5, recatch_eligible: false, recatch_reason_if_not: "not_gone",
        revived_at: null, revived_by: null, revived_by_capture_id: null, revived_by_captured_at: null, recover_cause: null, returns_at: null, species_profile_id: null
    }));
}

/** The page's own answers for the reads the components make (nothing leaves the page). */
function installMock() {
    if (typeof window === "undefined" || (window as unknown as {__arkUpkeepMock?: boolean}).__arkUpkeepMock) return;
    (window as unknown as {__arkUpkeepMock?: boolean}).__arkUpkeepMock = true;
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const json = (body: unknown) => new Response(JSON.stringify(body), {status: 200, headers: {"Content-Type": "application/json"}});
        const asked = (new URL(url, window.location.origin).searchParams.get("captures") ?? "").split(",").map((value) => value.toLowerCase());
        if (url.startsWith("/api/app/ark/lives")) return json({available: true, lives: Object.fromEntries(lifeRows().filter((row) => asked.includes(row.capture_id)).map((row) => [row.capture_id, row]))});
        if (url.startsWith("/api/app/ark/place")) return json({available: true, places: decodeArkCapturePlaces(placeRows(), asked)});
        if (url.startsWith("/api/app/ark/earnings")) return json({available: false, earnings: {}});
        if (url.startsWith("/api/app/billing/status")) return json({balance: 40});
        return real(input, init);
    };
}
installMock();

const PHOTOS = [
    ["Gray Wolf", "/images/blog/wolf-symbolism/what-is-a-wolf.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-adaptability-symbolism.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/what-is-a-fox.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-symbolism-hero.webp"],
    ["Red Fox", "/images/blog/fox-symbolism/fox-symbolism-lesson.webp"],
    ["Gray Wolf", "/images/blog/wolf-symbolism/wolf-biology-symbolism.webp"]
] as const;

/** The mocked tiles: zoo (free week), wild, zoo due in 2 days (renewing), zoo leaving tomorrow, Pro zoo, renewing zoo. */
const TILES = [1, 4, 5, 6, 3, 2];

function Panel({title, children, testId}: {title: string; children: React.ReactNode; testId: string}) {
    return (
        <section className="border-b border-white/10 px-4 py-5" data-testid={testId}>
            <h2 className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.08em] text-white/40">{title}</h2>
            {children}
        </section>
    );
}

export default function ArkUpkeepPreview({lang, life, profile}: {lang: "en" | "id"; life: unknown; profile: unknown}) {
    const words = arkLifeWords(life);
    const profileWords = profileStatsInfoWords(profile ?? PROFILE_STATS_INFO_EN);
    const lives: ProfileArkLifeCounts = {cards: 12, alive: 9, recovering: 0, gone: 2, notAboard: 1, revived: 1, zooUpkeep: {animals: 3, nextDueAt: at(1.6 * DAY)}};
    return (
        <AppShellChromeContext.Provider value={{isAuthenticated: true, unreadCount: 0, unreadMessageCount: 0, words: APP_SHELL_WORDS_EN, setBottomNavHidden: () => undefined, lifeWords: words}}>
            <main className="mx-auto max-w-[520px] bg-[#0b0b0b] pb-10" data-lang={lang}>
                <Panel title={`Reveal · free user (${lang})`} testId="shot-reveal-free">
                    <div className="flex flex-col items-center gap-2 rounded-2xl bg-[#14180f] px-4 py-6 text-center">
                        <h3 className="font-display text-[24px] font-black leading-tight text-white">Luna is now alive in the Ark</h3>
                        <ArkLifeTag captureId={id(1)} interactive={false} words={words} locale={lang} />
                        <ArkPlaceLine captureId={id(1)} variant="reveal" words={words} locale={lang} name="Luna" kind="Gray Wolf" />
                    </div>
                </Panel>
                <Panel title={`Reveal · Pro (${lang})`} testId="shot-reveal-pro">
                    <div className="flex flex-col items-center gap-2 rounded-2xl bg-[#14180f] px-4 py-6 text-center">
                        <h3 className="font-display text-[24px] font-black leading-tight text-white">Rex is now alive in the Ark</h3>
                        <ArkLifeTag captureId={id(3)} interactive={false} words={words} locale={lang} />
                        <ArkPlaceLine captureId={id(3)} variant="reveal" words={words} locale={lang} name="Rex" kind="Red Fox" />
                    </div>
                </Panel>
                <Panel title={`Card · free user, renewal off / on, wild (${lang})`} testId="shot-card-free">
                    {[1, 2, 4].map((n) => (
                        <div key={n} className="mb-4 border border-white/10 px-4 py-3">
                            <h3 className="font-display text-2xl font-bold text-white">{n === 4 ? "Wild Fox" : n === 2 ? "Maple" : "Luna"}</h3>
                            <div className="mt-2 flex min-w-0"><ArkLifeTag captureId={id(n)} words={words} locale={lang} name="Luna" kind="Gray Wolf" /></div>
                            <div className="mt-1.5 flex min-w-0"><ArkPlaceLine captureId={id(n)} variant="card" words={words} locale={lang} name="Luna" kind="Gray Wolf" /></div>
                        </div>
                    ))}
                </Panel>
                <Panel title={`Card · Pro, at home, on a farm (${lang})`} testId="shot-card-pro">
                    {[3, 7, 8].map((n) => (
                        <div key={n} className="mb-4 border border-white/10 px-4 py-3">
                            <h3 className="font-display text-2xl font-bold text-white">{n === 3 ? "Rex (Pro)" : n === 7 ? "Biscuit (home)" : "Clover (farm, Pro)"}</h3>
                            <div className="mt-2 flex min-w-0"><ArkLifeTag captureId={id(n)} words={words} locale={lang} name="Rex" kind="Red Fox" /></div>
                            <div className="mt-1.5 flex min-w-0"><ArkPlaceLine captureId={id(n)} variant="card" words={words} locale={lang} name="Rex" kind="Red Fox" /></div>
                        </div>
                    ))}
                </Panel>
                <Panel title={`Chat header (${lang})`} testId="shot-chat-header">
                    {[1, 3].map((n) => (
                        <div key={n} className="mb-3 flex items-start gap-3 border border-white/10 px-3 py-2.5">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-200">🐺</span>
                            <div className="min-w-0 flex-1">
                                <p className="flex min-w-0 items-center gap-1.5"><span className="truncate text-[15px] font-semibold leading-5 text-white">{n === 1 ? "Luna" : "Rex"}</span><ArkLifeTag captureId={id(n)} compact words={words} locale={lang} name="Luna" kind="Gray Wolf" /></p>
                                <p className="truncate text-[11px] leading-4 text-ink-400">Calm and curious</p>
                                <ArkPlaceLine captureId={id(n)} variant="header" words={words} locale={lang} name="Luna" kind="Gray Wolf" className="mt-0.5" />
                            </div>
                        </div>
                    ))}
                </Panel>
                <Panel title={`My animals tiles (${lang})`} testId="shot-tiles">
                    <CollectionMyAnimals animals={TILES.map((n, index) => ({captureId: id(n), name: ["Luna", "Wild Fox", "Maple", "Pip", "Rex", "Sage"][index], kind: PHOTOS[index][0], imageSrc: PHOTOS[index][1], href: "#"}))} />
                </Panel>
                <Panel title={`Profile · In the Ark (free user with 3 zoo animals) (${lang})`} testId="shot-profile-free">
                    <div className="border border-white/10">
                        <ProfileArkLivesSection lives={lives} words={profileWords} info={<StatInfo lines={[profileWords.ark]} label={profileWords.infoLabel} />} locale={lang} />
                    </div>
                </Panel>
                <Panel title={`Profile · In the Ark (Pro: no row) (${lang})`} testId="shot-profile-pro">
                    <div className="border border-white/10">
                        <ProfileArkLivesSection lives={{...lives, zooUpkeep: null}} words={profileWords} info={<StatInfo lines={[profileWords.ark]} label={profileWords.infoLabel} />} locale={lang} />
                    </div>
                </Panel>
            </main>
        </AppShellChromeContext.Provider>
    );
}
