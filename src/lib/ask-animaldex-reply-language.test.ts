import assert from "node:assert/strict";
import test from "node:test";
import {replyScriptNote, resolveReplyLanguage} from "@/lib/ask-animaldex/reply-language";
import {buildAskSystemPrompt} from "@/lib/ask-animaldex/prompt";

// App 2026-12-19 (e6c1bb930): an Arabic speaker on an English app got Hebrew replies from where the animal was met. The web twin of
// _shared/reply-language.ts: the site's language first, else the latest message, else the thread, else only a script note.

test("the site's language always wins; Arabic letters settle Arabic; a single shared token settles nothing", () => {
    assert.deepEqual(resolveReplyLanguage({localeName: "Indonesian", message: "انبح"}), {name: "Indonesian", source: "locale", script: null});
    assert.deepEqual(resolveReplyLanguage({localeName: null, message: "اجلس من فضلك يا صديقي"}), {name: "Arabic", source: "message", script: null});
    assert.deepEqual(resolveReplyLanguage({localeName: "English", message: "שלום מה שלומך"}), {name: "Hebrew", source: "message", script: null});
    const shared = resolveReplyLanguage({localeName: null, message: "سلام"});
    assert.equal(shared.name, null);
    assert.equal(shared.script, "Arabic script");
});

test("an empty message takes the thread's language; an English sentence in between is a change of language", () => {
    const history = [{role: "user", content: "اجلس من فضلك"}, {role: "assistant", content: "Okay"}];
    assert.equal(resolveReplyLanguage({localeName: null, message: "ok", history}).name, "Arabic");
    const changed = [{role: "user", content: "اجلس من فضلك"}, {role: "user", content: "please sit down now"}];
    assert.equal(resolveReplyLanguage({localeName: null, message: "ok", history: changed}).name, null);
});

test("the prompt: the message's language is kept against where the animal lives; a script note when none is settled; the site's words are unchanged", () => {
    const base = {scope: "species" as const, mode: "chat" as const, animalName: "Lion"};
    const lines = (options: Record<string, unknown>) => buildAskSystemPrompt({...base, ...options} as never).split("\n");
    const settled = lines({languageName: "Arabic", languageFromMessage: true}).join("\n");
    assert.match(settled, /Answer in Arabic, because that is the language the person is writing in\. Stay in Arabic even when the place you live in, or were met in, speaks another language\./);
    const site = lines({languageName: "Indonesian"}).join("\n");
    assert.match(site, /Answer in Indonesian, because that is the language the reader is reading the site in\./);
    const script = lines({languageName: null, languageScript: "Arabic script"}).join("\n");
    assert.ok(script.includes(replyScriptNote("Arabic script") as string));
});
