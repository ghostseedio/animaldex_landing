"use client";

import ArkLifeTag from "@/components/ark/ark-life-tag";
import ArkPlaceLine from "@/components/ark/ark-place-line";
import LevelChip from "@/components/card-level/level-chip";
import PrimaryStepButton, {PrimaryStepNote} from "@/components/card-level/primary-step-button";
import {useZooWait, useZooWaitWords} from "@/components/ark/use-zoo-wait";
import CollectionMyAnimals from "@/app/[locale]/(authenticated)/app/collection/collection-my-animals";
import {AppShellChromeContext} from "@/app/[locale]/(authenticated)/app/_components/app-shell-chrome";
import {APP_SHELL_WORDS_EN} from "@/lib/app-shell-words";
import {decodeArkCapturePlaces} from "@/lib/ark-capture-place";
import {phase2WordsOf} from "@/lib/ark-phase2-words";
import {cardNextStep, type CardLevelSteps} from "@/lib/card-level";
import type {CompanionWords} from "@/lib/companion-bond";

/**
 * Mocked cards: c1 free-week zoo (Lv 12, reading done), c2 released to the wild (Trial next; its tag sheet offers "Back into the
 * zoo · 8 Credits", C34-FOLLOWUPS 4), c3 Pro zoo, c4 wild (talk next), c5 someone else's, c6 renewing zoo, c7 a Pro owner's released
 * animal ("Back into the zoo", free). `?zoo=1`: c1 waits in the zoo until its release (`zoo_wait_v1`). Going back into the zoo is answered inside the page: its place then reads zoo.
 */
const id = (n: number) => `00000000-0000-4000-8000-0000000000d${n}`;
const DAY = 86_400_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();

const WEIGHTS = {trial_worked: 40, trial_partly: 30, trial_didnt_work: 20, trial_proof: 10, training: 15, power: 50, read_lesson: 5, watched_lesson_video: 10, wild_day: 3, wild_fed: 5, wild_brood: 10, wild_escaped: 8, wild_skill: 5, wild_day_cap: 25, zoo_day: 2, repeat_catch: 5};

const XP: Record<string, number> = {[id(1)]: 33, [id(2)]: 120, [id(3)]: 8, [id(4)]: 410, [id(5)]: 71, [id(6)]: 54, [id(7)]: 96};

/** The animals the page has put back into the zoo (C34-FOLLOWUPS 4): their place now reads zoo, renewing. */
const returned = new Set<string>();

const step = (over: Partial<Record<string, unknown>>) => ({
    read_lesson: false, watched_lesson_video: false, has_lesson_video: true, has_training: true, training_passed: false, power_earned: false,
    trials_done: 0, trial_open: true, trial_paid_today: false, life_today: 0, life_total: 0, repeat_catches: 0, ...over
});
const STEPS: Record<string, Record<string, unknown>> = {
    [id(1)]: step({read_lesson: true}),
    [id(2)]: step({read_lesson: true, watched_lesson_video: true, training_passed: true, life_today: 12, life_total: 140}),
    [id(3)]: step({}),
    [id(4)]: step({read_lesson: true, watched_lesson_video: true, training_passed: true, power_earned: true, trials_done: 2, life_today: 25, life_total: 300, repeat_catches: 1}),
    [id(6)]: step({read_lesson: true, training_passed: true, trials_done: 1}),
    [id(7)]: step({read_lesson: true, training_passed: true})
};

function placeRows() {
    const base = {upkeep_free_days: 7, upkeep_period_days: 30, release_reasons: [] as string[], restore_credits: null, pro: false, released_at: null as string | null, released_from: null as string | null};
    const back = (n: number, pro: boolean) => ({...base, capture_id: id(n), animal_id: id(n), place: "zoo", area: "zoo", upkeep_credits: pro ? 0 : 8, upkeep_due_at: at(30 * DAY), upkeep_renews: true, release_credits: 0, release_available: true, pro});
    return [
        {...base, capture_id: id(1), animal_id: id(1), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(6.5 * DAY), upkeep_renews: false, release_credits: 0, release_available: true},
        {...base, capture_id: id(2), animal_id: id(2), place: "wild", area: null, upkeep_credits: 8, upkeep_free_days: null, upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null, released_at: at(-5 * DAY), released_from: "zoo"},
        {...base, capture_id: id(3), animal_id: id(3), place: "zoo", area: "zoo", upkeep_credits: 0, upkeep_due_at: null, upkeep_renews: null, release_credits: 0, release_available: true, pro: true},
        {...base, capture_id: id(4), animal_id: id(4), place: "wild", area: null, upkeep_credits: null, upkeep_free_days: null, upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null},
        {...base, capture_id: id(6), animal_id: id(6), place: "zoo", area: "zoo", upkeep_credits: 8, upkeep_due_at: at(20 * DAY), upkeep_renews: true, release_credits: 0, release_available: true},
        {...base, capture_id: id(7), animal_id: id(7), place: "wild", area: null, upkeep_credits: 0, upkeep_free_days: null, upkeep_period_days: null, upkeep_due_at: null, upkeep_renews: null, release_credits: null, release_available: null, pro: true, released_at: at(-3 * DAY), released_from: "zoo"}
    ].map((row) => (returned.has(row.capture_id) ? back(Number(row.capture_id.slice(-1)), row.pro) : row));
}

