import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

// The chat engine (strategy, 2026-11-04), ported from the apps'
// supabase/functions/_shared at strategy/chat-engine: turn kinds, the angle,
// routing, the crisis check, age bands and the reply guards, and the stream
// route that wires them for the guest Talk API and the signed-in chat.
import {heuristicTurnKind, shorthandIn} from "@/lib/ask-animaldex/turn-kind";
import {angleForClient, askRecordFacets, chooseAngle, parseAngleCandidates} from "@/lib/ask-animaldex/angle";
import {DEFAULT_CHAT_ROUTING, deepModelFor, parseChatRoutingConfig, quickSensitive, routeChatTurn} from "@/lib/ask-animaldex/chat-routing";
import {settingIncludes} from "@/lib/ask-animaldex/tester-setting";
import {crisisDecision, parseCrisisCheck} from "@/lib/ask-animaldex/crisis";
import {crisisReplyText, resolveCrisisCountry} from "@/lib/ask-animaldex/crisis-helplines";
import {ageBandFor, ageRestrictedBody, teenMemoryAllowed} from "@/lib/ask-animaldex/age-band";
import {imagesUsed, newStepAllowed, turnGuideLines} from "@/lib/ask-animaldex/reply-guards";
import {askKindVerdictPromptSection, askWithChosenLatch, buildAskKindVerdictPrompt, parseAskTurnRead} from "@/lib/ask-animaldex/kind-verdict";
import {askSharedRuleLines, buildAskStreamingSystemBlocks, buildAskStreamingSystemPrompt} from "@/lib/ask-animaldex/prompt";
import {companionLoopRules, secondOpinionFields, SECOND_OPINION_LABEL} from "@/lib/ask-animaldex/companion-focus";
import {parseAskMemoryDelta} from "@/lib/ask-animaldex/companion";

const flat = (text: string) => text.replace(/\s+/g, " ");

test("turn kinds: an idea, a decision, a problem, small talk, and shorthand spelled out", () => {
    assert.equal(heuristicTurnKind("I'm thinking of starting a podcast"), "idea");
    assert.equal(heuristicTurnKind("should I move to Lisbon or stay?"), "decision");
    assert.equal(heuristicTurnKind("my flatmate keeps eating my food"), "problem");
    assert.equal(heuristicTurnKind("hi pet"), "chat");
    assert.deepEqual(shorthandIn("wdyn").map((item) => item.term), ["wdyn"]);
});

test("the read: an idea's latches, the least obvious unheard one chosen, read as the animal's take", () => {
    const read = parseAskTurnRead({
        kind: "idea",
        safety: false,
        app: false,
        obvious: "Pick a niche and post weekly",
        latches: [
            {from: "power", behaviour: "Lionesses encircle prey from fixed positions", twist: "Fixed seats", fit: 4, fresh: 3},
            {from: "system_dynamics", behaviour: "The roar is an honest count of who is there", twist: "Claim only your real audience", fit: 5, fresh: 5}
        ]
    });
    assert.equal(read.kind, "idea");
    const chosen = askWithChosenLatch(read.verdict);
    assert.equal(chosen?.latch?.source, "system_dynamics");
    assert.equal(askWithChosenLatch(read.verdict, ["roar honest count there"])?.latch?.source, "power");
    const section = askKindVerdictPromptSection(chosen!);
    assert.ok(section.startsWith("your_kinds_take — read before this reply"));
    assert.ok(section.includes('"from":"your System Dynamics"'));
    assert.deepEqual(parseAskTurnRead({kind: "chat", safety: false, app: true}), {
        kind: "chat",
        safety: false,
        app: true,
        depth: null,
        open_to_action: false,
        sensitive: false,
        verdict: null
    });
    assert.equal(parseAskTurnRead({kind: "problem", safety: true, verdict: "Leave"}).verdict, null);
    const prompt = flat(buildAskKindVerdictPrompt({animalName: "African Lion", powerName: "Pride Command", message: "x", heard: ["lionesses encircle prey"]}));
    assert.ok(prompt.includes("0. needs: in one sentence, what they want from this reply"));
    assert.ok(prompt.includes("1. kind: the shape of the take."));
    assert.ok(prompt.includes('already heard from it (find others): "lionesses encircle prey"'));
});

