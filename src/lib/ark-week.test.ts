import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {EXAMPLE_ALL, EXAMPLE_DOTS, exampleDays, exampleDotsAt, exampleWeekAt, readExample} from "@/components/ark-week/example";
import {islandCamera, readDots, WEEK_AREAS, WEEK_PICTURES, writeDots} from "@/components/ark-week/picture";
import {ARK_RANKING_SLUGS, arkRankingImage} from "@/data/ark-ranking-pages";
import {fastestBreeders} from "@/data/fastest-breeders";
import en from "@/data/locales/en.json";
import id from "@/data/locales/id.json";
import {rarestRanks, rarestTop} from "@/data/rarest-animal-counts";
import {weekRules, weekTells} from "@/lib/ark-week/how";
import {arkWeekIsOn} from "@/lib/ark-week/on";
import {ARK_PAGE_WORDS_EN, arkPageWordsOf} from "@/lib/ark-week/page-words";
import {arkRules, TELL_DOES} from "@/lib/ark-week/rules";
import {flowTold, howTold, pointsTold} from "@/lib/ark-week/told";
import {ARK_WEEK_STATES} from "@/lib/ark-week/week";
import {ARK_WEEK_WORDS_EN, arkWeekWordsOf} from "@/lib/ark-week/words";
import {listOfferTitle} from "@/lib/list-offer";
import {markdownPathFor} from "@/lib/machine-copies/paths";
import {SEASON_WORDS_EN} from "@/lib/season-words";
import {arkSeasonJsonLd} from "@/lib/seo/structured-data";
import {answerProblems, cellText, sourceProblems, tableProblems} from "@/lib/sourced-content";

// "Last one standing" on the public pages: home, How it works, the Ark, the four pages that told the old rules, and their text copies.

const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

/** With the switch on or off, whatever the server that runs this test was started with. */
async function whenOn<T>(isOn: boolean, ask: () => T | Promise<T>): Promise<T> {
    const before = process.env.ARK_WEEK_SAMPLE;
    if (isOn) process.env.ARK_WEEK_SAMPLE = "1"; else delete process.env.ARK_WEEK_SAMPLE;
    try { return await ask(); } finally { if (before === undefined) delete process.env.ARK_WEEK_SAMPLE; else process.env.ARK_WEEK_SAMPLE = before; }
}
const inPublic = (address: string) => path.join(process.cwd(), "public", address);

test("without the switch nothing of the week is told, and there is no answer", async () => {
    const {readArkWeek} = await import("@/lib/ark-week/read"), {llmsText} = await import("@/lib/machine-copies/llms");
    const {howItWorksCopy} = await import("@/lib/machine-copies/pages"), {arkCopy} = await import("@/lib/machine-copies/app-pages");
    const told = async () => [llmsText(), howItWorksCopy(), await arkCopy()];
    await whenOn(false, async () => {
        assert.equal(arkWeekIsOn(), false);
        assert.equal(await readArkWeek("running"), null);
        for (const text of await told()) assert.doesNotMatch(text, /three hearts|left standing|Last one standing/i);
    });
    // And with it none of them tells the Ark of 2026 any more.
    await whenOn(true, async () => {
        for (const text of await told()) {
            assert.match(text, /one is left standing/i);
            assert.doesNotMatch(text, /into battle|raises? young|up to a pair|thriving|ark\/endangered/i);
        }
    });
});

