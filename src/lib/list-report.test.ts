import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {pageCampaign} from "@/lib/list-campaigns";
import {appleByCampaign, countsByPage, reportText, reportWindows} from "@/lib/list-report";

const windows = reportWindows("2026-12-28");
const campaignOf = (section: string, page: string) => pageCampaign(`/${section === "list" ? "tier-list" : "comparisons"}/${page}`);

test("the report covers the last 7 full days and the 7 before, by the Jakarta calendar", () => {
    assert.deepEqual(windows, {last: {from: "2026-12-21", to: "2026-12-28"}, before: {from: "2026-12-14", to: "2026-12-21"}});
    assert.equal(reportWindows(null, new Date("2026-12-24T16:59:00Z")).last.to, "2026-12-24");
    assert.equal(reportWindows(null, new Date("2026-12-24T17:01:00Z")).last.to, "2026-12-25");
    assert.throws(() => reportWindows("2026-02-30"));
    assert.throws(() => reportWindows("last week"));
});

test("each list and matchup shows both weeks; a list with nothing is there, a matchup with nothing is not", () => {
    const counts = countsByPage([
        {section: "list", page: "strongest-animals", period: "last", kind: "google_play", n: 5},
        {section: "list", page: "strongest-animals", period: "last", kind: "app_store", n: 3},
        {section: "list", page: "strongest-animals", period: "before", kind: "google_play", n: 4},
        {section: "list", page: "strongest-animals", period: "before", kind: "store_unknown", n: 2},
        {section: "list", page: "strongest-animals", period: "last", kind: "signups", n: 1},
        {section: "matchup", page: "leopard-vs-jaguar", period: "last", kind: "app_store", n: 6}
    ]);
    const text = reportText({windows, lists: ["fastest-animals", "strongest-animals"], counts, apple: null, campaignOf});
    assert.match(text, /2026-12-21 to 2026-12-27 \(7 before: 2026-12-14 to 2026-12-20\)/);
    assert.match(text, /\| strongest-animals \| 5 \| 4 \| 3 \| 0 \| 1 \| 0 \|/);
    assert.match(text, /\| fastest-animals \| 0 \| 0 \| 0 \| 0 \| 0 \| 0 \|/);
    assert.match(text, /\| leopard-vs-jaguar \| 0 \| 0 \| 6 \| 0 \| 0 \| 0 \|/);
    assert.match(text, /no store recorded: 0 \(7 before: 2\)/);
    assert.ok(text.indexOf("| strongest-animals") < text.indexOf("| fastest-animals"), "most taps first");
    assert.doesNotMatch(text, /Apple:/);
});

test("Apple's campaigns sit beside the page they belong to; one Apple does not show is never 0", () => {
    const apple = appleByCampaign('# notes\nCampaign,Product Page Views,App Units\nlist_strongest,"1,200",\nvs_leopard_jaguar,40,7\n');
    const counts = countsByPage([{section: "matchup", page: "leopard-vs-jaguar", period: "last", kind: "app_store", n: 6}]);
    const text = reportText({windows, lists: ["strongest-animals", "fastest-animals"], counts, apple, campaignOf});
    assert.match(text, /\| strongest-animals \|.*\| 1200 \| not known \|/);
    assert.match(text, /\| leopard-vs-jaguar \|.*\| 40 \| 7 \|/);
    assert.match(text, /\| fastest-animals \|.*\| not known \| fewer than 5 \|/);
});

test("the report's SQL only reads and returns counts, never a person", () => {
    const sql = readFileSync("scripts/seo/list-report.sql", "utf8").replace(/^--.*$/gm, "");
    assert.doesNotMatch(sql, /\b(insert|update|delete|merge|truncate|alter|create|drop|grant|call|copy|into)\b/i);
    assert.equal(sql.match(/;/g)?.length, 1, "one statement");
    const returned = sql.slice(sql.lastIndexOf("select case when part"), sql.lastIndexOf("from pages"));
    assert.deepEqual(Array.from(returned.matchAll(/ as (\w+)/g), (match) => match[1]), ["section", "page", "period", "n"]);
    assert.doesNotMatch(returned.replace("count(distinct who)", ""), /who|email|user_id/);
});