test("the web packet's facets reach the latches, and the chip needs the species", () => {
    const facets = askRecordFacets({
        power: {behavioralEvidence: [{title: "Cooperative Hunting", observation: "Lionesses encircle prey.", biologicalFunction: "", interpretation: ""}]},
        systemDynamics: {
            archetypeName: "Coalition-Held Territory",
            mechanism: null,
            frequency: {primary: "MID", behavior: "BIMODAL", modes: [{name: "Roaring", frequency: "MID"}]},
            crossDomain: [],
            failureModes: [{title: "The Roar Is an Honest Count", explanation: "Numbers must be real."}],
            transition: null
        },
        interestingFacts: ["A roar carries eight kilometres."],
        identification: [],
        diet: "Ungulates.",
        predators: null,
        sleepPattern: null
    } as never);
    assert.ok(facets.system_dynamics.includes("where it fails: The Roar Is an Honest Count: Numbers must be real."));
    assert.ok(facets.power[0].startsWith("Cooperative Hunting"));
    assert.ok(facets.field_guide.includes("food: Ungulates."));
    const angle = chooseAngle({candidates: parseAngleCandidates([{from: "power", behaviour: "Hunts as a line at dusk", fit: 4}])});
    assert.deepEqual(angleForClient(angle, "s1"), {behaviour: "Hunts as a line at dusk", source: "power", species_profile_id: "s1"});
    assert.equal(angleForClient(angle, null), null);
});

test("routing: Haiku for a hello and small talk, the deep model at medium or more for a real turn", () => {
    const base = {
        depth: "full" as "full" | "light" | null,
        greeting: false,
        call: false,
        isPro: false,
        personaEffort: "low" as const,
        maxEffort: "medium",
        config: DEFAULT_CHAT_ROUTING,
        chatModel: "claude-opus-5-5",
        callModel: "claude-haiku-5-5"
    };
    assert.deepEqual(routeChatTurn({...base, depth: "light"}), {tier: "small_talk", model: "claude-haiku-5-5", effort: "low", thinking: "off", fallback: false});
    assert.deepEqual(routeChatTurn(base), {tier: "deep", model: "claude-sonnet-5-5", effort: "medium", thinking: "adaptive", fallback: true});
    assert.deepEqual(routeChatTurn({...base, isPro: true}), {tier: "deep", model: "claude-opus-5-5", effort: "medium", thinking: "adaptive", fallback: true});
    assert.equal(routeChatTurn({...base, greeting: true}).model, "claude-haiku-5-5");
    assert.equal(parseChatRoutingConfig({turn_routing: false}).enabled, false);
    // 3.4: a turn nobody could read goes to the deep model, never guessed from its words.
    assert.deepEqual(routeChatTurn({...base, depth: null}), routeChatTurn(base));
    // Ark snaps: a turn with the live snap block goes to the deep model, a hello and small talk at low effort.
    assert.deepEqual(routeChatTurn({...base, greeting: true, liveMedia: true}), {tier: "deep", model: "claude-sonnet-5-5", effort: "low", thinking: "adaptive", fallback: true});
    assert.deepEqual(routeChatTurn({...base, depth: "light", liveMedia: true}), {tier: "deep", model: "claude-sonnet-5-5", effort: "low", thinking: "adaptive", fallback: true});
});

