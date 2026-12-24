import assert from "node:assert/strict";
import test from "node:test";
import {LIST_CAMPAIGNS, listSlugForPage} from "@/lib/list-campaigns";
import {appleByList, ga4TapsByList, lastFullWeek, listReportTable} from "@/lib/list-report";

test("the report's week is Monday to Monday", () => {
    assert.deepEqual(lastFullWeek(null, new Date("2026-12-28T01:00:00Z")), {from: "2026-12-21", to: "2026-12-28"});
    assert.deepEqual(lastFullWeek(null, new Date("2026-12-24T05:00:00Z")), {from: "2026-12-14", to: "2026-12-21"});
    assert.deepEqual(lastFullWeek("2026-12-14"), {from: "2026-12-14", to: "2026-12-21"});
    assert.throws(() => lastFullWeek("2026-12-15"));
});

test("GA4 taps and Apple's campaigns are read by list; what is missing reads not known", () => {
    const taps = ga4TapsByList('# notes\nPage path,Store,Event count\n/tier-list/strongest-animals,app_store,3\n/id/rankings/strongest-animals,google_play,"1,200"\n/animals/lion,app_store,9\n', listSlugForPage);
    assert.deepEqual(taps.get("strongest-animals"), {android: 1200, iphone: 3});
    assert.equal(taps.size, 1);
    const apple = appleByList("Campaign,Product Page Views,App Units\nlist_strongest,12,\nhome_hero,4,2\n", LIST_CAMPAIGNS);
    assert.deepEqual(apple.get("strongest-animals"), {units: null, views: 12});
    const table = listReportTable({week: {from: "2026-12-21", to: "2026-12-28"}, lists: ["strongest-animals"], signups: new Map([["strongest-animals", 2]]), taps: null, apple});
    assert.match(table, /\| strongest-animals \| not known \| not known \| 2 \| not known \| 12 \| not known \|/);
    const missing = listReportTable({week: {from: "2026-12-21", to: "2026-12-28"}, lists: ["fastest-animals"], signups: new Map(), taps: null, apple});
    assert.match(missing, /\| fastest-animals \| not known \| not known \| 0 \| not known \| not known \| fewer than 5 \|/);
    const noFile = listReportTable({week: {from: "2026-12-21", to: "2026-12-28"}, lists: ["fastest-animals"], signups: new Map(), taps: null, apple: null});
    assert.doesNotMatch(noFile, /fewer than 5/);
});
