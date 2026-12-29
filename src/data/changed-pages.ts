import type {ChangedPage, DayRange} from "@/lib/changed-pages";

/**
 * The pages changed for search, for /admin/changed-pages. `changedOn` is the day the change went live. No clicks and no
 * goals in here: this repository is public, the numbers are read when the screen is opened.
 */
export const CHANGED_PAGES: ChangedPage[] = [
    {path: "/tier-list/strongest-animals", group: "list", changedOn: "2026-12-29", what: "A number and a source in all 100 rows, three short lists, new title"},
    {path: "/tier-list/fastest-animals", group: "list", changedOn: "2026-12-29", what: "New first ten by recorded speed, top tens for air, land and water, a source in every row"}
];

/** Left as they are on purpose, and counted apart: their searches would hide how the lists are doing. */
export const COUNTED_APART = ["/tier-list/animals-with-highest-mating-drive", "/blog/which-animal-has-the-most-sex"];

/** Four whole weeks before the first change went live. */
export const BASELINE: DayRange = {from: "2026-11-30", to: "2026-12-27"};