test("a sensitive turn thinks at low for whom the setting names; never where someone may be in danger, nor unread", async () => {
    const env = (extra: Record<string, string> = {}) => (name: string) => ({ANIMAL_CHAT_QUICK_SENSITIVE: "testers", ...extra} as Record<string, string>)[name];
    const askedFor: Array<string | undefined> = [];
    const isTester = (setting: string | undefined) => (askedFor.push(setting), Promise.resolve(true));
    const sensitive = {depth: "full" as const, sensitive: true, safety: false};
    assert.equal(await quickSensitive(env(), sensitive, false, isTester), true);
    // What they are working on is sensitive, though these words are not.
    assert.equal(await quickSensitive(env(), {...sensitive, sensitive: false}, true, isTester), true);
    assert.equal(await quickSensitive(env(), sensitive, false, () => Promise.resolve(false)), false);
    assert.deepEqual(askedFor, ["testers", "testers"]);
    // Nobody is even looked up for the rest: not sensitive, in danger, unread, or Claude answers.
    for (const [read, focus] of [[{...sensitive, sensitive: false}, false], [{...sensitive, safety: true}, true], [{}, true], [null, true], [undefined, true]] as const) {
        assert.equal(await quickSensitive(env(), read, focus, isTester), false);
    }
    assert.equal(await quickSensitive(env({LLM_PROVIDER: "anthropic"}), sensitive, false, isTester), false);
    assert.equal(askedFor.length, 2);
    // A report on their step and a Trial question keep their longer think; every other turn is as it was.
    const base = {depth: "full" as const, greeting: false, call: false, isPro: false, personaEffort: "low" as const, maxEffort: "medium", config: DEFAULT_CHAT_ROUTING, chatModel: "claude-opus-5-5", callModel: "claude-haiku-5-5"};
    assert.deepEqual(routeChatTurn({...base, quick: true}), {...routeChatTurn(base), effort: "low"});
    assert.equal(routeChatTurn({...base, quick: true, forceDeep: true}).effort, "medium");
    assert.deepEqual(routeChatTurn({...base, quick: false}), routeChatTurn(base));
    // The setting itself: read only for "testers", and a failed read means no.
    let reads = 0;
    const profiles = (row: unknown) => ({from: () => ({select: () => ({eq: () => ({maybeSingle: () => (reads++, row instanceof Error ? Promise.reject(row) : Promise.resolve({data: row}))})})})});
    for (const [setting, row, on] of [["true", null, true], [" Testers ", {is_dev_tester: true}, true], ["testers", {is_dev_tester: false}, false], ["testers", null, false], ["testers", new Error("down"), false], [undefined, {is_dev_tester: true}, false], ["yes", {is_dev_tester: true}, false]] as const) {
        assert.equal(await settingIncludes(profiles(row), "someone", setting), on, String(setting));
    }
    assert.equal(reads, 4);
    assert.equal(await settingIncludes(profiles({is_dev_tester: true}), null, "testers"), false, "nobody signed in");
});

test("the best model for verified Pro only (DECISIONS 618): Sonnet 5.5 for everyone else, one config column", () => {
    const base = {
        depth: "full" as "full" | "light" | null, greeting: false, call: false, isPro: false, personaEffort: "low" as const,
        maxEffort: "medium", config: DEFAULT_CHAT_ROUTING, chatModel: "claude-opus-5-5", callModel: "claude-haiku-5-5"
    };
    assert.equal(deepModelFor(DEFAULT_CHAT_ROUTING, false), "claude-sonnet-5-5");
    assert.equal(deepModelFor(null, true), "claude-opus-5-5");
    const config = parseChatRoutingConfig({deep_model_free: "claude-haiku-5-5", deep_model_pro: "claude-fable-5-2"});
    assert.deepEqual([deepModelFor(config, false), deepModelFor(config, true)], ["claude-haiku-5-5", "claude-fable-5-2"]);
    // Small talk stays on the fast model for Pro too (the reply-speed path).
    assert.equal(routeChatTurn({...base, depth: "light", isPro: true}).model, "claude-haiku-5-5");
    // Routing off: the one chat model for Pro, the free model for the rest.
    const off = {...DEFAULT_CHAT_ROUTING, enabled: false};
    assert.equal(routeChatTurn({...base, config: off, isPro: true}).model, "claude-opus-5-5");
    assert.equal(routeChatTurn({...base, config: off}).model, "claude-sonnet-5-5");
});

test("a crisis: the classifier decides, and the fixed reply gives local lines in the reader's language", () => {
    assert.equal(crisisDecision({check: parseCrisisCheck({risk: "crisis", category: "suicide"}), patternHit: false}).crisis, true);
    assert.equal(crisisDecision({check: parseCrisisCheck({risk: "none"}), patternHit: true}).crisis, false);
    assert.equal(crisisDecision({check: null, patternHit: true}).source, "pattern");
    assert.equal(resolveCrisisCountry({requestCountry: "us"}), "US");
    const us = crisisReplyText({country: "US"});
    assert.ok(us.includes("- 988 Suicide & Crisis Lifeline: call or text 988"));
    assert.ok(us.includes("call 911"));
    assert.ok(crisisReplyText({languageName: "French", country: "FR"}).includes("3114"));
    assert.ok(crisisReplyText({country: null}).includes("findahelpline.com"));
});

test("Indonesia and Malaysia give their health ministries' lines (verified Nov 2026, as the apps)", () => {
    const indonesia = crisisReplyText({languageName: "Indonesian", country: resolveCrisisCountry({languageName: "Indonesian"})});
    assert.ok(indonesia.includes("Healing119 (Kemenkes): 119 ekstensi 8, atau WhatsApp lewat healing119.id"), indonesia);
    assert.ok(indonesia.includes("112 (atau 119)"), indonesia);
    const malaysia = crisisReplyText({country: "MY"});
    assert.ok(malaysia.indexOf("Befrienders KL") < malaysia.indexOf("Talian HEAL"), malaysia);
    assert.ok(malaysia.includes("15555 (8am to midnight)"));
});