function lifeRows() {
    return [1, 2, 3, 4, 6, 7].map((n, i) => ({
        capture_id: id(n), animal_id: id(n), status: "alive", hearts: 3, hearts_max: 3, ark_day_age: 120 + i * 90, died_at: null, death_kind: null,
        killer_species_name: null, revivable_by_heart: false, revive_heart_cost_credits: 5, recatch_eligible: false, recatch_reason_if_not: "not_gone",
        revived_at: null, revived_by: null, revived_by_capture_id: null, revived_by_captured_at: null, recover_cause: null, returns_at: null, species_profile_id: null
    }));
}

/** The page's own answers for the reads the components make (nothing leaves the page). */
function installMock() {
    if (typeof window === "undefined" || (window as unknown as {__cardLevelsMock?: boolean}).__cardLevelsMock) return;
    (window as unknown as {__cardLevelsMock?: boolean}).__cardLevelsMock = true;
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const json = (body: unknown) => new Response(JSON.stringify(body), {status: 200, headers: {"Content-Type": "application/json"}});
        const parsed = new URL(url, window.location.origin);
        const asked = (parsed.searchParams.get("captures") ?? "").split(",").map((value) => value.toLowerCase());
        if (parsed.pathname === "/api/app/card-level") {
            if (init?.method === "POST") return json({ok: true, result: {awarded: 5, already: false, reason: null, total_xp: 38, level: 13}});
            if (parsed.searchParams.get("weights")) return json({weights: WEIGHTS});
            const capture = (parsed.searchParams.get("capture") ?? "").toLowerCase();
            const steps = STEPS[capture];
            if (!steps) return json({available: true, level: {own: false, capture_id: capture, weights: WEIGHTS}, weights: WEIGHTS});
            return json({available: true, level: {own: true, capture_id: capture, total_xp: XP[capture], level: 0, weights: WEIGHTS, steps}, weights: WEIGHTS});
        }
        if (parsed.pathname === "/api/app/ark/lives") return json({available: true, lives: Object.fromEntries(lifeRows().filter((row) => asked.includes(row.capture_id)).map((row) => [row.capture_id, row]))});
        if (parsed.pathname === "/api/app/ark/place") return json({available: true, places: decodeArkCapturePlaces(placeRows(), asked)});
        if (parsed.pathname === "/api/app/ark/earnings") return json({available: false, earnings: {}});
        if (parsed.pathname === "/api/app/billing/status") return json({balance: 40});
        if (parsed.pathname === "/api/ark/upkeep" && init?.method === "POST") {
            const sent = JSON.parse(String(init.body ?? "{}")) as {action?: string; animalId?: string};
            if (sent.action === "zoo_return") {
                if (sent.animalId) returned.add(sent.animalId);
                const pro = sent.animalId === id(7);
                return json({ok: true, zooReturn: {returned: true, replay: false, credits_spent: pro ? 0 : 8, pro, enclosure: "small_mammals-1", paid_until: at(30 * DAY), balance: pro ? 40 : 32}});
            }
        }
        if (parsed.pathname === "/api/ark/zoo-wait") {
            const waits = new URLSearchParams(window.location.search).get("zoo") === "1" && parsed.searchParams.get("capture") === id(1);
            return json({wait: waits ? {animal_id: id(1), since: at(-18 * DAY), release_at: at(12 * DAY), days: 30, days_left: 12, price: 9, balance: 40} : null});
        }
        if (parsed.pathname === "/api/ark/upkeep" || parsed.pathname === "/api/ark/release") return json({ok: true});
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

function Panel({title, children, testId}: {title: string; children: React.ReactNode; testId: string}) {
    return (
        <section className="border-b border-white/10 px-4 py-5" data-testid={testId}>
            <h2 className="mb-3 text-[11px] font-extrabold uppercase tracking-[0.08em] text-white/40">{title}</h2>
            {children}
        </section>
    );
}

/** The card page's head: name, the level chip beside the alive tag, the place line, then the one primary button (as the phone bar / the toolbar draws it). */
function CardHead({n, name, kind, own = true}: {n: number; name: string; kind: string; own?: boolean}) {
    const wait = useZooWait(own ? id(n) : null);
    const after = useZooWaitWords().after;
    const next = cardNextStep(own && STEPS[id(n)] ? (STEPS[id(n)] as unknown as CardLevelSteps) : null);
    return (
        <div className="mb-4 border border-white/10 px-4 py-3" data-testid={`card-head-${n}`}>
            <h3 className="font-display text-2xl font-bold text-white">{name}</h3>
            <p className="mt-1 text-sm italic text-white/55">{kind}</p>
            <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2" data-testid="card-chip-row">
                <LevelChip captureId={id(n)} xp={XP[id(n)]} own={own} name={name} kind={kind} />
                {own ? <ArkLifeTag captureId={id(n)} name={name} kind={kind} withPlace /> : null}
            </div>
            {own ? <div className="mt-1.5 flex min-w-0"><ArkPlaceLine captureId={id(n)} variant="card" name={name} kind={kind} /></div> : null}
            {own ? <div className="mt-4"><PrimaryStepButton step={next} onClick={() => undefined} className="flex w-full" waits={wait !== null} /><PrimaryStepNote note={wait && next !== "talk" ? after : null} className="mt-1.5" /></div> : null}
        </div>
    );
}

export default function CardLevelsPreview({locale, companionWords}: {locale: string; companionWords: CompanionWords}) {
    const ark = companionWords.ark;
    return (
        <AppShellChromeContext.Provider value={{isAuthenticated: true, unreadCount: 0, unreadMessageCount: 0, words: APP_SHELL_WORDS_EN, setBottomNavHidden: () => undefined, lifeWords: ark.lives, phase2Words: phase2WordsOf(ark), companionWords, matchWords: ark.match}}>
            <main className="mx-auto max-w-[520px] bg-[#0b0b0b] pb-10" data-lang={locale}>
                <Panel title={`Card page · free-week zoo animal: Lv 12, next = Learn its lesson? (${locale})`} testId="shot-card-lesson">
                    <CardHead n={3} name="Rex" kind="Red Fox" />
                    <CardHead n={1} name="Luna" kind="Gray Wolf" />
                </Panel>
                <Panel title="Card page · released to the wild (Zoo → Wild), Trial next; tap the tag: Back into the zoo · 8 Credits" testId="shot-card-released">
                    <CardHead n={2} name="Maple" kind="Red Fox" />
                </Panel>
                <Panel title="Card page · released, Pro owner (tap the tag: Back into the zoo, free)" testId="shot-card-released-pro">
                    <CardHead n={7} name="Juniper" kind="Gray Wolf" />
                </Panel>
                <Panel title="Card page · wild, everything done (Talk to it), and someone else's card" testId="shot-card-talk">
                    <CardHead n={4} name="Ember" kind="Red Fox" />
                    <CardHead n={5} name="Pip" kind="Gray Wolf" own={false} />
                </Panel>
                <Panel title="Chat header (compact chip beside the compact tag)" testId="shot-chat-header">
                    {[1, 2].map((n) => (
                        <div key={n} className="mb-3 flex items-start gap-3 border border-white/10 px-3 py-2.5">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary-400/15 text-primary-200">W</span>
                            <div className="min-w-0 flex-1">
                                <p className="flex min-w-0 items-center gap-1.5">
                                    <span className="truncate text-[15px] font-semibold leading-5 text-white">{n === 1 ? "Luna the Gray Wolf" : "Maple"}</span>
                                    <LevelChip captureId={id(n)} xp={XP[id(n)]} own name="Luna" kind="Gray Wolf" compact />
                                    <ArkLifeTag captureId={id(n)} compact name="Luna" kind="Gray Wolf" withPlace />
                                </p>
                                <p className="truncate text-[11px] leading-4 text-white/50">Calm and curious</p>
                            </div>
                        </div>
                    ))}
                </Panel>
                <Panel title="Discover post meta row (grade chip, level chip)" testId="shot-feed-meta">
                    <div className="flex items-center gap-2 border border-white/10 px-3 py-3">
                        <span className="inline-flex h-6 items-center rounded-full bg-black/45 px-2 text-[12px] font-semibold text-white/95 ring-1 ring-white/15">Rare</span>
                        <LevelChip captureId={id(6)} xp={XP[id(6)]} own={false} name="Sage" kind="Gray Wolf" />
                    </div>
                </Panel>
                <Panel title="My animals tiles (level chip top-left)" testId="shot-tiles">
                    <CollectionMyAnimals animals={[1, 2, 3, 4, 5, 6].map((n, index) => ({captureId: id(n), name: ["Luna", "Maple", "Rex", "Ember", "Pip", "Sage"][index], kind: PHOTOS[index][0], imageSrc: PHOTOS[index][1], href: "#", xp: XP[id(n)]}))} />
                </Panel>
            </main>
        </AppShellChromeContext.Provider>
    );
}
