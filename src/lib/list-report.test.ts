import assert from "node:assert/strict";
import test from "node:test";
import {LIST_CAMPAIGNS} from "@/lib/list-campaigns";
import {appleByList, lastFullWeek, listReportTable, ownByList} from "@/lib/list-report";

test("the report's week is Monday to Monday", () => {
    assert.deepEqual(lastFullWeek(null, new Date("2026-12-28T01:00:00Z")), {from: "2026-12-21", to: "2026-12-28"});
    assert.deepEqual(lastFullWeek(null, new Date("2026-12-24T05:00:00Z")), {from: "2026-12-14", to: "2026-12-21"});
    assert.deepEqual(lastFullWeek("2026-12-14"), {from: "2026-12-14", to: "2026-12-21"});
    assert.throws(() => lastFullWeek("2026-12-15"));
});

test("our counts and Apple's campaigns are read by list; a list Apple does not show is never 0", () => {
    const {signups, taps} = ownByList([{kind: "signups", list: "strongest-animals", n: 2}, {kind: "app_store", list: "strongest-animals", n: 3}, {kind: "google_play", list: "strongest-animals", n: 5}]);
    assert.deepEqual(taps.get("strongest-animals"), {android: 5, iphone: 3});
    const apple = appleByList('# notes\nCampaign,Product Page Views,App Units\nlist_strongest,"1,200",\nhome_hero,4,2\n', LIST_CAMPAIGNS);
    assert.deepEqual(apple.get("strongest-animals"), {units: null, views: 1200});
    const week = {from: "2026-12-21", to: "2026-12-28"};
    const table = listReportTable({week, lists: ["strongest-animals", "fastest-animals"], signups, taps, apple});
    assert.match(table, /\| strongest-animals \| 5 \| 3 \| 2 \| not known \| 1200 \| not known \|/);
    assert.match(table, /\| fastest-animals \| 0 \| 0 \| 0 \| not known \| not known \| fewer than 5 \|/);
    assert.doesNotMatch(listReportTable({week, lists: ["fastest-animals"], signups, taps, apple: null}), /fewer than 5/);
});
