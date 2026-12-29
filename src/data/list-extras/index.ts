import {deadliestAnimalsExtras} from "@/data/list-extras/deadliest-animals-to-humans-in-the-wild";
import {fastestAnimalsExtras} from "@/data/list-extras/fastest-animals";
import {mostDangerousAnimalsExtras} from "@/data/list-extras/most-dangerous-animals";
import {mostSacredAnimalsExtras} from "@/data/list-extras/most-sacred-animals-in-history";
import {rarestAnimalsExtras} from "@/data/list-extras/rarest-animals";
import {smartestAnimalsExtras} from "@/data/list-extras/smartest-animals";
import {strongestAnimalsExtras} from "@/data/list-extras/strongest-animals";
import {ugliestAnimalsExtras} from "@/data/list-extras/ugliest-animals";
import type {ListBlock, ListExtras} from "@/data/list-extras/types";

/** The lists that say more than their ranking, one file each. */
export const LIST_EXTRAS: Readonly<Record<string, ListExtras>> = {
    "strongest-animals": strongestAnimalsExtras,
    "fastest-animals": fastestAnimalsExtras,
    "smartest-animals": smartestAnimalsExtras,
    "most-dangerous-animals": mostDangerousAnimalsExtras,
    "deadliest-animals-to-humans-in-the-wild": deadliestAnimalsExtras,
    "ugliest-animals": ugliestAnimalsExtras,
    "rarest-animals": rarestAnimalsExtras,
    "most-sacred-animals-in-history": mostSacredAnimalsExtras
};

/** English so far: another language shows nothing rather than an English table. */
export function getListExtras(slug: string, locale = "en"): ListExtras {
    return locale === "en" ? LIST_EXTRAS[slug] ?? {} : {};
}

export function listBlocks(extras: ListExtras): ListBlock[] {
    return [...extras.first ?? [], ...extras.before ?? [], ...extras.after ?? []];
}
