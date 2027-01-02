import assert from "node:assert/strict";
import test from "node:test";

// Rich answers (docs/rich-chat/SPEC.md, sections 1.2 and 1.3): the web's
// animal holds the apps' rich format rules word for word, and says aloud
// exactly what the server says. The fixture is the server's own modules'
// output (AnimalDex rich-server, `_shared/animal-voice.ts` and
// `_shared/speech-text.ts`): the lead, the medium line, the rules at 36 and
// 72 columns, the text_columns clamp, the medium and formatting sections as
// built for five cases, and speakableText pairs.
import fixture from "./ask-animaldex/__fixtures__/rich-format-fixture.json";
import {
    ANIMAL_RICH_DRAWING_LINE,
    ANIMAL_RICH_FORMAT_LEAD,
    ANIMAL_RICH_LAST_CHECK_LINE,
    animalRichFormatRules,
    askRichColumns,
    buildAskStreamingSystemPrompt,
    buildAskSystemPrompt,
    type AskPromptOptions,
    type AskVisualMedium
} from "@/lib/ask-animaldex/prompt";
import {speakableText} from "@/lib/ask-animaldex/call-speech";

type ServerCase = {
    options: {
        mode?: string;
        companionLoop?: {offersSteps: boolean; debates?: boolean} | null;
        suggestSteps?: boolean;
        stories?: boolean;
        supportedVisuals: string[];
        textColumns?: number;
        call?: boolean;
    };
    medium: string[];
    formatting: string[];
    lastCheck: string[];
};

/**
 * The server's case as the web route builds it: "rich" is not a drawing
 * medium on the web but its own option, with the clamped text_columns.
 */
function webOptions(input: ServerCase["options"]): AskPromptOptions {
    const advertised = input.supportedVisuals;
    return {
        scope: "species",
        animalName: "African Lion",
        mode: "auto",
        supportedVisuals: advertised.filter((name): name is AskVisualMedium => name !== "rich"),
        companionLoop: input.companionLoop ?? null,
        suggestSteps: input.suggestSteps,
        stories: input.stories,
        call: input.call === true,
        rich: advertised.includes("rich") ? {columns: askRichColumns(input.textColumns)} : null
    };
}

/** Lines from the first starting with `from` up to (not including) the next starting with `to`. */
function slice(prompt: string, from: string, to: (line: string) => boolean): string[] {
    const lines = prompt.split("\n");
    const start = lines.findIndex((line) => line.startsWith(from));
    assert.ok(start >= 0, `no line starts with ${from}`);
    const end = lines.findIndex((line, index) => index > start && to(line));
    assert.ok(end >= 0, `nothing ends the section after ${from}`);
    return lines.slice(start, end);
}

function sections(prompt: string) {
    return {
        medium: slice(prompt, "Medium —", (line) => line.startsWith("Formatting —"))
            .filter((line, index, all) => !(index === all.length - 1 && line === "")),
        // The lead and its rules, up to the closing rules ("- End …").
        formatting: slice(prompt, "Formatting —", (line) => line.startsWith("- End ") || line === "")
    };
}

function sameLines(web: readonly string[], server: readonly string[], what: string) {
    for (let index = 0; index < Math.max(web.length, server.length); index += 1) {
        assert.equal(web[index], server[index], `${what}, line ${index + 1}`);
    }
}

test("the fixture is the rich-chat server lane's build (owner, 2026-10-31)", () => {
    assert.equal(fixture.source.repo, "AnimalDex");
    assert.ok(fixture.source.files.includes("supabase/functions/_shared/animal-voice.ts"));
});

test("the rich lead, medium line and rules are the server's, word for word", () => {
    assert.equal(ANIMAL_RICH_FORMAT_LEAD, fixture.lead);
    assert.equal(ANIMAL_RICH_DRAWING_LINE, fixture.mediumLine);
    assert.equal(ANIMAL_RICH_LAST_CHECK_LINE, fixture.lastCheckLine);
    sameLines(animalRichFormatRules(36), fixture.rules36, "rules at 36");
    sameLines(animalRichFormatRules(72), fixture.rules72, "rules at 72");
});