test("what everybody may see: kinds and numbers, never a person, a name, a photo or which dot is which animal", async () => {
    const {readArkWeek} = await import("@/lib/ark-week/read"), {speciesPictureSrc} = await import("@/data/species-artwork-index");
    const KIND = ["href", "kind", "slug", "src"], keys = (value: object) => Object.keys(value).sort();
    for (const state of ARK_WEEK_STATES) {
        const week = await whenOn(true, () => readArkWeek(state));
        assert.ok(week, state);
        assert.deepEqual(keys(week), ["dots", "dry", "endsAt", "entered", "finalAt", "hall", "kinds", "left", "moments", "nextAt", "now", "season", "startsAt", "state", "ten", "titles", "winner"].sort());
        for (const {a, b, ...rest} of week.moments) {
            assert.deepEqual(keys(rest), ["at", "title", "what"]);
            for (const kind of [a, b]) if (kind) assert.deepEqual(keys(kind), KIND);
        }
        for (const animal of week.ten) assert.deepEqual(keys(animal), [...KIND, "place"].sort());
        for (const animal of week.hall) assert.deepEqual(keys(animal), [...KIND, "endsAt", "entered", "season"].sort());
        for (const {src, slug} of [...week.ten, ...week.hall]) assert.equal(src, speciesPictureSrc(slug), "the kind's drawing, no photo");
        assert.equal(week.dots === null, state !== "running", `${state}: dots only while they are on the island`);
        if (week.dots) assert.equal(readDots(week.dots).length, week.left * 2, "one dot for each that is still in");
        assert.ok(week.startsAt < week.finalAt && week.finalAt < week.endsAt && week.endsAt < week.startsAt + 7 * 86_400_000);
    }
});

test("the pictures are there, and the dots keep their places on the way", () => {
    for (const {src, ground, depth} of Object.values(WEEK_PICTURES)) for (const file of [src, ground, depth]) assert.ok(existsSync(inPublic(file)), file);
    const days = exampleDays(ARK_WEEK_WORDS_EN, SEASON_WORDS_EN.left, "en");
    assert.deepEqual(days.map(({day}) => day), ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Sunday"]);
    for (const {src} of days) assert.ok(existsSync(inPublic(src)), src);

    const example = readExample(readFileSync(inPublic(EXAMPLE_DOTS)));
    assert.equal(example.count, EXAMPLE_ALL);
    const spots = new Float32Array(example.count * 2), count = exampleDotsAt(example, 100, spots);
    assert.equal(count, exampleWeekAt(100).left);
    const back = readDots(Buffer.from(writeDots(spots, count)).toString("base64"));
    for (let i = 0; i < back.length; i += 1) assert.ok(Math.abs(back[i] - spots[i]) < 0.6, `dot ${i}`);

    // All of the asked part is on the stage, on a phone and on a wide screen.
    for (const box of [{left: 0, top: 0, width: 390, height: 440}, {left: 500, top: 0, width: 900, height: 700}]) {
        const [left, top, right, bottom] = WEEK_AREAS.both, {scale, x, y} = islandCamera(WEEK_AREAS.both, 12, box);
        assert.ok(x + left * scale >= box.left + 11 && x + right * scale <= box.left + box.width - 11 && y + top * scale >= 11 && y + bottom * scale <= box.height - 11);
    }
});

test("the words: nobody fights, dies or is sold anything, in both languages", () => {
    const never = /\b(battle|arena|fight|kill(ed|s)?|beat|dead|died?|lost|sign up|last chance|reward|buy|pertempuran|bertarung|membunuh|mati|kalah|hadiah|beli|daftar)\b/i;
    for (const words of [en.arkWeek, id.arkWeek]) {
        assert.equal(typeof arkWeekWordsOf(words).line, "string");
        for (const [key, text] of Object.entries(words)) assert.doesNotMatch(text, never, key);
        assert.ok(words.metaDescription.length <= 155, `${words.metaDescription.length} characters`);
    }
    for (const locale of ["en", "id"]) {
        const words = arkWeekWordsOf(locale === "en" ? en.arkWeek : id.arkWeek);
        const all = JSON.stringify([howTold(locale, words), pointsTold(locale, words), flowTold(locale, words)]);
        assert.doesNotMatch(all, /into battle|raises young|pertempuran|membesarkan anak/i, locale);
        assert.equal(howTold(locale, null).steps.length, howTold(locale, words).steps.length);
    }
    const none = weekRules(ARK_WEEK_WORDS_EN, SEASON_WORDS_EN, {week: true, sale: false, prizes: false});
    assert.equal(none.length, 8);
    assert.doesNotMatch(none.join(" "), /three hearts|Credits/i);
    const all = weekRules(ARK_WEEK_WORDS_EN, SEASON_WORDS_EN, {week: true, sale: true, prizes: true}).join(" ");
    assert.match(all, /From the age of 18/);
    assert.match(all, /Where this is allowed/);
});

test("the season for search engines: online, free, with its times, and nobody's name", () => {
    const event = arkSeasonJsonLd({locale: "en", name: "Last one standing", description: "x", image: "/images/ark/week/island.webp", startsAt: Date.UTC(2027, 1, 15, 12), endsAt: Date.UTC(2027, 1, 21, 15)});
    assert.equal(event["@type"], "Event");
    assert.equal(event.startDate, "2027-02-15T12:00:00.000Z");
    assert.equal(event.isAccessibleForFree, true);
    assert.deepEqual(Object.keys(event).filter((key) => /performer|competitor|attendee|offers/.test(key)), []);
});

// The four pages that told the Ark of 2026: every rule, which animals last longest, the fastest breeders and the old list of endangered kinds.

/** Every text of a tree of words, with the way to it. */
const textsOf = (tree: object, at = ""): Array<[at: string, text: string]> =>
    Object.entries(tree).flatMap(([key, value]) => (typeof value === "string" ? [[at + key, value]] : textsOf(value, `${at}${key}.`)));
/** The numbers in a text, however its language writes them: "30,000" and "30.000" are the same. */
const numbersIn = (text: string) => (text.match(/\d[\d.,]*/g) ?? []).map((number) => number.replace(/\D/g, "")).join(" ");

test("the four pages' words: all there in both languages, with nobody fighting, dying or buying", () => {
    const english = new Map(textsOf(ARK_PAGE_WORDS_EN)), own = new Map(textsOf(id.arkPages));
    assert.deepEqual([...own.keys()].sort(), [...english.keys()].sort());
    const never = /\b(battle|arena|fight(s|ing)?|kill(ed|s)?|beat|dead|died?|dies|lost|sign up|last chance|reward|prize|buy|pertempuran|bertarung|membunuh|mati|kalah|hadiah|beli)\b/i;
    const blanks = (text = "") => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [at, text] of own) {
        assert.equal(blanks(text), blanks(english.get(at)), at);
        for (const said of [text, english.get(at)!]) assert.doesNotMatch(said, never, at);
    }
    for (const words of [en.arkPages, id.arkPages]) {
        const {how, lasts} = arkPageWordsOf(words), rules = arkRules(how);
        for (const {metaTitle, metaDescription} of [how, lasts]) assert.ok(metaTitle.length <= 65 && metaDescription.length <= 155, `${metaTitle.length}, ${metaDescription.length}`);
        assert.equal(rules.length, Object.keys(how.rules).length, "every rule stands on the page");
    }
    assert.deepEqual(Object.keys(TELL_DOES), weekTells(ARK_WEEK_WORDS_EN).map(({sign}) => sign), "what each thing you can tell it does");
});

