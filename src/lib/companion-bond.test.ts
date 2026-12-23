import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
    BOND_COPY,
    COMPANIONS_COPY,
    DEBATE_COPY,
    HEAL_COPY,
    ROSTER_COPY,
    COMPANION_WORDS_EN,
    bondLevelXpText,
    bondChipText,
    bondStageText,
    companionWords,
    fillWords,
    bondLevelProgress,
    bondPowerLine,
    bondXpText,
    bondStageLabel,
    companionLevelsBySpecies,
    companionRowHref,
    ownCardLevel,
    companionStatusLine,
    companionSummaryName,
    decodeAnimalBond,
    decodeChatBond,
    decodeCompanionSummaries,
    trialDifficulty,
    trialDifficultyText,
    YOUR_STEP_COPY
} from "@/lib/companion-bond";

const SPECIES = "0f2c1e5a-3b4d-4e6f-8a9b-1c2d3e4f5a6b";

test("the bond screen decodes animal_bond_v1, tolerantly", () => {
    const bond = decodeAnimalBond({
        species_profile_id: SPECIES,
        xp: 140,
        level: 4,
        level_xp: 100,
        next_level_xp: 180,
        stage: "working_together",
        stage_index: 2,
        stage_label: "Working together",
        mastered: false,
        strands: {lesson: 100, practice: 40, life: "oops"},
        lesson_check_passed: true,
        power: {name: "Sentinel Shift", earned: true, via: "your_trial", at: "2026-10-28"},
        counted: {days: 3},
        companion: {
            focus: {id: "f", focus: "Speaking up first", since: "2026-10-27"},
            open_trial: {id: "t", step: "Say it first on Monday", set_at: "2026-10-28"},
            your_trials_done: 1,
            recent_done: [{step: "Booked the meeting", done_at: "2026-10-26", evidence: null}, {nope: 1}]
        }
    });
    assert.ok(bond);
    assert.equal(bond.level, 4);
    assert.deepEqual(bond.strands, {lesson: 100, practice: 40, life: 0});
    assert.equal(bond.focus, "Speaking up first");
    assert.equal(bond.openTrial, "Say it first on Monday");
    assert.deepEqual(bond.recentDone, [{step: "Booked the meeting", doneAt: "2026-10-26"}]);
    assert.equal(bondLevelProgress(bond), 0.5);
    assert.equal(bondPowerLine(bond, "Leo"), "Learned in your own life");
    assert.equal(bondChipText(bond), "Level 4 · Working together");

    const bare = decodeAnimalBond({});
    assert.ok(bare);
    assert.equal(bare.level, 1);
    assert.equal(bare.stageLabel, "Met");
    assert.equal(bondLevelProgress(bare), 1);
    assert.equal(decodeAnimalBond(null), null);
    assert.equal(decodeAnimalBond([1]), null);
});

test("the Power line says what earning it takes: one step, never a lesson check first (3.2)", () => {
    const notEarned = {power: {name: "X", earned: false, via: null, at: null}};
    assert.equal(bondPowerLine(notEarned, "Leo"), "Finish one Trial with Leo to learn it.");
    assert.equal(bondPowerLine({power: {name: "X", earned: true, via: "your_trial", at: null}}, "Leo"), "Learned in your own life");
    assert.equal(bondPowerLine({power: {name: "X", earned: true, via: "trial", at: null}}, "Leo"), "Learned by Trial");
    assert.equal(bondPowerLine({power: {name: "X", earned: true, via: "application", at: null}}, "Leo"), "Learned by applying it");
});

test("companions decode in server order and skip rows without a species", () => {
    const rows = decodeCompanionSummaries([
        {species_profile_id: SPECIES, capture_id: "c1", animal: "African Lion", nickname: "Leo", level: 3, stage: "trusted", mastered: true, unread: 2, referral_waiting: false, focus: null, open_trial: null, power: {name: "Step Forward", earned: true}},
        {species_profile_id: "s2", animal: "Meerkat", referral_waiting: true},
        {animal: "No id"}
    ]);
    assert.equal(rows.length, 2);
    assert.equal(companionSummaryName(rows[0]), "Leo the African Lion");
    assert.equal(rows[0].stageLabel, "Trusted");
    assert.equal(rows[0].powerEarned, true);
    assert.equal(rows[1].level, 1);
    assert.equal(companionLevelsBySpecies(rows).get(SPECIES)?.level, 3);
    assert.deepEqual(decodeCompanionSummaries("oops"), []);
});

