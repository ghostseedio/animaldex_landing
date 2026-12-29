import assert from "node:assert/strict";
import {existsSync, readFileSync} from "node:fs";
import test from "node:test";
import {BASELINE, CHANGED_PAGES, COUNTED_APART} from "@/data/changed-pages";
import {afterWindow, changedPagesReport, GROUP_PREFIX, pageOf, rangeKey, verdictOf, WINDOW_DAYS, type ChangedPage, type Measure, type PageClicks, type StoreTap} from "@/lib/changed-pages";
import {daysBetween} from "@/lib/product-analytics";

const baseline = {from: "2026-01-01", to: "2026-01-28"};
const dayOf = (time: string) => time.slice(0, 10);
const clicks = (page: string, count: number, shown = count * 20): PageClicks => ({page: `https://animaldex.app${page}`, clicks: count, impressions: shown, position: 5});
const measure = (count: number, days = 28): Measure => ({days, clicks: count, impressions: count * 20, position: 5, taps: 0});
const page: ChangedPage = {path: "/tier-list/a", group: "list", changedOn: "2026-02-01", what: "A test"};

function report(lastDay: string, after: PageClicks[], taps: StoreTap[] = [], before = [clicks("/tier-list/a", 100), clicks("/tier-list/b", 200), clicks("/tier-list/mating", 900), clicks("/blog/b", 5)], changed = page) {
    const window = afterWindow(changed.changedOn, lastDay);
    return changedPagesReport({
        pages: [changed], apart: ["/tier-list/mating"], baseline, lastDay, taps, dayOf,
        clicks: new Map([[rangeKey(baseline), before], ...(window ? [[rangeKey(window), after] as [string, PageClicks[]]] : [])])
    });
}

test("one page in every language and spelling is one page", () => {
    for (const raw of ["https://animaldex.app/tier-list/a", "https://animaldex.app/id/tier-list/a/", "/id/tier-list/a#app_store", "/tier-list/a?x=1"]) assert.equal(pageOf(raw), "/tier-list/a", raw);
    assert.equal(pageOf("https://animaldex.app/id"), "/");
    assert.equal(pageOf("/idea/x"), "/idea/x");
    assert.equal(pageOf(null), "/");
});

test("the days since a change start the day after it and never grow past four weeks", () => {
    assert.equal(afterWindow("2026-02-01", "2026-02-01"), null);
    assert.deepEqual(afterWindow("2026-02-01", "2026-02-02"), {from: "2026-02-02", to: "2026-02-02"});
    assert.deepEqual(afterWindow("2026-02-01", "2026-03-01"), {from: "2026-02-02", to: "2026-03-01"});
    assert.deepEqual(afterWindow("2026-02-01", "2026-03-10"), {from: "2026-02-11", to: "2026-03-10"});
    assert.equal(daysBetween("2026-02-11", "2026-03-10") + 1, WINDOW_DAYS);
});

test("a page is counted in both languages and beside pages of its kind that nobody touched", () => {
    const {rows, apart} = report("2026-03-01", [clicks("/tier-list/a", 90), clicks("/id/tier-list/a", 30), clicks("/tier-list/b", 220), clicks("/tier-list/born-later", 500), clicks("/tier-list/mating", 1800)]);

    assert.equal(rows[0].before.clicks, 100);
    assert.equal(rows[0].after.clicks, 120);
    assert.equal(rows[0].change?.toFixed(2), "0.20");
    // Neither the page that is new nor the one counted apart makes the others look as if they had grown.
    assert.equal(rows[0].similar?.toFixed(2), "0.10");
    assert.equal(rows[0].verdict, "same");
    assert.equal(rows[0].firstCheck, "2026-03-01");
    assert.equal(rows[0].secondCheck, "2026-03-29");
    assert.equal(apart[0].change?.toFixed(2), "1.00");
});