test("a heading's emoji is never an animal: it sits next to the species icon art (UX audit JRN-32, WEB-26)", () => {
    for (const columns of [36, 72]) {
        const rules = animalRichFormatRules(columns);
        const heading = rules.findIndex((line) => line.startsWith("  - An emoji begins each heading"));
        assert.ok(heading >= 0);
        assert.equal(rules[heading + 1], "    never more than one on a line.");
        assert.equal(rules[heading + 2], "  - A heading's emoji is an object or symbol, never an animal or an animal face.");
    }
    // The server lane's build that added it.
    // The chat-engine lane's build (strategy, 2026-11-04) gave one shape per answer; the owner's
    // "more visuals" (2026-11-07) lets an idea sketch its twist and welcomes a drawing when it helps.
    // 2026-12-11 (C34-LESSONSRV): refreshed from the edge-function commit that says "lesson", not "Power".
    // 2026-12-14 (chat-easy-read): refreshed from the commit with shorter, easier, five-part replies.
    // 2026-12-14 (chat-drawings): refreshed from the commit with the tiny sketch for 'For example,' or 'Why'.
    // 2026-12-19 (CHAT-TUNE): refreshed from the commit where the example takes the form that fits, not three fixed 'A → B' lines.
    // 2027-01-02: refreshed from the commit that explains a lesson plainly the first time (the owner, talking with a robin).
    assert.equal(fixture.source.commit, "bf924b2c1");
});

test("text_columns is clamped as the server clamps it", () => {
    assert.equal(fixture.textColumns.min, 28);
    assert.equal(fixture.textColumns.max, 80);
    assert.equal(askRichColumns(undefined), fixture.textColumns.default);
    for (const pair of fixture.textColumns.clamp) {
        assert.equal(askRichColumns(pair.input), pair.output, JSON.stringify(pair.input));
    }
});

test("the medium and formatting sections come out as the server builds them, in every case", () => {
    for (const [name, raw] of Object.entries(fixture.prompts)) {
        const item = raw as ServerCase;
        const options = webOptions(item.options);
        for (const [variant, prompt] of [
            ["streaming", buildAskStreamingSystemPrompt(options)],
            ["json", buildAskSystemPrompt(options)]
        ] as const) {
            const built = sections(prompt);
            sameLines(built.medium, item.medium, `${name} (${variant}) medium`);
            // The JSON variant's conversational lead says "the answer is"; the rich lead is one.
            const formatting = variant === "json" && built.formatting[0] !== fixture.lead
                ? built.formatting.map((line, index) => (index === 0 ? line.replace("the answer is", "your reply is") : line))
                : built.formatting;
            sameLines(formatting, item.formatting, `${name} (${variant}) formatting`);
            const lines = prompt.split("\n");
            const check = lines.findIndex((line) => line.startsWith("Last check before you finish"));
            sameLines(lines.slice(check, check + item.lastCheck.length), item.lastCheck, `${name} (${variant}) last check`);
        }
    }
});

test("in rich mode the last check keeps the layout; elsewhere it is unchanged", () => {
    const rich = buildAskStreamingSystemPrompt(webOptions((fixture.prompts.publicRich44 as ServerCase).options));
    assert.equal(rich.includes(ANIMAL_RICH_LAST_CHECK_LINE), true);
    assert.equal(rich.includes("say it out loud like this? If it reads like a report, say it your own way."), false);
    const plain = buildAskStreamingSystemPrompt(webOptions((fixture.prompts.ownerPlain as ServerCase).options));
    assert.equal(plain.includes(ANIMAL_RICH_LAST_CHECK_LINE), false);
    assert.equal(plain.includes("say it out loud like this? If it reads like a report, say it your own way."), true);
    // A call, a group or a Trial thread never goes rich, whatever the client says.
    for (const extra of [{call: true}, {groupLines: ["You are in a group."]}, {aboutTrial: true}] satisfies Partial<AskPromptOptions>[]) {
        const prompt = buildAskStreamingSystemPrompt({...webOptions((fixture.prompts.publicRich44 as ServerCase).options), ...extra});
        assert.equal(prompt.includes(fixture.lead), false, JSON.stringify(extra));
        assert.equal(prompt.includes(ANIMAL_RICH_LAST_CHECK_LINE), false, JSON.stringify(extra));
    }
});

