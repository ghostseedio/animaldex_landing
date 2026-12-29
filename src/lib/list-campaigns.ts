import {splitLocalePath} from "@/lib/request-routing";
import {translatedListAt} from "@/lib/translated-lists";

/**
 * One App Store Connect campaign (`ct`) per list, so Apple's campaign report tells the lists apart (SEO plan, Dec 2026).
 * A token is never renamed or reused: the weekly report joins on it. At most 30 characters (the limit Apple's page gives).
 * Matchups, videos and the overview pages get theirs from their address (`pageCampaign`), by the same rules.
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

/** Apple's limit for a campaign name, as its own page gives it. */
export const CAMPAIGN_MAX = 30;

/** Four letters or digits that always come out the same for the same text (FNV-1a). */
function shortHash(text: string): string {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193) >>> 0;
    return hash.toString(36).padStart(7, "0").slice(-4);
}

/** `<prefix>_<name>`; a name too long for Apple is cut and ends in four characters of its own, so no two pages share one. */
function campaignName(prefix: string, name: string): string {
    const full = `${prefix}_${name}`;
    return full.length <= CAMPAIGN_MAX ? full : `${full.slice(0, CAMPAIGN_MAX - 5).replace(/[-_]+$/, "")}_${shortHash(name)}`;
}

export function matchupCampaign(slug: string): string {
    return campaignName("vs", slug.replace("-vs-", "_"));
}

/**
 * The App Store campaign of a list, matchup or video page, or null for any other page:
 *
 * - a list: its own name above (`list_strongest`; `list_dangerous_pt` for a translated page); the overview: `list_hub`
 *   (`list_hub_es` for a translated copy)
 * - a matchup: `vs_<animal>_<animal>`; the overview: `vs_hub`
 * - a video: `video_<type>_<page>`, an Ark clip `video_moment_<id>`; the overview: `video_hub`
 * - a video of someone's own card: `video_card` for all of them, so no person's card becomes a campaign
 */
export function pageCampaign(pathname: string | null | undefined): string | null {
    const list = listSlugForPage(pathname);
    if (list) return LIST_CAMPAIGNS[list];
    const path = splitLocalePath(pathname || "/").appPath;
    const translated = translatedListAt(path);
    if (translated) return `${LIST_CAMPAIGNS[translated.slug]}_${translated.language}`;
    const hub = /^(?:\/(es|fr|pt))?\/(?:tier-list|rankings)(?:\/page\/\d+)?$/.exec(path);
    if (hub) return hub[1] ? `list_hub_${hub[1]}` : "list_hub";
    if (/^\/comparisons(?:\/page\/\d+)?$/.test(path)) return "vs_hub";
    const matchup = /^\/(?:comparisons|compare)\/([a-z0-9-]+-vs-[a-z0-9-]+)$/.exec(path);
    if (matchup) return matchupCampaign(matchup[1]);
    if (path === "/videos") return "video_hub";
    const video = /^\/videos\/([a-z_-]+)\/([a-z0-9-]+)$/.exec(path);
    if (!video) return null;
    if (video[1] === "card-video") return "video_card";
    if (video[1] === "ark-moment") return campaignName("video_moment", video[2].replace(/-/g, "").slice(0, 12));
    return campaignName(`video_${video[1]}`, video[2]);
}
