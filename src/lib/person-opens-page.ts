import {isNonHumanAgent} from "@/lib/web-funnel";

/**
 * Whether this request looks like a person opening a page in a browser, for work a page begins ahead for them. A browser
 * says so itself (`Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: document`); crawlers and link previews do not. A page a
 * browser only loads ahead is not opened yet. When in doubt no: the work is then done when it is asked for.
 */
export function personOpensPage(headers: Pick<Headers, "get">): boolean {
    return headers.get("sec-fetch-mode") === "navigate"
        && headers.get("sec-fetch-dest") === "document"
        && !/prefetch|prerender/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`)
        && !isNonHumanAgent(headers.get("user-agent"));
}