test("speakableText says what the server says", () => {
    for (const pair of fixture.speakableText) {
        assert.equal(speakableText(pair.input), pair.output, JSON.stringify(pair.input));
    }
});

test("more pictures (2026-11-07): rich mode's drawing rule is the server's, and an idea may be sketched only when drawn rich", async () => {
    const {ANIMAL_RICH_DRAWING_RULES} = await import("./ask-animaldex/prompt");
    const {turnGuideLines} = await import("./ask-animaldex/reply-guards");
    assert.deepEqual(ANIMAL_RICH_DRAWING_RULES, (fixture as unknown as {drawingRules: string[]}).drawingRules);
    const rich = turnGuideLines({kind: "idea", hasTake: true, message: "a podcast", replies: [], rich: true});
    assert.ok(rich.some((line) => line.startsWith("this_reply_shape — an idea: talk it through") && line.includes("sketch it once")));
    const plain = turnGuideLines({kind: "idea", hasTake: true, message: "a podcast", replies: []});
    assert.ok(plain.some((line) => line.startsWith("this_reply_shape — an idea gets no layout")));
});

test("tiny sketches (2026-12-14): the five-part answer's example or why may be a drawing, and the turn says it again, as the server does", async () => {
    const {sketchLine, turnGuideLines, replyShape, formatVarietyLine} = await import("./ask-animaldex/reply-guards");
    const rules = animalRichFormatRules(36).join("\n");
    // CHAT-TUNE (2026-12-19): the example takes the form that fits; the fixed three-line template is gone.
    assert.ok(rules.includes("- Your example takes the form that shows it best."));
    assert.equal(rules.includes("push him → he digs in"), false);
    assert.ok(rules.includes("Never in small talk, a hello, or when they are\n  upset or grieving."));
    assert.ok(rules.includes("a diagram or a sketch counts as your one drawing"));
    assert.ok(animalRichFormatRules(40).some((line) => line.startsWith("  - Every line of a sketch or a diagram, borders included, fits in 40 characters.")));
    // The per-turn line is the server's, word for word.
    const sketches = fixture as unknown as {sketchLine: string; sketchLineSensitive: string; sketchLine72: string};
    assert.equal(sketchLine("problem", "full", true), sketches.sketchLine);
    assert.equal(sketchLine("problem", "full", true, true), sketches.sketchLineSensitive);
    assert.equal(sketchLine("problem", "full", true, false, 72), sketches.sketchLine72);
    assert.ok(sketches.sketchLine.includes("Each line at most 30 characters (the screen is 36 wide)"));
    assert.ok(sketches.sketchLine72.includes("Each line at most 66 characters (the screen is 72 wide)"));
    assert.ok(sketchLine("chat", "full", true)?.startsWith("this_reply_example — "));
    // Not for small talk, a crisis, an idea, a plain build, or when the read says it is hard.
    assert.equal(sketchLine("chat", "light", true), null);
    assert.equal(sketchLine("chat", null, true), null);
    assert.equal(sketchLine("crisis", "full", true), null);
    assert.equal(sketchLine("idea", "full", true), null);
    assert.equal(sketchLine("problem", "full", false), null);
    // A sensitive topic keeps the line with the animal's own check first (the server's wording, word for word).
    assert.ok(sketches.sketchLineSensitive.startsWith("this_reply_example — their message touches something sensitive, so check first."));
    assert.ok(sketches.sketchLineSensitive.includes("give no example in a special form: keep it plain and gentle"));
    assert.equal(sketchLine("chat", "light", true, true), null);
    const plain = turnGuideLines({kind: "problem", hasTake: true, message: "Should I go?", replies: [], depth: "full", needs: "a verdict"});
    assert.equal(plain.some((line) => line.startsWith("this_reply_example")), false);
    const rich = turnGuideLines({kind: "problem", hasTake: true, message: "Should I go?", replies: [], depth: "full", needs: "a verdict", rich: true});
    assert.deepEqual(rich.filter((line) => !line.startsWith("this_reply_example")), plain);
    assert.equal(rich.filter((line) => line.startsWith("this_reply_example")).length, 1);
    // A reply whose only fences are tiny sketches is plain for the next turn; a boxed diagram is still a diagram.
    const sketch = "Dig one spot.\n\nFor example, this week:\n```text\none goal → one patch\ntell no one → no noise\n```\n\nWhat is under it?";
    assert.equal(replyShape(sketch), "plain");
    assert.equal(formatVarietyLine([sketch], "problem", true), null);
    assert.equal(replyShape("Here:\n```text\n┌─────┐\n│ one │\n└─────┘\n```"), "diagram");
    assert.equal(replyShape("```text\na → b\nb → c\nc → d\nd → e\ne → f\n```"), "diagram");
});

