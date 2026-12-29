import type {ChangedPage, DayRange} from "@/lib/changed-pages";

const RELEASED = "2026-12-29";
const MATCHUP = "Photos side by side, a table with a source in every row, recorded meetings";
const LESSON = "The body and behaviour behind the lesson, and what people have believed, with sources";

export const CHANGED_PAGES: ChangedPage[] = [
    {path: "/tier-list/strongest-animals", group: "list", changedOn: RELEASED, what: "A number and a source in all 100 rows, three short lists, new title"},
    {path: "/tier-list/fastest-animals", group: "list", changedOn: RELEASED, what: "New first ten by recorded speed, top tens for air, land and water, a source in every row"},
    {path: "/tier-list/most-dangerous-animals", group: "list", changedOn: RELEASED, what: "Who kills the most people a year, attacks and deaths with a source in every row"},
    {path: "/pt/tier-list/animais-mais-perigosos-do-mundo", group: "list", changedOn: RELEASED, what: "The dangerous list in Portuguese, with a table for Brazil", isNew: true},
    {path: "/tier-list/deadliest-animals-to-humans-in-the-wild", group: "list", changedOn: RELEASED, what: "The same yearly table and the same first answer"},
    {path: "/tier-list/smartest-animals", group: "list", changedOn: RELEASED, what: "Ranked by tested abilities, a study for each, four short answers"},
    {path: "/tier-list/ugliest-animals", group: "list", changedOn: RELEASED, what: "25 real photos first, then 100 animals with what people notice and a source in every row"},
    {path: "/tier-list/rarest-animals", group: "list", changedOn: RELEASED, what: "64 animals by how many are left, with the year, who counted and the IUCN page"},
    {path: "/tier-list/most-sacred-animals-in-history", group: "list", changedOn: RELEASED, what: "Holy, religious and divine animals, with people, place and period"},
    {path: "/comparisons/leopard-vs-jaguar", group: "matchup", changedOn: RELEASED, what: MATCHUP},
    {path: "/comparisons/tiger-vs-jaguar", group: "matchup", changedOn: RELEASED, what: MATCHUP},
    {path: "/comparisons/lion-vs-gorilla", group: "matchup", changedOn: RELEASED, what: MATCHUP},
    {path: "/comparisons/gorilla-vs-orangutan", group: "matchup", changedOn: RELEASED, what: MATCHUP},
    {path: "/comparisons/tiger-vs-cheetah-speed", group: "matchup", changedOn: RELEASED, what: MATCHUP},
    {path: "/blog/tiger-vs-cheetah", group: "article", changedOn: RELEASED, what: "The matchup guide above the article, and one set of figures"},
    {path: "/blog/what-is-the-most-dangerous-animal", group: "article", changedOn: RELEASED, what: "The same yearly count of deaths as the list"},
    {path: "/blog/what-is-the-smartest-animal", group: "article", changedOn: RELEASED, what: "The list's new order by tested abilities"},
    {path: "/blog/petrified-giants-animals-stone", group: "article", changedOn: RELEASED, what: "Real photos, a map and a table of 25 places, the legends, three videos"},
    {path: "/blog/was-all-rock-once-alive-red-soil-blood", group: "article", changedOn: RELEASED, what: "New article", isNew: true},
    {path: "/blog/real-petrified-animals-fossil-sites-to-visit", group: "article", changedOn: RELEASED, what: "New article", isNew: true},
    {path: "/blog/biomimicry-in-animals", group: "article", changedOn: RELEASED, what: "A table of 35 animals, ideas and inventions with a source for each, and four stories put right"},
    {path: "/animal-powers/honey-badger", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/snake", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/tree-pangolin", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/lion", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/polar-bear", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/chameleon", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/owl", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/tiger", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/wolf", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/beluga-whale", group: "lesson", changedOn: RELEASED, what: LESSON},
    {path: "/animal-powers/orangutan", group: "lesson", changedOn: RELEASED, what: LESSON}
];

/** Left as they are on purpose, and counted apart: their searches would hide how the lists are doing. */
export const COUNTED_APART = ["/tier-list/animals-with-highest-mating-drive", "/blog/which-animal-has-the-most-sex"];

/** Four whole weeks before the first change went live. */
export const BASELINE: DayRange = {from: "2026-11-30", to: "2026-12-27"};
