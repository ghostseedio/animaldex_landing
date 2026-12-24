import {splitLocalePath} from "@/lib/request-routing";

/**
 * One App Store Connect campaign (`ct`) per list, so Apple's campaign report tells the lists apart (SEO plan, Dec 2026).
 * A token is never renamed or reused: the weekly report joins on it. At most 30 characters (the limit Apple's page gives).
 * Play needs no table: its `utm_campaign` already carries the page.
 */
export const LIST_CAMPAIGNS = {
    "fastest-animals": "list_fastest",
    "strongest-animals": "list_strongest",
    "biggest-animals": "list_biggest",
    "smartest-animals": "list_smartest",
    "most-dangerous-animals": "list_dangerous",
    "animals-with-strongest-bite-force": "list_bite",
    "most-agile-animals": "list_agile",
    "best-hunters": "list_hunters",
    "animals-with-best-eyesight": "list_eyesight",
    "most-resilient-animals": "list_resilient",
    "animals-with-strongest-armor": "list_armor",
    "stealthiest-hunters": "list_stealth",
    "animals-with-best-teamwork": "list_teamwork",
    "most-adaptable-animals": "list_adaptable",
    "animals-with-best-camouflage": "list_camouflage",
    "animals-with-strongest-kick-or-strike": "list_kick",
    "largest-introduced-and-invasive-animals": "list_largest_invasive",
    "most-invasive-species": "list_invasive",
    "animals-with-highest-mating-drive": "list_mating",
    "most-reviled-animals": "list_reviled",
    "ugliest-animals": "list_ugliest",
    "rarest-animals": "list_rarest",
    "deadliest-animals-to-humans-in-the-wild": "list_deadliest",
    "most-sacred-animals-in-history": "list_sacred",
    "most-communicative-animals-in-the-wild": "list_communicative",
    "most-patient-animals": "list_patient",
    "most-loyal-animals": "list_loyal",
    "bravest-animals": "list_bravest",
    "most-curious-animals": "list_curious",
    "most-gentle-animals": "list_gentle",
    "most-protective-animals": "list_protective",
    "animals-that-work-together": "list_together",
    "most-disciplined-animals": "list_disciplined",
    "calmest-animals": "list_calmest",
    "most-resourceful-animals": "list_resourceful",
    "ark-survival": "list_ark_survival",
    "ark-fastest-breeders": "list_ark_breeders"
} as const;

export type ListSlug = keyof typeof LIST_CAMPAIGNS;

export const LIST_SLUGS = Object.keys(LIST_CAMPAIGNS) as ListSlug[];

/** The list a page is, or null: "/id/tier-list/fastest-animals" and "/tier-list/ark-survival/lang/fr" included. */
export function listSlugForPage(pathname: string | null | undefined): ListSlug | null {
    const match = /^\/(?:tier-list|rankings)\/([a-z0-9-]+)(?:\/lang\/[A-Za-z-]+)?\/?$/.exec(splitLocalePath(pathname || "/").appPath);
    const slug = match?.[1];
    return slug && Object.prototype.hasOwnProperty.call(LIST_CAMPAIGNS, slug) ? slug as ListSlug : null;
}