test("a row's status line is the first that applies", () => {
    const row = {unread: 0, referralWaiting: false, openTrial: null as string | null, focus: null as string | null};
    assert.deepEqual(companionStatusLine({...row, unread: 1}, "I found a warm rock."), {text: "I found a warm rock.", unread: true});
    assert.equal(companionStatusLine({...row, unread: 1, referralWaiting: true}).text, "Sent your way: tap to hear its take");
    assert.equal(companionStatusLine({...row, openTrial: "Walk the long way", focus: "Sleep"}).text, "Your Trial: Walk the long way");
    assert.equal(companionStatusLine({...row, focus: "Sleep"}).text, "Working on: Sleep");
    assert.equal(companionStatusLine(row).text, "Talk to it");
});

test("the chat's bond carries the level", () => {
    assert.deepEqual(decodeChatBond({stage: "met", stage_index: 0, stage_label: "Met", level: 2, strands: {lesson: 10}}), {
        stage: "met",
        stageLabel: "Met",
        level: 2,
        mastered: false,
        strands: {lesson: 10, practice: 0, life: 0}
    });
    assert.equal(bondChipText({level: null, stageLabel: "Met"}), "Met");
    assert.equal(decodeChatBond({level: 2}), null);
    assert.equal(bondStageLabel("long_standing"), "Long-standing");
});

test("your own cards show their animal's bond level, by species id then slug, else their own", () => {
    const rows = decodeCompanionSummaries([
        {species_profile_id: SPECIES, slug: "african-lion", animal: "African Lion", level: 6},
        {species_profile_id: "s2", slug: "meerkat", animal: "Meerkat", level: 3}
    ]);
    assert.equal(ownCardLevel(rows, {speciesProfileId: SPECIES.toUpperCase()}, 1), 6);
    // A folded profile id still finds its animal by slug, in either spelling.
    assert.equal(ownCardLevel(rows, {speciesProfileId: "folded-id", speciesSlug: "african_lion"}, 2), 6);
    assert.equal(ownCardLevel(rows, {speciesSlug: "Meerkat"}, 9), 3);
    assert.equal(ownCardLevel(rows, {speciesProfileId: "unknown", speciesSlug: "okapi"}, 4), 4);
    assert.equal(ownCardLevel([], {speciesProfileId: SPECIES}, 5), 5);
});

test("a row with a referral waiting opens its chat on the referral", () => {
    const REFERRAL = "8a3c4c55-1d9e-4f3a-9c41-2f1d2b3c4d5e";
    const CAPTURE = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
    const [waiting, plain, malformed, noCard] = decodeCompanionSummaries([
        {species_profile_id: SPECIES, capture_id: CAPTURE, animal: "Meerkat", referral_waiting: true, referral_id: REFERRAL.toUpperCase()},
        {species_profile_id: "s2", capture_id: CAPTURE, animal: "Lion", referral_waiting: false, referral_id: null},
        {species_profile_id: "s3", capture_id: CAPTURE, animal: "Okapi", referral_waiting: true, referral_id: 42},
        {species_profile_id: "s4", animal: "Tapir", referral_waiting: true, referral_id: REFERRAL}
    ]);
    assert.equal(waiting.referralId, REFERRAL);
    assert.equal(companionRowHref(waiting), `/app/capture/${CAPTURE}?referral=${REFERRAL}`);
    assert.equal(plain.referralId, null);
    assert.equal(companionRowHref(plain), `/app/capture/${CAPTURE}?talk=1`);
    // A malformed id is no referral: the row still opens the chat.
    assert.equal(malformed.referralId, null);
    assert.equal(companionRowHref(malformed), `/app/capture/${CAPTURE}?talk=1`);
    assert.equal(companionRowHref(noCard), null);
});

