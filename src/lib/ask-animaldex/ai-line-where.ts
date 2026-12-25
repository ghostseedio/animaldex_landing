/**
 * Who sees our sentence that the replies are AI-generated, and how long (the owner, 25 December 2026: "remove it", "for us states, just
 * make it very descrete, not in the main ui"). Outside the USA nobody. In the USA, where New York's law asks for it, and Washington's and
 * Oregon's from 1 January 2027: a small message for a few seconds where a chat begins, never a part of the page. The apps do the same
 * (`public.safety_maybe_usa`). The words stay to be read behind the "i" in every chat and on the "AI and safety" page. What a long talk
 * is told (`ai-line.ts`, the reminder) is another thing: for somebody under 18 it comes in every country.
 *
 * No server imports: the route and the pages use it.
 */

import {normalizeCountry} from "@/lib/request-country";

/** The states and D.C., with the territories that carry a country code of their own. */
const USA = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);

/** Whether a connection may come from the USA. One without a country (Tor, no Cloudflare in front) may. */
export function mayBeUsaCountry(header: string | null | undefined): boolean {
    const country = normalizeCountry(header);
    return country === null || USA.has(country);
}

const USA_CLOCKS = /^(US\/.+|America\/(New_York|Detroit|Chicago|Menominee|Denver|Boise|Phoenix|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Puerto_Rico|St_Thomas|(Indiana|Kentucky|North_Dakota)\/.+|Indianapolis|Louisville|Fort_Wayne|Knox_IN|Shiprock)|Navajo|Pacific\/(Honolulu|Johnston|Guam|Saipan|Pago_Pago|Midway)|(EST5EDT|CST6CDT|MST7MDT|PST8PDT|EST|MST|HST))$/;

/** Whether a browser's own time zone may be one of the USA's. A browser that hides its zone says UTC: it may. */
export function mayBeUsaClock(zone: string | null | undefined): boolean {
    const name = zone?.trim() ?? "";
    return !name || /^(Etc\/)?(UTC|GMT|UCT|Zulu|Universal|Greenwich)$/i.test(name) || USA_CLOCKS.test(name);
}

/** The key under which this tab remembers when it last showed the message. */
export const AI_NOTICE_SHOWN_KEY = "animaldex:ai-notice-shown";
/** Shown once, it comes again only in a chat that is opened this much later. */
export const AI_NOTICE_AGAIN_MS = 30 * 60_000;
/** How long it stands there: long enough to read two short sentences twice. */
export const AI_NOTICE_STAYS_MS = 6_000;

/** Whether the message is due where a chat begins. `shownAt` as it was stored: nonsense counts as never. */
export function aiNoticeDue(shownAt: string | null | undefined, now: number): boolean {
    const at = Number(shownAt);
    return !shownAt || !Number.isFinite(at) || at > now || now - at >= AI_NOTICE_AGAIN_MS;
}