test("the fastest breeders are real animals: every number has its source, and is the same in both languages", async () => {
    const {isPublishedAnimal} = await import("@/lib/machine-copies/catalogue");
    const pages = [fastestBreeders("en"), fastestBreeders("id")], said = pages.map(({ranked, slowest, questions, first}) => [
        ...[...ranked, slowest].flatMap(({rows}) => rows.map(({cells}) => cells.map(cellText).join(" "))), ...questions.map(({answer}) => answer), ...first.map(({number}) => number)
    ].map(numbersIn));
    assert.deepEqual(said[1], said[0]);
    for (const {text, first, ranked, slowest, whySources, questions} of pages) {
        assert.deepEqual([...[...ranked, slowest].flatMap(tableProblems), ...questions.flatMap(answerProblems), ...sourceProblems("why", whySources)], []);
        assert.ok(text.metaTitle.length <= 65 && text.metaDescription.length <= 155, `${text.metaTitle.length}, ${text.metaDescription.length}`);
        for (const {table, slug, number} of first) {
            const row = ranked.find(({id: name}) => name === table)?.rows.find(({speciesSlug}) => speciesSlug === slug);
            assert.ok(row?.cells.some((cell) => cellText(cell).includes(number)), `${slug}: ${number} stands in its list too`);
        }
        for (const {speciesSlug} of [...ranked, slowest].flatMap(({rows}) => rows)) if (speciesSlug) assert.ok(isPublishedAnimal(speciesSlug), speciesSlug);
    }
});