test("bond XP is grouped the way the locale groups thousands", () => {
    assert.equal(bondXpText(2480, "en"), "2,480 XP");
    assert.equal(bondXpText(2480, "id"), "2.480 XP");
    assert.equal(bondXpText(12, "en"), "12 XP");
    // A locale the runtime does not know still formats.
    assert.equal(bondXpText(2480, "not a locale").endsWith(" XP"), true);
});

test("frequencies read as difficulty", () => {
    assert.equal(trialDifficulty("LOW"), "Easy");
    assert.equal(trialDifficulty("mid"), "Medium");
    assert.equal(trialDifficulty("HIGH"), "Hard");
    assert.equal(trialDifficulty(null), null);
    assert.equal(trialDifficultyText("Medium"), "Medium");
});

test("the 3.2 words are the SPEC's, word for word, and none of the retired ones is left", () => {
    assert.equal(fillWords(YOUR_STEP_COPY.step.eyebrow, {name: "Leo"}), "Your Trial with Leo");
    assert.equal(YOUR_STEP_COPY.step.otherMessage, "Can I have a different Trial?");
    assert.equal(fillWords(YOUR_STEP_COPY.report.attachNote, {name: "Leo"}), "Optional. It's kept in your record with Leo, and only you can see it.");
    assert.equal(fillWords(YOUR_STEP_COPY.done.xp, {xp: 5}), "+5 XP");
    // Proof bonus (owner, 2026-10-31).
    assert.equal(YOUR_STEP_COPY.report.attachBonus, "Optional: add a photo or video of you doing it for +5 XP");
    assert.equal(fillWords(YOUR_STEP_COPY.done.proofBonus, {n: 5}), "+5 XP for your proof");
    assert.equal(YOUR_STEP_COPY.record.proof, "Proof");
    assert.equal(fillWords(YOUR_STEP_COPY.warmup.resultMessage, {right: 1, n: 3}), "I got 1 of 3 on your warmup.");
    assert.equal(fillWords(YOUR_STEP_COPY.trial.sectionTitle, {name: "Leo"}), "Leo's Trials");
    // C34-LEVELS (CLIENT-SPEC 2, 12-09) names one Level sheet row "Pass its Training" (the Warmup, as iOS words it), so that group is left out here.
    // C34-PROFILE (CONTRACT §3, §6) brings back "Your Trial" (what 3.2 called "Your step") and names the Stats row
    // "Training passed", so the Profile 3.4 words are left out too and "Your Trial" is no longer retired.
    // The card's Bond tab "Lesson check" band is back (owner 2026-12-19, iOS CardLessonCheckBand): its two words are left out too.
    const english = JSON.stringify({...COMPANION_WORDS_EN, ark: {...COMPANION_WORDS_EN.ark, levels: undefined, profile34: undefined, match: {...COMPANION_WORDS_EN.ark.match, lessonCheckBand: undefined, lessonCheckPassed: undefined}}});
    for (const retired of ["Lesson check", "lesson check", "Training", "Apply It Your Way", "Prove it", "Try again tomorrow", "Animal Trials"]) {
        assert.equal(english.includes(retired), false, retired);
    }
});

