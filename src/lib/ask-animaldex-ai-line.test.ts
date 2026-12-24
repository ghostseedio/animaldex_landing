import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {describe, it} from "node:test";
import {AI_LINE_WORDS, splitAiLine, withoutAiLines} from "@/lib/ask-animaldex/ai-line";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";
import {heroDemoAiLine, heroDemoThreadText, heroDemoVisibleText} from "@/lib/hero-demo";

const NOTICE = AI_LINE_WORDS.English.notice;
const read = (path: string) => readFileSync(path, "utf8");

describe("our line above an answer", () => {
    it("is the apps' sentence, and the pages' own words", () => {
        assert.equal(NOTICE, "Replies are AI-generated. You're not talking to a person.");
        for (const [file, words] of [["en", AI_LINE_WORDS.English], ["id", AI_LINE_WORDS.Indonesian]] as const) {
            const messages = JSON.parse(read(`src/data/locales/${file}.json`));
            assert.equal(messages.askAnimalDex.aiNotice, words.notice);
            assert.equal(messages.askAnimalDex.aiNoticeLong, `${words.long} ${words.notice}`);
            assert.ok(messages.askAnimalDex.aiNoticeBreak.startsWith(`${words.long} ${words.notice} `));
            // At the top of a gathering, too.
            assert.equal(messages.arkGathering.aiNotice, words.notice);
        }
    });

    it("comes off the answer, whole or half arrived", () => {
        assert.deepEqual(splitAiLine(`> ${NOTICE}\n\nHello there.\n\n> A quote of its own.`), {line: NOTICE, said: "Hello there.\n\n> A quote of its own."});
        assert.deepEqual(splitAiLine(`> ${NOTICE}`), {line: NOTICE, said: ""});
        assert.deepEqual(splitAiLine(`> ${NOTICE}\n\n`), {line: NOTICE, said: ""});
        const long = `${AI_LINE_WORDS.Indonesian.long} ${AI_LINE_WORDS.Indonesian.notice} ${AI_LINE_WORDS.Indonesian.rest}`;
        assert.deepEqual(splitAiLine(`> ${long}\n\nHalo.`), {line: long, said: "Halo."});
        const linked = `${NOTICE} [animaldex.app](https://animaldex.app/legal/ai-and-safety)`;
        assert.deepEqual(splitAiLine(`> ${linked}\n\nHi.`), {line: linked, said: "Hi."});
    });

    it("leaves everything else as it is", () => {
        for (const answer of ["", "Hello.", "> The early bird\n\nThat is what they say.", `I was told: ${NOTICE}`, `${NOTICE}\n\nNo quote mark.`, `Hello.\n\n> ${NOTICE}`]) {
            assert.deepEqual(splitAiLine(answer), {line: null, said: answer});
        }
    });

    it("is not sent back as something the animal said", () => {
        const history = [
            {role: "user", content: `> ${NOTICE}\n\nwhat is this?`},
            {role: "assistant", content: `> ${NOTICE}\n\nHello.`},
            {role: "assistant", content: "Hello again."},
            null
        ];
        assert.deepEqual(withoutAiLines(history), [history[0], {role: "assistant", content: "Hello."}, history[2], null]);
        assert.equal(withoutAiLines("nothing"), "nothing");
    });

    it("is kept with its message, and only our own words are", () => {
        const kept = createAskMessage("assistant", "Hello.", {aiLine: NOTICE});
        assert.equal(kept.aiLine, NOTICE);
        const held = new Map<string, string>();
        const storage = {getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value), removeItem: (key: string) => void held.delete(key)};
        saveAskThreads(storage, {general: [createAskMessage("user", "Hi"), kept]});
        const stored = loadAskThreads(storage);
        assert.equal(stored.general[1].aiLine, NOTICE);
        assert.equal(stored.general[1].text, "Hello.");
        assert.equal("aiLine" in createAskMessage("assistant", "Hello.", {aiLine: "Something else"}), false);
        assert.equal("aiLine" in createAskMessage("assistant", "Hello."), false);
    });

    it("stays apart from the lion's words on the home page", () => {
        const raw = `> ${NOTICE} [animaldex.app](https://animaldex.app/legal/ai-and-safety)\n\n**Go** first.\n§§FOLLOW_UPS§§\nWhy?`;
        assert.equal(heroDemoVisibleText(raw), "Go first.");
        assert.equal(heroDemoThreadText(raw), "**Go** first.");
        assert.equal(heroDemoAiLine(raw), NOTICE);
        assert.equal(heroDemoAiLine("Go first."), null);
    });
});
