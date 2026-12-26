import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {trialWord} from "@/lib/ask-animaldex/trial-words";

// The animal calls a Trial what the screens beside it call it. (The apps hold the whole list to their own translations; the site is
// written in two languages, and its words are held to it here.)

test("the site's own languages: the word on its screens", () => {
    assert.equal(trialWord("Indonesian"), "Uji Coba");
    assert.match(readFileSync("src/data/locales/id.json", "utf8"), /"trial": "Uji Coba"/);
    assert.equal(trialWord("English"), null, "English says Trial");
});

test("the ways a language is named, and none for English, nothing or an unknown one", () => {
    assert.equal(trialWord("Tagalog"), trialWord("Filipino"));
    assert.equal(trialWord("Portuguese (Brazil)"), "Prova");
    assert.equal(trialWord("  german "), "Prüfung");
    assert.equal(trialWord("Chinese, Traditional"), "試煉");
    assert.equal(trialWord("Chinese"), "试炼");
    for (const none of ["English", "", null, undefined, "Klingon", "constructor"]) assert.equal(trialWord(none), null);
});