test("the Debates words are the SPEC's, word for word, and no battle word is left", () => {
    assert.equal(DEBATE_COPY.offer, "Want to hear how other animals would handle this?");
    // One name for it (newcomer UX vet, 2026-10-30, P1-5).
    assert.equal(DEBATE_COPY.start, "Start a debate");
    assert.equal(DEBATE_COPY.startNote, "See how other animals would handle it.");
    assert.equal(DEBATE_COPY.privateNote, "With your own animals. Only you see it.");
    assert.equal(DEBATE_COPY.publicNote, "The community votes. Other people's animals can join too.");
    assert.equal(fillWords(DEBATE_COPY.stakeNote, {credits: 4}), "Each animal puts 1 heart on it. The winner's owner gets 4 Credits.");
    assert.equal(DEBATE_COPY.notPublic, "This one stays private. It's too personal to post.");
    assert.equal(fillWords(DEBATE_COPY.tryWay, {name: "Leo"}), "Try Leo's way");
    assert.equal(fillWords(DEBATE_COPY.catchToEarn, {species: "Gray Wolf"}), "Capture a Gray Wolf to learn its lesson.");
    assert.equal(fillWords(DEBATE_COPY.won, {name: "Leo", credits: 9}), "Leo's way won. +9 Credits");
    assert.equal(DEBATE_COPY.draw, "Not enough votes came in. No hearts or Credits moved.");
    assert.equal(DEBATE_COPY.cantVoteOwn, "You can't vote on a debate you're in.");
    // SPEC section 6.
    assert.equal(DEBATE_COPY.yes, "Yes, start a debate");
    assert.equal(DEBATE_COPY.notNow, "Not now");
    assert.equal(fillWords(DEBATE_COPY.privateLine, {names: "Luna and Pip"}), "Luna and Pip: private debate");
    assert.equal(fillWords(DEBATE_COPY.publicLine, {names: "Luna and Pip"}), "Luna and Pip: public debate");
    assert.equal(DEBATE_COPY.fromCall, "From your call");
    assert.equal(ROSTER_COPY.optIn, "Let my animals join public debates");
    assert.equal(ROSTER_COPY.offRoster, "Out of hearts. Heal a heart for {credits} Credits on its card.");
    assert.equal(HEAL_COPY.one, "Heal a heart: {credits} Credits");
    assert.equal(HEAL_COPY.full, "All hearts full");
    assert.equal(COMPANION_WORDS_EN.debates.tab, "Debates");
    assert.equal(COMPANION_WORDS_EN.card.stats, "Stats");
    const said = (value: unknown): string[] => (typeof value === "string" ? [value] : Object.values(value as Record<string, unknown>).flatMap(said));
    // Owner, 2026-10-31: public with your own animals. "nothing at stake" is the owner's own wording.
    assert.equal(DEBATE_COPY.ownOnly, "Only your animals: nothing at stake.");
    assert.equal(DEBATE_COPY.yourAnimals, "Your animals");
    assert.equal(DEBATE_COPY.othersAnimals, "Other people's animals");
    assert.equal(DEBATE_COPY.noOthers, "No one else's animals can join yet, so yours debate it and the community votes.");
    // Ask the public's note (iOS 390e5c2a) says "Nothing is at stake." in the owner's words too.
    assert.equal(DEBATE_COPY.askPublicNote.endsWith("Nothing is at stake."), true);
    const {ownOnly: _ownOnly, askPublicNote: _askPublicNote, ...retiredChecked} = DEBATE_COPY;
    // Ask the public (owner, 2026-11-03) says the same "nothing at stake".
    assert.equal(COMPANION_WORDS_EN.debateWeb.askedPublicNote, "Asked in public. Nothing at stake: the community picks the way that helps most.");
    const {askedPublicNote: _askedPublicNote, ...webChecked} = COMPANION_WORDS_EN.debateWeb;
    // Hearts are Ark lives (owner, 2026-11-15; AnimalDex docs/ark/HEARTS-LIVES-DESIGN.md section 6): the card's
    // "Restore a heart · 5 Credits" is the owner's own wording, so the Ark-lives heal words are not checked for "Restore".
    const {arkOne: _arkOne, arkRestoring: _arkRestoring, arkNoCredits: _arkNoCredits, ...healChecked} = HEAL_COPY;
    assert.equal(HEAL_COPY.arkOne, "Restore a heart · {credits} Credits");
    const english = said({debate: retiredChecked, roster: ROSTER_COPY, heal: healChecked, web: webChecked}).join("\n");
    for (const retired of ["Battle", "battle", "Opponent", "Rival", "Arena", "Matchup", "Rulebook", "Restore", "stake", "Tier "]) {
        assert.equal(english.includes(retired), false, retired);
    }
});