test("which animals last longest: kinds and numbers only, and the numbers add up", async () => {
    const {ARK_HEART_CAUSES, ARK_WHOLE_WEEK_DAYS, readArkResults} = await import("@/lib/ark-week/results");
    assert.equal(await whenOn(false, readArkResults), null);
    const results = await whenOn(true, readArkResults);
    assert.ok(results);
    for (const kind of results.kinds) {
        assert.deepEqual(Object.keys(kind).sort(), ["animals", "crowns", "days", "group", "href", "kind", "slug", "src", "ten"]);
        assert.ok(kind.animals >= 5 && kind.days > 0 && kind.days < ARK_WHOLE_WEEK_DAYS && kind.crowns <= kind.ten && kind.ten <= kind.animals, kind.kind);
    }
    const all = (of: "animals" | "ten" | "crowns") => results.kinds.reduce((sum, kind) => sum + kind[of], 0);
    assert.deepEqual([all("ten"), all("crowns")], [results.weeks * 10, results.weeks]);
    assert.ok(all("animals") <= results.entered);
    assert.deepEqual(results.kinds.map(({days}) => days), results.kinds.map(({days}) => days).sort((a, b) => b - a));
    // One heart at least for each but the last one standing of every week, and a few more that came back with a young one.
    assert.ok(ARK_HEART_CAUSES.reduce((sum, cause) => sum + results.hearts[cause], 0) >= (results.entered - results.weeks));
});

test("the two lists change with the switch: their pictures, their copies and the app offer", async () => {
    const {arkListCopy, arkListsInCopies} = await import("@/lib/machine-copies/ark-lists"), {isPublishedAnimal} = await import("@/lib/machine-copies/catalogue");
    const {originalAnimalSlug} = await import("@/lib/same-animal-pages");
    assert.deepEqual(await whenOn(false, () => [arkListsInCopies().length, listOfferTitle("en")]), [0, "Catch a real animal. Keep it alive."]);
    assert.deepEqual(await whenOn(true, () => [arkListsInCopies().length, listOfferTitle("en"), listOfferTitle("fr")]), [2, "Catch a real animal. Help it last.", "AnimalDex"]);
    for (const slug of ARK_RANKING_SLUGS) {
        const address = `/tier-list/${slug}`;
        for (const isOn of [true, false]) assert.ok(existsSync(inPublic(await whenOn(isOn, () => arkRankingImage(slug).src))), slug);
        assert.deepEqual(await whenOn(false, async () => [markdownPathFor(address), await arkListCopy(slug)]), [null, null]);
        assert.equal(await whenOn(true, () => markdownPathFor(address)), `${address}.md`);
        const copy = await whenOn(true, () => arkListCopy(slug));
        assert.ok(copy);
        assert.doesNotMatch(copy, /undefined|\{\w+\}|NaN/);
        for (const [, animal] of copy.matchAll(/animaldex\.app\/animals\/([a-z0-9-]+)/g)) assert.ok(isPublishedAnimal(animal) && originalAnimalSlug(animal) === animal, animal);
    }
});

test("the old list of endangered kinds shows real counts, and each new page has the one app offer of its kind", () => {
    const counted = new Map([...rarestTop, ...rarestRanks].map(({speciesSlug, printed}) => [speciesSlug, printed]));
    for (const [slug, count] of Object.entries(ARK_PAGE_WORDS_EN.nobody.counts)) {
        assert.equal(count, counted.get(slug), slug);
        assert.equal(numbersIn(id.arkPages.nobody.counts[slug as keyof typeof id.arkPages.nobody.counts]), numbersIn(count), slug);
    }
    const page = (file: string) => readFileSync(`src/app/[locale]/(composited)/${file}`, "utf8");
    for (const [file, offer] of [["ark/how-it-works/ark-rules-view.tsx", "StoreLinks"], ["ark/endangered/ark-nobody-view.tsx", "StoreLinks"], ["rankings/_components/ark-lasts-view.tsx", "ListOffer"], ["rankings/_components/ark-fastest-view.tsx", "ListOffer"]]) {
        assert.deepEqual(page(file).match(/<(ListOffer|PageOffer|InstallButtons|StoreLinks|PlatformStoreBadges)\b/g), [`<${offer}`], file);
    }
    assert.match(page("ark/endangered/ark-nobody-view.tsx"), /noindex: true/);
});

