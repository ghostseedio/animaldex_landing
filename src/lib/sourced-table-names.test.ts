// The shared table with sources (lists, matchups, lessons, articles), drawn as the server draws it.
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";

// The table asks species-artwork-index.ts where a drawing is, which is marked server-only; nothing here reaches a browser.
const load = createRequire(import.meta.url);
const serverOnly = load.resolve("server-only");
load.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeJS.Module;
(globalThis as {React?: typeof React}).React = React;

const {SourcedTableView} = load("../app/[locale]/(composited)/_components/sourced-blocks") as typeof import("../app/[locale]/(composited)/_components/sourced-blocks");

const draw = (columns: string[]) => renderToStaticMarkup(createElement(SourcedTableView, {table: {
    id: "minds", title: "Minds", ranked: true, columns,
    rows: [{cells: ["Chimpanzee", ...columns.slice(1).map(() => "yes")], speciesSlug: "no-such-animal", sources: [{name: "A study", url: "https://example.org/study"}]}]
}}));
const looks = (html: string) => [...html.matchAll(/class="([^"]*)"/g)].map(([, names]) => names.split(" "));

const five = draw(["Animal", "Memory", "Tools"]), six = draw(["Animal", "Memory", "Tools", "Calls"]);

test("on a wide screen a table never breaks an animal's name", () => {
    // "Dolp-hin" (30 Dec 2026): a table makes a column as narrow as its words may break, so the break that helps a phone has to end where the columns begin.
    assert.match(five, />Chimpanzee<\/span>/);
    assert.ok(looks(five).some((names) => names.includes("sourced-table") && names.includes("md:[overflow-wrap:normal]")));
    for (const names of [...looks(five), ...looks(six)]) {
        assert.ok(!names.includes("break-all"), names.join(" "));
        assert.ok(!names.includes("[overflow-wrap:anywhere]") || names.includes("md:[overflow-wrap:normal]"), names.join(" "));
    }
});

test("a table of six columns or more stands closer together until the screen has room for it", () => {
    const gaps = (html: string) => looks(html).flat().filter((name) => name.includes("[--gap:"));

    assert.equal((five.match(/<th scope="col"/g) ?? []).length, 5);
    assert.deepEqual(gaps(five), ["[--gap:1.5rem]"]);
    assert.equal((six.match(/<th scope="col"/g) ?? []).length, 6);
    assert.deepEqual(gaps(six), ["[--gap:0.75rem]", "xl:[--gap:1.5rem]"]);
});
