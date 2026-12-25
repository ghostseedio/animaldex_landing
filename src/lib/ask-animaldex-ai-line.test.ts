import assert from "node:assert/strict";
import {readdirSync, readFileSync} from "node:fs";
import {describe, it} from "node:test";
import {AI_LINE_WORDS, aiNoticeFor, isAiReminder, splitAiLine, withoutAiLines, withoutLink} from "@/lib/ask-animaldex/ai-line";
import {AI_NOTICE_AGAIN_MS, aiNoticeDue, mayBeUsaClock, mayBeUsaCountry} from "@/lib/ask-animaldex/ai-line-where";
import {callCopy} from "@/lib/ask-animaldex/call-copy";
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

describe("who sees it", () => {
    it("a connection from the USA or its territories, or one that doesn't say", () => {
        for (const country of ["US", "us", " PR ", "GU", "XX", "T1", "", null, undefined]) assert.equal(mayBeUsaCountry(country), true, String(country));
        for (const country of ["ID", "GB", "CA", "MX", "BR", "DE", "AU", "JP"]) assert.equal(mayBeUsaCountry(country), false, country);
    });

    it("a browser on a clock of the USA, or one that hides its clock", () => {
        for (const zone of ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "America/Adak", "Pacific/Honolulu",
            "America/Indiana/Indianapolis", "America/Kentucky/Louisville", "America/North_Dakota/Center", "US/Eastern", "UTC", "Etc/UTC", "", null, undefined]) {
            assert.equal(mayBeUsaClock(zone), true, String(zone));
        }
        for (const zone of ["Asia/Jakarta", "Europe/London", "America/Toronto", "America/Vancouver", "America/Mexico_City", "America/Sao_Paulo", "America/Bogota", "Australia/Sydney", "Pacific/Auckland",
            "Atlantic/Reykjavik", "Etc/GMT-7"]) {
            assert.equal(mayBeUsaClock(zone), false, zone);
        }
    });

    it("once, and again only half an hour later", () => {
        const now = 1_800_000_000_000;
        for (const never of [null, undefined, "", "soon", String(now + 60_000)]) assert.equal(aiNoticeDue(never, now), true, String(never));
        assert.equal(aiNoticeDue(String(now - AI_NOTICE_AGAIN_MS + 1), now), false);
        assert.equal(aiNoticeDue(String(now - AI_NOTICE_AGAIN_MS), now), true);
    });

    it("the notice goes by itself, what a long talk is told stays", () => {
        for (const words of Object.values(AI_LINE_WORDS)) {
            assert.equal(isAiReminder(words.notice), false);
            assert.equal(isAiReminder(`${words.long} ${words.notice} ${words.rest}`), true);
        }
        assert.equal(withoutLink(`${NOTICE} [animaldex.app](https://animaldex.app/legal/ai-and-safety)`), NOTICE);
        assert.equal(withoutLink(NOTICE), NOTICE);
        const chat = read("src/components/ask-animaldex/ask-conversation.tsx");
        assert.ok(chat.includes("isAiReminder(message.aiLine)") && chat.includes("<AiNoticePassing text={withoutLink(message.aiLine)} due />"));
        // It takes no room in any page: no file draws the words in the page itself, but for the "i" and the long talk.
        for (const file of ["src/app/[locale]/talk/talk-chat.tsx", "src/app/[locale]/talk/[slug]/talk-landing.tsx", "src/components/ark/ark-gathering-sheet.tsx", "src/components/ark/ark-gathering-live-view.tsx",
            "src/components/debates/debate-thread.tsx", "src/components/ask-animaldex/voice-call/voice-call-screen.tsx"]) {
            assert.equal(/<AiNotice[ >]|>\{words\.aiNotice\}/.test(read(file)), false, file);
        }
    });
});

describe("where there is no first answer to stand above", () => {
    it("a voice call says it as it opens, in the page's language, and a long talk's reminder stands under the name", () => {
        assert.deepEqual([callCopy("en").aiNotice, callCopy("id").aiNotice], [NOTICE, AI_LINE_WORDS.Indonesian.notice]);
        const screen = read("src/components/ask-animaldex/voice-call/voice-call-screen.tsx");
        assert.ok(screen.includes("<AiNoticePassing text={copy.aiNotice} />") && screen.includes("{reminder}</p>") && screen.includes("state.finished?.done?.ai_line"));
        // The Ark speaks more languages than the site: its calls use the words of its gatherings.
        for (const file of readdirSync("src/data/locales/ark")) {
            const {ark, arkGathering} = JSON.parse(read(`src/data/locales/ark/${file}`));
            assert.ok(ark.bubbles.call.aiNotice && ark.bubbles.call.aiNotice === arkGathering.aiNotice, file);
        }
    });

    it("the Wild Profile interview says that it is the website, for the yearly number", () => {
        assert.ok(read("src/lib/wild-profile-interview.ts").includes(`"identity-interview-next", {session_id: sessionId, surface: "web"}`));
    });

    it("a debate and the Wild Profile interview say it as they open", () => {
        assert.deepEqual([aiNoticeFor("en"), aiNoticeFor("id"), aiNoticeFor(null)], [NOTICE, AI_LINE_WORDS.Indonesian.notice, NOTICE]);
        for (const file of ["src/components/debates/debate-thread.tsx", "src/app/[locale]/(authenticated)/app/train/wild-profile/interview/wild-profile-interview.tsx"]) {
            assert.ok(read(file).includes("<AiNoticePassing text={aiNoticeFor(locale)}"), file);
        }
        // The server says it in a debate too: it is not part of an animal's turn.
        assert.ok(read("src/components/debates/debate-thread.tsx").includes("director.received(event.index, splitAiLine(event.text).said);"));
    });
});