// Real data ---------------------------------------------------------------------------------------------------------------------------------

test("the server's answer for visitors: only kinds and numbers are taken over, and the dots land on the island", async () => {
    const {arkWeekOf, arkResultsOf} = await import("@/lib/ark-week/answer");
    const fox = {kind: "Red Fox", slug: "red-fox", username: "somebody", capture_id: "x"};
    // Two animals: the middle of the island, and a little east of it (a byte times 4 m, less 510 m).
    const at = Buffer.from([128, 128, 140, 128]).toString("base64");
    const week = arkWeekOf({
        now: "2027-01-05T12:00:00+00:00", state: "running", season: 7, starts_at: "2027-01-04T12:00:00+00:00", final_at: "2027-01-10T12:00:00+00:00",
        ends_at: "2027-01-10T15:00:00+00:00", next_at: null, entered: 3000, left: 2, kinds: 500, dry: 0.2, from: -510, step: 4, at,
        moments: [{at: "2027-01-05T11:00:00+00:00", what: "away", a: fox, b: fox, title: null}, {what: "something new", a: fox}],
        titles: [{title: "cat", left: 3, holder: null}], ten: [], winner: null, hall: []
    });
    assert.ok(week);
    assert.doesNotMatch(JSON.stringify(week), /somebody|capture_id|username/);
    assert.equal(week.moments.length, 1);
    assert.equal(week.nextAt, week.startsAt + 7 * 86_400_000);
    const dots = readDots(week.dots);
    assert.equal(dots.length, 4);
    for (let i = 0; i < 4; i += 2) assert.ok(dots[i] > 496 && dots[i] < 1645 && dots[i + 1] > 937 && dots[i + 1] < 1770, `on the wild island: ${dots[i]}, ${dots[i + 1]}`);
    assert.equal(arkWeekOf(null), null);
    assert.equal(arkWeekOf({state: "running"}), null);

    const results = arkResultsOf({weeks: 1, ends_at: "2027-01-10T15:00:00+00:00", entered: 3000, hearts: {caught: 10, fight: 4}, kinds: [{...fox, group: "mammal", animals: 6, days: 3.5, ten: 1, crowns: 0}]});
    assert.ok(results);
    assert.equal(results.hearts.clash, 4);
    assert.equal(results.kinds[0].group, "mammal");
    assert.equal(arkResultsOf({weeks: 0}), null);
});

test("the switch: the week shows only with one_ark_everybody and the season on; hearts and prizes are named only once they are everybody's", async () => {
    const {arkWeekSwitchesOf} = await import("@/lib/ark-week/on");
    const all = {season: true, one_ark_everybody: true, one_ark_hearts: true, one_ark_prizes: true};
    assert.deepEqual(arkWeekSwitchesOf(all), {week: true, sale: true, prizes: true});
    assert.deepEqual(arkWeekSwitchesOf({...all, one_ark_hearts_testers_only: true, one_ark_prizes_testers_only: true}), {week: true, sale: false, prizes: false});
    assert.deepEqual(arkWeekSwitchesOf({...all, one_ark_everybody: false}), {week: false, sale: false, prizes: false});
    assert.deepEqual(arkWeekSwitchesOf(null), {week: false, sale: false, prizes: false});
});

test("nothing throws the kept pages away: an animal's own page (dynamicParams = false) could not come back and would answer 404", () => {
    for (const file of ["src/app/api/ark/week-switch/route.ts", "src/lib/ark-week/on.ts"]) {
        assert.ok(!/revalidate(Tag|Path)\(|tags:/.test(readFileSync(path.join(process.cwd(), file), "utf8")), file);
    }
});