test("age bands, the under-13 refusal and teen memory", () => {
    const now = new Date("2026-11-04T00:00:00Z");
    assert.equal(ageBandFor(2014, now), "under_13");
    assert.equal(ageBandFor(2013, now), "teen");
    assert.equal(ageBandFor(null, now), "unknown");
    assert.equal(ageRestrictedBody(null).code, "age_restricted");
    assert.equal(teenMemoryAllowed("Has a crush on someone"), false);
    const raw = {add: [{fact: "Lives in Leeds with an aunt", kind: "context"}, {fact: "Is learning to skateboard", kind: "goal"}]};
    assert.deepEqual(parseAskMemoryDelta(raw, new Set(), {teen: true}).add.map((item) => item.fact), ["Is learning to skateboard"]);
});

test("reply guards: a repeated picture, a step a day, the turn's guide", () => {
    assert.equal(imagesUsed(["An arm regrows slowly.", "The arm regrows again."])[0], "arm regrows");
    const now = new Date("2026-11-04T18:00:00Z");
    const open = {step: "Ask for one hour", set_at: "2026-11-04T09:00:00Z"};
    assert.equal(newStepAllowed({openTrial: open, newStep: "Something new", reportedDone: false, userMessage: "ok", now}), false);
    assert.equal(newStepAllowed({openTrial: open, newStep: "Something new", reportedDone: false, userMessage: "a different step please", now}), true);
    // A debate's chosen way waiting for its step (AnimalDex e9d0e246) always gets through, even over a same-day step.
    assert.equal(newStepAllowed({openTrial: open, newStep: "Something new", reportedDone: false, userMessage: "ok", chosenWay: true, now}), true);
    // The button "A different Trial" sends its sentence in the page's language: another Trial the same day.
    for (const lang of ["en", "id"]) {
        const said = /"otherMessage": "([^"]+)"/.exec(readFileSync(new URL(`../data/locales/${lang}.json`, import.meta.url), "utf8"))?.[1];
        assert.ok(said, lang);
        assert.equal(newStepAllowed({openTrial: open, newStep: "Something new", reportedDone: false, userMessage: said, now}), true, said);
    }
    const guide = turnGuideLines({kind: "chat", hasTake: false, message: "hru", replies: [], depth: "light"});
    assert.ok(guide[0].startsWith("this_turn — small talk."));
    assert.ok(guide.some((line) => line.includes("hru = how are you")));
});

test("the shared rules are one cached block, the same for every animal", () => {
    const a = buildAskStreamingSystemBlocks({scope: "species", animalName: "African Lion", mode: "auto"});
    const b = buildAskStreamingSystemBlocks({scope: "species", animalName: "Gray Wolf", mode: "chat", languageName: "Spanish"});
    assert.equal(a[0], b[0]);
    assert.equal(a[0], askSharedRuleLines().join("\n"));
    assert.equal(buildAskStreamingSystemPrompt({scope: "species", animalName: "African Lion", mode: "auto"}), a.join("\n\n"));
    // Each block carries its own cache breakpoint (providers.ts is server-only, so read as source).
    const providers = readFileSync(new URL("./ask-animaldex/providers.ts", import.meta.url), "utf8");
    assert.ok(providers.includes("system: claudeSystemBlocks(params.systemPrompt),"));
    assert.ok(providers.includes('{type: "ephemeral" as const}'));
    assert.ok(providers.includes('{type: "ephemeral" as const, ttl: "1h" as const}'));
    const shared = flat(a[0]);
    assert.ok(shared.includes("say plainly that you are an AI speaking as this animal"));
    assert.ok(shared.includes("gets no side: build on it"));
    assert.equal(buildAskStreamingSystemBlocks({scope: "general"}).length, 1);
});

test("after an idea or a decision, the debate offer is a second opinion", () => {
    assert.ok(flat(companionLoopRules({offersSteps: true, debates: true}).join("\n")).includes("hear two more of their animals on it"));
    assert.deepEqual(secondOpinionFields({isPro: false, privateDebatesToday: 1}), {kind: "second_opinion", label: SECOND_OPINION_LABEL, paywall: "second_opinion"});
});

