import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {arkStoryRefusal, ARK_STORY_MIN_ON_SCREEN} from "@/lib/ark-clips/moment-picker";
import {arkStoryBeats, arkStoryCaption, arkStoryLessonLine, arkStoryScript, arkStorySubtitles, arkStoryTimeline, checkArkStoryWords, lessonAfterName, withSmoothedWords, type ArkStoryInput} from "@/lib/ark-clips/story";
import {arkStoryOnScreen} from "@/lib/ark-clips/story-render";
import {ARK_STORY_GOOGLE_VOICES} from "@/lib/ark-clips/story-voice";
import {ASK_CHAT_VOICE_KEYS} from "@/lib/ask-animaldex/persona";

/** C34-MINISTORY: an Ark moment as a mini story (setup, tension, the moment, the Power's lesson), told by the animal. */

const pelican: ArkStoryInput = {
    type: "hunt",
    speaker: {name: "Great White Pelican"},
    other: {name: "Walking Catfish"},
    facts: {hungryHours: 20},
    record: "The Great White Pelican ate a Walking Catfish",
    principle: {name: "Scoop Strategy", motto: "Scoop cleanly.", core: "The right tool turns effort into one clean motion.", example: null, basis: "Great White Pelicans use large bill pouches to scoop fish."},
    behaviour: ["Great White Pelicans use large bill pouches to scoop fish."]
};

test("the templates: first person, the species and the Ark named, the record's other animal and its facts, nothing else", () => {
    const script = arkStoryScript(pelican)!;
    assert.deepEqual(script.lines.map((l) => l.text), [
        "I'm a Great White Pelican on the AnimalDex Ark, and I'm hungry.",
        "I haven't eaten for 20 hours. Then I spot a Walking Catfish.",
        "I strike, and the Walking Catfish is mine."
    ]);
    assert.equal(script.kind, "meal");
    assert.deepEqual(script.power, {name: "Scoop Strategy", line: "The right tool turns effort into one clean motion.", template: "power", args: {name: "Scoop Strategy"}});
    assert.equal(script.lessonSpoken, "My lesson: Scoop Strategy. The right tool turns effort into one clean motion.");
    assert.equal(script.cta.talk, "Talk to this pelican in AnimalDex");
    // (The apps' languages: each line keeps its template and arguments.)
    assert.equal(script.lines[1].template, "I haven't eaten for {span}. Then I spot {a_prey}.");
    assert.deepEqual(script.lines[1].args, {span: "20 hours", a_prey: "a Walking Catfish"});
    // (No hunger in the record, no prey: no "hungry for", no prey named.)
    assert.equal(arkStoryScript({...pelican, other: null, facts: {}})!.lines[0].text, "I'm a Great White Pelican on the AnimalDex Ark, and I'm looking for food.");
});

test("each kind's story: courting with her answer, play, young, escape told by the prey, contest; forage-only kinds none", () => {
    const court = arkStoryScript({...pelican, type: "power", shows: "display", speaker: {name: "Green Peafowl", sex: "m"}, other: {name: "Green Peafowl", sex: "f"}, facts: {attempts: 3}, accepted: false})!;
    assert.equal(court.kind, "courting");
    assert.deepEqual(court.lines.map((l) => l.text), ["I'm a Green Peafowl on the AnimalDex Ark, and I'm looking for a mate.", "A female is watching. This is my 3rd try.", "So I show off everything I've got. Not this time."]);
    assert.equal(arkStoryScript({...pelican, type: "birth", speaker: {name: "Smooth-coated Otter"}, other: null, facts: {litter: 3}})!.lines[2].text, "Here they are: three baby Smooth-coated Otters.");
    const escape = arkStoryScript({...pelican, type: "escape", speaker: {name: "Wild Boar"}, other: {name: "Eurasian Wolf"}, facts: {}})!;
    assert.deepEqual(escape.lines.map((l) => l.text), ["I'm a Wild Boar on the AnimalDex Ark, and I'm being hunted.", "A Eurasian Wolf has spotted me.", "I run, and I get away."]);
    assert.equal(arkStoryScript({...pelican, type: "play", speaker: {name: "Smooth-coated Otter"}, other: null})!.lines[2].text, "So we play.");
    assert.equal(arkStoryScript({...pelican, type: "contest", speaker: {name: "Red Deer"}, rivals: 2})!.lines[1].text, "Two rivals want it too.");
    assert.equal(arkStoryScript({...pelican, type: "forage", other: null})!.kind, "meal");
});

