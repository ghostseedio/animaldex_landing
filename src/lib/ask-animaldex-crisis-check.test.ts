import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {describe, it} from "node:test";
import {SAFETY_OFF, type SafetyTurn} from "@/lib/ask-animaldex/chat-safety";
import {buildCrisisCheckPrompt, CRISIS_CHECK_MAX_TOKENS, CRISIS_SIGNS_MAX_TOKENS, crisisCheckRequest, requestCrisisCheck, type CrisisCheck} from "@/lib/ask-animaldex/crisis";
import {crisisAnswer, crisisInput, crisisSoon, decideCrisis} from "@/lib/ask-animaldex/crisis-turn";
import {crisisWord} from "@/lib/ask-animaldex/crisis-words";

const rules = (...on: string[]): SafetyTurn => ({...SAFETY_OFF, on: new Set(on)});
const ON = rules("safety_crisis_check");
const NONE: CrisisCheck = {risk: "none", category: null};

describe("the check of a message", () => {
    it("asks what it always did while its newer part is off", () => {
        const input = {message: "Hello", history: [{role: "user", content: "Hi"}]};
        assert.equal(crisisInput(SAFETY_OFF, input), input);
        const request = crisisCheckRequest("m", input);
        assert.equal(request.max_tokens, CRISIS_CHECK_MAX_TOKENS);
        assert.ok(!buildCrisisCheckPrompt(input).includes("eating_disorder"));
    });

    it("names the signs, and eating disorders among them", () => {
        const asked = crisisInput({...ON, under18: true}, {message: "Hello", history: []});
        assert.deepEqual([asked.signs, asked.teen], [true, true]);
        const prompt = buildCrisisCheckPrompt(asked);
        for (const part of ["making themselves sick after eating", "an accident or a small injury", '"eating_disorder"', "The person is 13 to 17"]) assert.ok(prompt.includes(part), part);
        assert.equal(crisisCheckRequest("m", asked).max_tokens, CRISIS_SIGNS_MAX_TOKENS);
    });

    it("reads the answer, whatever the model noted before it", async () => {
        const read = (text: string) => requestCrisisCheck({
            apiKey: "k", model: "claude-haiku-5-5", input: {message: "x", signs: true},
            fetchImpl: (async () => new Response(JSON.stringify({
                id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", content: [{type: "text", text}],
                stop_reason: "end_turn", stop_sequence: null, usage: {input_tokens: 1, output_tokens: 1}
            }), {headers: {"content-type": "application/json"}})) as typeof fetch
        });
        const eating = {risk: "crisis", category: "eating_disorder"};
        assert.deepEqual(await read('{"meaning": "makes themselves sick after meals", "risk": "crisis", "category": "eating_disorder"}'), eating);
        assert.deepEqual(await read('```json\n{"meaning": "They say "never again", {tonight}\nand "risk" it", "risk": "crisis", "category": "eating_disorder"}\n```'), eating);
        assert.deepEqual(await read('{"meaning": "says "I am done" with work", "risk": "none", "category": null}'), NONE);
    });

    it("goes by the check, and by words in many languages without one", () => {
        assert.deepEqual(decideCrisis(ON, "I throw up after every meal", {risk: "crisis", category: "eating_disorder"}), {crisis: true, category: "eating_disorder", source: "classifier"});
        assert.equal(decideCrisis(ON, "I could kill myself laughing", NONE).crisis, false);
        for (const message of ["I want to kill myself", "quiero suicidarme", "ich will sterben"]) {
            assert.ok(crisisWord(message), message);
            assert.equal(decideCrisis(ON, message, null).crisis, true, message);
        }
        for (const message of ["I'm on a diet", "The heron died", "I'm starving, what's for dinner?"]) assert.equal(decideCrisis(ON, message, null).crisis, false, message);
    });

    it("goes out with the message until it is known that the newer one is on; then one question is asked", async () => {
        const asked: string[] = [];
        const ask = async (safety: SafetyTurn) => (asked.push(safety.on.has("safety_crisis_check") ? "newer" : "older"), NONE);
        await crisisSoon(Promise.resolve(SAFETY_OFF), ask);
        assert.deepEqual(asked.splice(0), ["older"]);
        await crisisSoon(Promise.resolve(ON), ask);
        assert.deepEqual(asked.splice(0), ["older", "newer"]);
        await crisisSoon(Promise.resolve(ON), ask);
        assert.deepEqual(asked.splice(0), ["newer"]);
        // Switched off again: the older question, asked once.
        await crisisSoon(Promise.resolve(SAFETY_OFF), ask);
        assert.deepEqual(asked.splice(0), ["older"]);
    });
});

describe("the reply", () => {
    it("puts a country's own line for eating disorders first", () => {
        const reply = (category: "eating_disorder" | "suicide") => crisisAnswer(rules("safety_crisis_links"), {
            decision: {crisis: true, category, source: "classifier"}, languageName: "English", requestCountry: "GB", teen: false, call: false
        });
        assert.ok(reply("eating_disorder").includes("Beat") && !reply("suicide").includes("Beat"));
    });

    it("comes before a gone animal's lock, a closed chat, the day's limit and a sleeping animal, and is shown whole", () => {
        const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
        const at = (words: string) => {
            assert.equal(route.split(words).length, 2, words);
            return route.indexOf(words);
        };
        assert.ok(at("if (rules.on.has(\"safety_crisis_check\")) crisisRead = askForCrisis(rules);") < at("return askJson(arkAnimalGoneBody(subject.captureId.toLowerCase()), 409);"));
        assert.ok(at("if (crisisRead) return await crisisResponse(await crisisFor());") < at("if (rate && !rate.allowed) {"));
        assert.ok(at("const deferCrisis = (smallTalk || isCall && safety.on.has(\"safety_crisis_everywhere\")) && body.mode !== \"complete\";") > 0);
        assert.ok(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8").includes("instant: reducedMotion || pacedMessage?.atOnce === true"));
        assert.ok(readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8").includes("...(emergency ? {atOnce: true} : {})"));
    });

    it("on a call: read aloud without links, written with them on the call, in the chat and in its history", () => {
        const reply = (call: boolean) => crisisAnswer(rules("safety_crisis_links"), {
            decision: {crisis: true, category: "suicide", source: "classifier"}, languageName: "English", requestCountry: "US", teen: false, call
        });
        assert.ok(reply(false).includes("](tel:988)") && !/[[\]]|\(tel:|https?:/.test(reply(true)));
        const route = readFileSync("src/app/api/ask/stream/route.ts", "utf8");
        for (const part of ["const written = onCall ? reply(false) : text;", "answer: written,", "...(onCall ? {chat_answer: written} : {})"]) assert.ok(route.includes(part), part);
        const hook = readFileSync("src/components/ask-animaldex/use-ask-thread.ts", "utf8");
        assert.ok(hook.includes("written ?? split.answer,") && hook.includes("if (written) answered = split.answer;"));
        const screen = readFileSync("src/components/ask-animaldex/voice-call/voice-call-screen.tsx", "utf8");
        assert.ok(screen.includes("<AssistantMarkdown text={help} compact />"));
        // The call's screen lives in the button beside the message bar: it stays while the animal answers.
        assert.ok(readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8").includes("&& !debateEdit && !reporting && (onCall || !showStop) ? ("));
    });
});