test("the stream route wires it: age gate, crisis before the limit, routing, the guide, turn_kind and angle", () => {
    const route = readFileSync(new URL("../app/api/ask/stream/route.ts", import.meta.url), "utf8");
    assert.ok(route.includes('if (ageBand === "under_13") {'));
    assert.ok(route.includes("return askJson(ageRestrictedBody(askLanguageName(body.locale)), 403);"));
    assert.ok(route.indexOf('if (ageBand === "under_13") {') < route.indexOf("if (rate && !rate.allowed) {"));
    assert.ok(route.includes("// Out of messages is never a reason to miss an emergency."));
    assert.ok(route.includes('request.headers.get("cf-ipcountry")'));
    assert.ok(route.includes("requestAskTurnRead({"));
    assert.ok(route.includes("facets: askRecordFacets(verdictSpecies),"));
    assert.ok(route.includes("const route = speaksAsAnimal && !isCall && service"));
    assert.ok(route.includes("turnGuide: speaksAsAnimal"));
    assert.ok(route.includes("...(speaksAsAnimal ? {turn_kind: turnKind, angle: clientAngle} : {})"));
    assert.ok(route.includes("recordAngleHeard(service, {userId, speciesProfileId: speciesId, angle: chosenAngle})"));
    assert.ok(route.includes("secondOpinionFields({isPro: rate?.isPro === true"));
    assert.ok(route.includes("buildAskStreamingSystemBlocks(promptOptions)"));
    // turn_kind and angle ride in `closing`, spread into the done event itself (top level, as the apps read them).
    // (SHOWCASE: the choices under a bare @mention ride in `done` as `mention_choices`, via `showcaseDone`.)
    // (Animal Bond: the follow-ups are the guarded ones, the same as split.followUps while every Bond switch is off,
    // and an intent_chip rides along only when one was offered. The new Talk: `lesson_done` once a story was told to the end;
    // `advice_done` once their advice for an animal in trouble was paid.)
    assert.ok(route.includes("send({done: true, follow_up_prompts: followUps, ...closing, ...companionFields, ...lessonDone, ...paidAdvice, ...(next ? {next} : {}), ...showcaseDone, ...(intentChip ? {intent_chip: intentChip} : {})});"));
    assert.ok(route.includes("const followUps = again !== null ? [] : bondGuard ? bondGuard.followUps(split.followUps) : split.followUps;"));
    assert.ok(/return fixedResponse\(text, \{\s+turn_kind: "crisis" as TurnKind,\s+angle: null,\s+signed_in: viewer\.signedIn,\s+conversation_mode: "auto",/.test(route));
    // A public chat's step only for a client that draws it.
    assert.ok(route.includes('const publicSteps = publicChat && advertised.includes("step") && !isCall && !isGreeting'));
});

test("a take that clearly works beats a fresher one that only just fits, as in the apps", () => {
    // The blind eval (2026-11-06): the freshest fit-3 twists lost on usefulness.
    const pair = [
        {source: "system_dynamics" as const, behaviour: "Rests for weeks between hunts", twist: "Practise once a month", fit: 3, fresh: 5},
        {source: "power" as const, behaviour: "Repeats a short call every dawn", twist: "Ten minutes every morning", fit: 5, fresh: 3}
    ];
    assert.equal(chooseAngle({candidates: pair})?.behaviour, "Repeats a short call every dawn");
    assert.equal(chooseAngle({candidates: [pair[0], {...pair[1], fit: 3}]})?.behaviour, "Rests for weeks between hunts");
});

test("a question left unanswered is not asked again, and two replies in a row never end on one (owner, 2 January 2027)", () => {
    const asked = ["You never had a turn.\n\nWho always does something for you?"];
    const ending = (params: Partial<Parameters<typeof turnGuideLines>[0]>) =>
        turnGuideLines({kind: null, hasTake: false, message: "And why?", replies: asked, rich: true, ...params}).filter((line) => line.startsWith("this_reply_ending"));
    assert.deepEqual(ending({}), [
        'this_reply_ending — your last reply ended on "Who always does something for you?". Don\'t ask it again, and end this one without a question, unless you cannot help without one.'
    ]);
    assert.deepEqual(ending({replies: [...asked, "You phone first this time."]}), []);
    // Never on a call (not rich), in a crisis, or where something sensitive is told.
    for (const off of [{rich: false}, {kind: "crisis" as const}, {sensitive: true}, {replies: []}]) assert.deepEqual(ending(off), []);
});