test("a page with a slug of its own in another language is counted by itself", () => {
    const portuguese: ChangedPage = {...page, path: "/pt/tier-list/lista", isNew: true};
    const {rows} = report("2026-03-01", [clicks("/pt/tier-list/lista", 40), clicks("/tier-list/a", 90), clicks("/tier-list/b", 220)],
        [{path: "/pt/tier-list/lista", visitor_hash: "one", created_at: "2026-02-10T10:00:00Z"}], undefined, portuguese);

    assert.equal(rows[0].path, "/pt/tier-list/lista");
    assert.equal(rows[0].after.clicks, 40);
    assert.equal(rows[0].after.taps, 1);
    assert.equal(rows[0].verdict, "new");
});

test("clicks are compared by the day, so a young change is not shown as a loss", () => {
    const {rows} = report("2026-02-08", [clicks("/tier-list/a", 25), clicks("/tier-list/b", 50)]);

    assert.equal(rows[0].after.days, 7);
    assert.equal(rows[0].change?.toFixed(2), "0.00");
    assert.equal(rows[0].verdict, "early");
});

test("a person who taps the store twice on one page counts once, and only on the counted days", () => {
    const tap = (path: string, visitor_hash: string, created_at: string): StoreTap => ({path, visitor_hash, created_at});
    const {rows} = report("2026-03-01", [clicks("/tier-list/a", 100), clicks("/tier-list/b", 200)], [
        tap("/tier-list/a#app_store", "v1", "2026-02-05T10:00:00Z"),
        tap("/id/tier-list/a#google_play", "v1", "2026-02-06T10:00:00Z"),
        tap("/tier-list/a#app_store", "v2", "2026-02-07T10:00:00Z"),
        tap("/tier-list/a#app_store", "v3", "2026-02-01T10:00:00Z"),
        tap("/tier-list/a#app_store", "v4", "2026-01-10T10:00:00Z"),
        tap("/tier-list/b#app_store", "v5", "2026-02-07T10:00:00Z")
    ]);

    assert.equal(rows[0].after.taps, 2);
    assert.equal(rows[0].before.taps, 1);
});

test("a fall is only blamed on the change when similar pages held steady", () => {
    const [before, now] = [measure(100), measure(70)];

    assert.equal(verdictOf(page, before, now, -0.3, 0), "harm");
    assert.equal(verdictOf(page, before, now, -0.3, null), "harm");
    assert.equal(verdictOf(page, before, now, -0.3, -0.25), "down");
    assert.equal(verdictOf(page, before, measure(85), -0.15, 0), "same");
    assert.equal(verdictOf(page, before, measure(160), 0.6, 0.1), "better");
    assert.equal(verdictOf(page, before, measure(160), 0.6, 0.5), "same");
    assert.equal(verdictOf(page, measure(4), measure(9), 1.25, 0), "few");
    assert.equal(verdictOf(page, before, measure(1, 27), -0.96, 0), "early");
    assert.equal(verdictOf({isNew: true}, measure(0), measure(50), null, 0), "new");
});

test("the list of changed pages names real sections, whole weeks and no numbers of ours", () => {
    const paths = CHANGED_PAGES.map((entry) => pageOf(entry.path));

    assert.equal(new Set(paths).size, paths.length);
    assert.equal(daysBetween(BASELINE.from, BASELINE.to) + 1, WINDOW_DAYS);
    for (const entry of CHANGED_PAGES) {
        assert.ok(pageOf(entry.path).startsWith(GROUP_PREFIX[entry.group]), entry.path);
        assert.ok(entry.changedOn > BASELINE.to, `${entry.path} changed inside the four weeks it is compared with`);
        assert.doesNotMatch(entry.what, /click|impression|position/i, entry.path);
        assert.ok(!COUNTED_APART.includes(entry.path), entry.path);
    }
});

test("the screen is for the owner only", () => {
    assert.match(readFileSync("src/app/api/admin/changed-pages/route.ts", "utf8"), /isSupportAdminRequestAuthorized\(request\)/);
    assert.match(readFileSync("src/app/admin/changed-pages/page.tsx", "utf8"), /withAdminGate\(/);
    assert.ok(existsSync("src/app/admin/changed-pages/admin-changed-pages-client.tsx"));
});
