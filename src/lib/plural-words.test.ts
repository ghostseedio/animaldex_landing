import assert from "node:assert/strict";
import test from "node:test";
import {fillPluralWords, hasPlural} from "@/lib/plural-words";

const RU = "Нужно {credits, plural, one {# кредит} few {# кредита} many {# кредитов} other {# кредита}}.";
const PL = "{n, plural, one {# punkt} few {# punkty} many {# punktów} other {# punktu}} dziś";
const AR = "{n, plural, zero {لا أيام} one {يوم واحد} two {يومان} few {# أيام} many {# يومًا} other {# يوم}}";

test("P1: Russian credits take one / few / many by the count", () => {
    const at = (n: number) => fillPluralWords(RU, {credits: n}, "ru");
    assert.equal(at(1), "Нужно 1 кредит.");
    assert.equal(at(2), "Нужно 2 кредита.");
    assert.equal(at(5), "Нужно 5 кредитов.");
    assert.equal(at(21), "Нужно 21 кредит.");
    assert.equal(at(22), "Нужно 22 кредита.");
    assert.equal(at(25), "Нужно 25 кредитов.");
});

test("P1: Polish points take one / few / many by the count", () => {
    const at = (n: number) => fillPluralWords(PL, {n}, "pl");
    assert.equal(at(1), "1 punkt dziś");
    assert.equal(at(2), "2 punkty dziś");
    assert.equal(at(5), "5 punktów dziś");
    assert.equal(at(21), "21 punktów dziś");
    assert.equal(at(22), "22 punkty dziś");
    assert.equal(at(25), "25 punktów dziś");
});

test("P1: Arabic days take zero / one / two / few / many / other, in Arabic digits", () => {
    const at = (n: number) => fillPluralWords(AR, {n}, "ar");
    assert.equal(at(0), "لا أيام");
    assert.equal(at(1), "يوم واحد");
    assert.equal(at(2), "يومان");
    assert.equal(at(5), `${new Intl.NumberFormat("ar").format(5)} أيام`);
    assert.equal(at(21), `${new Intl.NumberFormat("ar").format(21)} يومًا`);
    assert.equal(at(22), `${new Intl.NumberFormat("ar").format(22)} يومًا`);
    assert.equal(at(25), `${new Intl.NumberFormat("ar").format(25)} يومًا`);
    assert.equal(at(100), `${new Intl.NumberFormat("ar").format(100)} يوم`);
});

test("P1: English, exact matches, nested placeholders and plain strings", () => {
    const en = "Upkeep: {credits, plural, one {# Credit} other {# Credits}} every {days, plural, one {# day} other {# days}} for {name}.";
    assert.equal(fillPluralWords(en, {credits: 1, days: 30, name: "Toni"}), "Upkeep: 1 Credit every 30 days for Toni.");
    assert.equal(fillPluralWords(en, {credits: 8, days: 1, name: "Toni"}), "Upkeep: 8 Credits every 1 day for Toni.");
    assert.equal(fillPluralWords("{n, plural, =0 {none yet} one {# clip of {name}} other {# clips of {name}}}", {n: 0, name: "Toni"}), "none yet");
    assert.equal(fillPluralWords("{n, plural, =0 {none yet} one {# clip of {name}} other {# clips of {name}}}", {n: 3, name: "Toni"}), "3 clips of Toni");
    assert.equal(fillPluralWords("Hello {name}, {missing}", {name: "Toni"}), "Hello Toni, {missing}");
    assert.equal(fillPluralWords("+{n} {stat} on your card", {n: 2, stat: "Speed"}), "+2 Speed on your card");
    assert.equal(hasPlural(en), true);
    assert.equal(hasPlural("+{n} {stat}"), false);
});

test("P1: a string value still picks its form; a missing count leaves the block as written", () => {
    assert.equal(fillPluralWords(RU, {credits: "5"}, "ru"), "Нужно 5 кредитов.");
    assert.equal(fillPluralWords("{n, plural, one {# a} other {# b}}", {}, "en"), "{n, plural, one {# a} other {# b}}");
    assert.equal(fillPluralWords("{n, plural, one {# a} other {# b}}", {n: 2}, "xx-not-a-locale"), "2 b");
});

test("P1: the 45 bundles' plural strings cover each language's categories (when present)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const root = path.join(process.cwd(), "src/data/locales");
    const files = [["en", path.join(root, "en.json")], ["id", path.join(root, "id.json")],
        ...fs.readdirSync(path.join(root, "ark")).filter((f) => f.endsWith(".json")).map((f) => [f.slice(0, -5), path.join(root, "ark", f)])];
    const walk = (o: unknown, out: string[] = []): string[] => {
        if (typeof o === "string") out.push(o);
        else if (o && typeof o === "object") for (const v of Object.values(o)) walk(v, out);
        return out;
    };
    for (const [code, file] of files) {
        const cats = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
        for (const s of walk(JSON.parse(fs.readFileSync(file, "utf8"))).filter(hasPlural)) {
            for (const block of Array.from(s.matchAll(/\{\s*\w+\s*,\s*plural\s*,/g))) {
                const rest = s.slice(block.index! + block[0].length);
                for (const c of cats) assert.match(rest, new RegExp(`(^|[\\s}])${c}\\s*\\{`), `${code}: '${c}' missing in ${s}`);
            }
            for (const n of [1, 2, 5, 21, 22, 25]) {
                const out = fillPluralWords(s, {n, cost: n, credits: n, days: n, free: n, start: n, count: n, left: n, name: "X", stat: "S", line: "L", why: "W"}, code);
                assert.doesNotMatch(out, /plural,/, `${code}: unresolved plural in ${s}`);
            }
        }
    }
});

test("P1: the plural reader stays off /ark's static JavaScript (ark-words.ts never imports it; /app callers use fillPluralWords)", async () => {
    const fs = await import("node:fs");
    assert.doesNotMatch(fs.readFileSync("src/lib/ark-words.ts", "utf8"), /plural-words/);
});