test("the lesson line: the stored lesson when it is a lesson, else the motto said as a sentence; never invented", () => {
    assert.equal(arkStoryLessonLine({name: "Confident Display Strategy", motto: "Show Your Colors.", core: "The Green Peafowl's vibrant plumage and confident displays are key to attracting mates.", example: null, basis: null}, "Green Peafowl"), "Show your colors.");
    assert.equal(arkStoryLessonLine({name: "Crowned Dance", motto: "Dance the crown.", core: "Let movement carry the signal.", example: null, basis: null}, "Grey Crowned Crane"), "Let movement carry the signal.");
    assert.equal(arkStoryLessonLine(null, "Grey Heron"), null);
    assert.equal(lessonAfterName("My lesson: Scoop Strategy. The right tool turns hard work into one clean move.", "Scoop Strategy"), "The right tool turns hard work into one clean move.");
});

test("the wording pass is kept only when it says nothing the inputs do not (the owner's 'no all day, no made-up numbers')", () => {
    const script = arkStoryScript(pelican)!;
    const sources = [pelican.record, ...pelican.behaviour, "Scoop cleanly.", "The right tool turns effort into one clean motion."];
    const good = {setup: script.lines[0].text, tension: "I haven't eaten for 20 hours. Then I spot a Walking Catfish.", moment: "One clean scoop, and the Walking Catfish is mine. Pelicans like me fish with our bill pouches.", lesson: "My lesson: Scoop Strategy. The right tool turns hard work into one clean move."};
    assert.deepEqual(checkArkStoryWords(script, good, sources), []);
    const kept = withSmoothedWords(script, good);
    assert.equal(kept.lines[2].text, good.moment);
    assert.equal(kept.lines[2].template, "I strike, and the {prey} is mine.", "the template stays for the apps");
    assert.equal(kept.power!.line, "The right tool turns hard work into one clean move.", "the card shows the lesson as said");
    const bad = (patch: Partial<typeof good>) => checkArkStoryWords(script, {...good, ...patch}, sources);
    assert.ok(bad({tension: "I've waited all day. Then I spot a Walking Catfish."}).some((p) => /all day/.test(p)));
    assert.ok(bad({tension: "I haven't eaten for 30 hours. Then I spot a Walking Catfish."}).some((p) => /number 30/.test(p)));
    assert.ok(bad({tension: "Then I spot a fish."}).some((p) => /Walking Catfish/.test(p)));
    assert.ok(bad({setup: "I'm a pelican, and I'm hungry."}).some((p) => /species|AnimalDex Ark/.test(p)));
    assert.ok(bad({moment: "Three quick stabs and it's dead."}).length > 0);
    assert.ok(bad({lesson: "My lesson: Scooping. Use the right tool."}).some((p) => /lesson's name/.test(p)));
});

test("the timeline: the lines in turn, the moment's not before the act, the card ≥ 4.2 s, the clip 15–25 s", () => {
    const marks = {start: 0, act: 4, actEnd: 15, end: 17, total: 19};
    const lines = [{beat: "setup" as const, text: "a", seconds: 3.2}, {beat: "tension" as const, text: "b", seconds: 2.4}, {beat: "moment" as const, text: "c", seconds: 4.1}];
    const t = arkStoryTimeline(lines, {seconds: 4.5}, marks);
    assert.equal(t.cues[0].start, 0.25);
    assert.ok(t.cues[1].start >= t.cues[0].start + 3.2);
    assert.ok(t.cues[2].start >= marks.act, "the moment's line as the act plays");
    assert.ok(t.total >= 15 && t.total <= 25);
    assert.ok(t.total - t.cardAt >= 4.2 && t.total - t.cardAt >= 4.5 + 1.0);
    assert.ok(t.cues.every((c) => c.stop <= t.cardAt), "no subtitle under the card");
    // (Long lines: still 25 s at most.)
    const long = arkStoryTimeline(lines.map((l) => ({...l, seconds: 7})), {seconds: 6}, marks);
    assert.equal(long.total, 25);
    // (Short lines: 15 s at least.)
    assert.equal(arkStoryTimeline(lines.map((l) => ({...l, seconds: 1})), {seconds: 1}, {...marks, actEnd: 6}).total, 15);
    // (Subtitles: at most ~52 characters each, timed within the line.)
    const subs = arkStorySubtitles({beat: "moment", text: "One clean scoop, and the Walking Catfish is mine. Pelicans like me fish with our big bill pouches.", start: 6, stop: 11, voiceAt: 6, voiceSeconds: 4.8});
    assert.ok(subs.length >= 2 && subs.every((s) => s.text.length <= 60));
    assert.equal(subs[0].start, 6);
    // (A long sentence breaks before a joining word, never after "from" or "the".)
    const split = arkStorySubtitles({beat: "moment", text: "Pelicans like me scoop fish from shallow water with our big bill pouches.", start: 6, stop: 11, voiceAt: 6, voiceSeconds: 4.8});
    assert.deepEqual(split.map((s) => s.text), ["Pelicans like me scoop fish", "from shallow water with our big bill pouches."]);
});

test("stored with the moment: the beats' templates, arguments, English and times; the caption says the story, lesson and the real-animals line", () => {
    const script = arkStoryScript(pelican)!;
    const t = arkStoryTimeline(script.lines.map((l) => ({beat: l.beat, text: l.text, seconds: 3})), {seconds: 4}, {start: 0, act: 3, actEnd: 14, end: 16, total: 18});
    const beats = arkStoryBeats(script, t, "google");
    assert.equal(beats.v, 1);
    assert.equal(beats.beats.length, 3);
    assert.equal(beats.beats[0].template, "I'm {a_species} {where}, and I'm hungry.");
    assert.equal(beats.power!.from, t.cardAt);
    assert.equal(beats.voice, "google");
    const caption = arkStoryCaption(script);
    assert.match(caption, /^I'm a Great White Pelican on the AnimalDex Ark, and I'm hungry\.\n/);
    assert.match(caption, /Its lesson: Scoop Strategy\./);
    assert.match(caption, /Real animals, caught by our players\. Watch live: animaldex\.app\/ark$/);
});

test("the story picker: real actions in daylight, big enough to see, no insects; the star on screen ≥ 70%", () => {
    const base = {type: "hunt" as const, light: "day" as const, lengthM: 1.3, charisma: "high" as const, species: "Great White Pelican"};
    assert.equal(arkStoryRefusal(base), null);
    assert.match(arkStoryRefusal({...base, light: "night"})!, /dark/);
    assert.match(arkStoryRefusal({...base, type: "forage"})!, /not an action/);
    assert.match(arkStoryRefusal({...base, type: "death"})!, /not an action/);
    assert.match(arkStoryRefusal({...base, species: "Stag Beetle", lengthM: 0.07, charisma: "small"})!, /insect/);
    assert.match(arkStoryRefusal({...base, species: "House Mouse", lengthM: 0.15, charisma: "small"})!, /too small/);
    assert.equal(ARK_STORY_MIN_ON_SCREEN, 0.7);
    // (On screen: looks outside the cuts with the star mostly drawn and big enough.)
    assert.equal(arkStoryOnScreen([[1, 0.1, 0], [2, 0.1, 0.9], [3, 0.01, 0], [9, 0.1, 1]], [{from: 8, to: 10}]), 0.33);
    assert.equal(arkStoryOnScreen([], []), null);
});

test("one voice per body type: every chat archetype has its Google fallback; ElevenLabs only when the month's characters cover the clip", () => {
    for (const key of ASK_CHAT_VOICE_KEYS) assert.match(ARK_STORY_GOOGLE_VOICES[key], /^en-US-Chirp3-HD-/);
    const voice = readFileSync(new URL("./ark-clips/story-voice.ts", import.meta.url), "utf8");
    assert.match(voice, /api\.elevenlabs\.io\/v1\/user\/subscription/);
    assert.match(voice, /left >= characters \+ 20 && arkStoryCanSpend\(/);
    // (The recorder's story branch: the Discover copy without words, the beats returned with the moment.)
    const recorder = readFileSync(new URL("./ark-clips/recorder.ts", import.meta.url), "utf8");
    assert.match(recorder, /if \(options\.story\) \{/);
    assert.match(readFileSync(new URL("./ark-clips/story-render.ts", import.meta.url), "utf8"), /\.discover\.mp4/);
});
