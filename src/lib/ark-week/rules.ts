import {arkWeekSwitches, type ArkWeekSwitches} from "@/lib/ark-week/on";
import type {ArkPageWords} from "@/lib/ark-week/page-words";

type How = ArkPageWords["how"];
export type ArkRule = {id: keyof How["rules"]; title: string; p1: string; p2: string};

/** What each of the five things an animal can be told does, by its sign (`weekTells`). */
export const TELL_DOES = {hide: "hideDoes", hunger: "eatDoes", water: "drinkDoes", away: "runDoes", friends: "friendDoes"} as const satisfies Record<string, keyof How>;

/** The rules in full, in the order in which a week meets them. Hearts for Credits and the prizes are named only while everybody has them. */
export const arkRules = ({rules}: ArkPageWords["how"], {sale, prizes}: ArkWeekSwitches = arkWeekSwitches()): ArkRule[] =>
    (["who", "places", "hearts", "food", "water", "day", "friends", "young", "tell", "counts", "out", "last", "fair", "is"] as const).map((id) => ({
        id, title: rules[id].title, p1: rules[id].p1,
        p2: [rules[id].p2, id === "hearts" && sale ? rules.hearts.sale : "", id === "last" && prizes ? rules.last.prizes : ""].filter(Boolean).join(" ")
    }));