test("bond copy matches the SPEC word for word", () => {
    assert.equal(BOND_COPY.noFocus.replace("{name}", "Leo"), "Tell Leo what's going on in your life and it will pick something to work on with you.");
    assert.equal(BOND_COPY.livesItsLesson, "You live its lesson.");
    assert.equal(YOUR_STEP_COPY.trial.pickedMessage.replace("{difficulty}", "Easy"), "I'll try your Easy Trial.");
    assert.equal(COMPANIONS_COPY.empty, "Capture an animal to meet your first companion.");
    assert.equal(COMPANIONS_COPY.masteredCount.replace("{n}", "2"), "2 mastered");
});

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const localeLabels = (locale: string) => JSON.parse(readFileSync(join(repoRoot, "src/data/locales", `${locale}.json`), "utf8")).companions;

function keyPaths(value: unknown, prefix = ""): string[] {
    if (!value || typeof value !== "object") return [prefix];
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keyPaths(child, prefix ? `${prefix}.${key}` : key));
}

test("the label files carry every companion word: English as the SPEC says it, Indonesian for each", () => {
    assert.deepEqual(localeLabels("en"), COMPANION_WORDS_EN);
    const indonesian = localeLabels("id");
    assert.deepEqual(keyPaths(indonesian).sort(), keyPaths(COMPANION_WORDS_EN).sort());
    // Every placeholder survives the translation.
    const english = companionWords(localeLabels("en"));
    const translated = companionWords(indonesian);
    for (const path of keyPaths(COMPANION_WORDS_EN)) {
        const read = (words: unknown) => path.split(".").reduce<unknown>((at, key) => (at as Record<string, unknown>)[key], words) as string;
        const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
        assert.deepEqual(placeholders(read(translated)), placeholders(read(english)), path);
    }
});

test("a locale's companion words lay over the English, key by key", () => {
    const words = companionWords({list: {title: "Teman", sayHello: "  "}, stages: {trusted: "Dipercaya"}, bond: "oops"});
    assert.equal(words.list.title, "Teman");
    // A blank or missing word reads in English.
    assert.equal(words.list.sayHello, "Talk to it");
    assert.equal(words.bond.talkToIt, "Talk to it");
    assert.equal(companionWords(null).displayName, "{nickname} the {animal}");
    assert.equal(fillWords("{n} mastered · {n}", {n: 2}), "2 mastered · 2");
    assert.equal(fillWords("Hi {name}", {}), "Hi {name}");
});

test("the bond reads in the reader's words, the server's stage label only for a stage this build does not know", () => {
    const id = companionWords(localeLabels("id"));
    assert.equal(bondChipText({level: 4, stage: "working_together", stageLabel: "Working together"}, id), "Level 4 · Bekerja sama");
    assert.equal(bondStageText({stage: "new_stage", stageLabel: "Brand new"}, id), "Brand new");
    assert.equal(companionSummaryName({nickname: "Luna", animal: "Gray Wolf"}, id), "Luna sang Gray Wolf");
    assert.equal(companionStatusLine({unread: 0, referralWaiting: false, openTrial: null, focus: "Tidur"}, null, id).text, "Sedang kita kerjakan: Tidur");
    assert.equal(bondPowerLine({power: {name: "X", earned: false, via: null, at: null}}, "Leo", id), "Selesaikan satu Uji Coba bersama Leo untuk memetiknya.");
    assert.equal(trialDifficultyText("Hard", id), "Sulit");
    assert.equal(bondXpText(2480, "id", id), "2.480 XP");
});

test("the level and XP read once, in the Bond tab's header; rows and chips say the stage", () => {
    assert.equal(bondLevelXpText({level: 7, xp: 2480}, "en"), "Bond level 7 · 2,480 XP");
    const id = companionWords(localeLabels("id"));
    assert.equal(bondLevelXpText({level: 7, xp: 12}, "id", id), "Level ikatan 7 · 12 XP");
    assert.equal(bondStageText({stage: "working_together", stageLabel: "Working together"}, id), "Bekerja sama");
});
