import assert from "node:assert/strict";
import {readFileSync, readdirSync, statSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import {companionWords} from "./companion-bond";
import {heartsAria, pricedButton, withHeartNumbers} from "./heart-numbers";

/**
 * No heart price, heart limit, upkeep price or free-week length is written into a text: each person reads their own,
 * from the server, before and after survival starts.
 */
const WRITTEN = [
    /\b([2-9]|\d{2,}) (hearts|lives)\b/,
    /\b\d+(\/\d+)? credits to (restore|heal)/i,
    /\bheart[^."`]*\b\d+ Credits\b(?! for each)/i,
    /\bheart[^."`]*\(\d+\)/i,
    /(restore|heal)[^."`]*\b\d+(\/\d+)? credits/i,
    /\bupkeep[^."`]*\b\d+ credits/i,
    /\bevery 30 days\b|\bfree week\b|\b\d+ free days\b/i
];
const offends = (text: string) => WRITTEN.some((pattern) => pattern.test(text));

function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === "dev" || name === "node_modules" ? [] : files(path);
        // The only JSON with words in it is the locale files.
        return (/\.tsx?$/.test(name) || (name.endsWith(".json") && path.includes(join("data", "locales")))) && !/\.test\.|fixture/.test(name) ? [path] : [];
    });
}

test("no text on the website has a heart or upkeep number written in", () => {
    const found: string[] = [];
    const all = files("src").filter((path) => !/data\/(locations|species|blog)/.test(path));
    assert.ok(all.length > 100);
    for (const path of all) {
        for (const line of readFileSync(path, "utf8").split("\n")) {
            if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) continue;
            for (const literal of line.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? []) if (offends(literal)) found.push(`${path}: ${literal}`);
        }
    }
    assert.deepEqual(found, []);
});

test("the check catches the old sentences", () => {
    for (const text of ["All 3 hearts", "Heal a heart: 5 Credits", "You need 5 Credits to restore a heart.", "Its free week ends on {date}."]) assert.ok(offends(text), text);
    assert.ok(!offends("Each debate puts 1 heart on it."));
});

test("the numbers are the reader's, or are left out", () => {
    const words = companionWords(null);
    const known = withHeartNumbers(words, {credits: 10, max: 5});
    assert.equal(known.heal.one, "Heal a heart: 10 Credits");
    assert.equal(known.roster.offRoster, "Out of hearts. Heal a heart for 10 Credits on its card.");
    const unknown = withHeartNumbers(words, {credits: null, max: null});
    assert.equal(unknown.heal.one, "Heal a heart");
    assert.equal(unknown.roster.offRoster, "Out of hearts.");
    assert.equal(unknown.debateWeb.problems.noCredits, words.debateWeb.problems.generic);
    assert.equal(pricedButton("Restore a heart · {credits} Credits", null), "Restore a heart");
    assert.equal(heartsAria("{n} of {max} hearts", 2, 5), "2 of 5 hearts");
    assert.equal(heartsAria("{n} of {max} hearts", 2, null), "2 ♥");
});