test("the last example's form is read by its layout and not repeated, as the server does (CHAT-TUNE 2026-12-19)", async () => {
    const {exampleFormOf, sketchLine, turnGuideLines} = await import("./ask-animaldex/reply-guards");
    const arrows = "Dig one spot.\n\nFor example, this week:\n```text\none goal → one patch\ntell no one → no noise\n```\n\nWhat is under it?";
    const steps = "Start small.\n\nFor example:\n1. Ask one question\n2. Listen\n3. Write it down";
    const table = "Two ways.\n\n| Quiet | Loud |\n| --- | --- |\n| Fish stay | Fish leave |";
    const scene = "Wait.\n\nFor example, you sit by the pond, and the fish forget you are there.";
    const chart = 'Look.\n\n```animaldex-datachart\n{"of":"stats"}\n```';
    assert.deepEqual(
        [arrows, steps, table, scene, chart, "┌─┐\n```text\n┌─┐\n│a│\n└─┘\n```"].map(exampleFormOf),
        ["arrows", "steps", "table", "prose", "chart", "diagram"],
    );
    const after = (reply: string) => sketchLine("problem", "full", true, false, 36, ["an older reply", reply]) as string;
    assert.ok(after(arrows).includes("Your last reply's example was drawn as short lines joined by arrows: this one takes a different form."));
    assert.ok(after(steps).includes("told as numbered steps"));
    for (const reply of [scene, "Hi!"]) assert.equal(after(reply).includes("Your last reply's example"), false);
    const line = sketchLine("problem", "full", true) as string;
    for (const form of ["tiny scene", "before and after", "numbered sequence", "mini table", "analogy", "joined by arrows", "chart_options"]) {
        assert.ok(line.includes(form), form);
    }
    const guide = turnGuideLines({kind: "problem", hasTake: true, message: "Should I go?", replies: ["x", arrows], depth: "full", rich: true});
    assert.ok(guide.some((l) => l.startsWith("this_reply_example") && l.includes("joined by arrows: this one takes a different form")));
});

test("the sketch line's numbers follow the reply column, and a sensitive read puts the animal's check first", async () => {
    const {turnGuideLines} = await import("./ask-animaldex/reply-guards");
    const lines = turnGuideLines({kind: "problem", hasTake: true, message: "x", replies: [], depth: "full", rich: true, sensitive: true, columns: 44});
    const sketch = lines.filter((line) => line.startsWith("this_reply_example"));
    assert.equal(sketch.length, 1);
    assert.ok(sketch[0].includes("so check first."));
    assert.ok(sketch[0].includes("Each line at most 38 characters (the screen is 44 wide)"));
    // No columns given: the default phone width.
    const plain = turnGuideLines({kind: "problem", hasTake: true, message: "x", replies: [], depth: "full", rich: true});
    assert.ok(plain.some((line) => line.startsWith("this_reply_example") && line.includes("(the screen is 36 wide)")));
});
