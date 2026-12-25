/**
 * Ark Lite's ripple (lane C34-ARKLITE; what and why: `src/lib/ark-ripple.ts`): pick an animal, see its lesson, the little
 * web of what it touched this week, what changed, and your part. Plain DOM as the rest of Lite; loaded by `lite-view.ts`
 * with a dynamic import once Lite is shown with a ripple read, so neither /ark's first JavaScript nor Lite's first paint
 * carries it.
 *
 * Reads: `/api/ark/ripple` (the busiest kinds, once; one kind's ripple on each pick, kept for the visit) and
 * `/api/ark/species-card` (its Lesson's name and line, and how it shows on the Ark, English as the catalog). With the
 * ripple read missing (`{available: false}`), the section stays empty: Lite is as before.
 */

import type {ArkSnapshot} from "@/ark-scene/types";
import {ARK_PLACEHOLDER_ICON, isArkPlaceholderSlug} from "@/ark-scene/placeholder-icon";
import {
    arkRippleChoices,
    arkRippleKindOf,
    arkRipplePick,
    arkRippleFactText,
    arkRippleFacts,
    arkRippleHome,
    arkRippleLinks,
    arkRippleWords,
    arkRippleYourPart,
    decodeArkRipple,
    decodeArkRippleNotable,
    type ArkRipple,
    type ArkRippleChoice,
    type ArkRippleLink,
    type ArkRippleNotable,
    type ArkRippleRel,
    type ArkRippleWords
} from "@/lib/ark-ripple";

type Loose = Record<string, unknown> | null | undefined;

export type ArkRippleOptions = {
    /** `/api/ark/ripple`. */
    rippleUrl: string;
    /** `/api/ark/species-card`, or null: no Lesson line. */
    cardUrl: string | null;
    iconUrl: (slug: string) => string;
    words: Loose;
    locale: string;
};

export type ArkRippleHandle = {
    update: (snapshot: ArkSnapshot | null) => void;
    /** The animal the app is on (`ark:select`), by its id: shown until the reader taps another. Null: none. */
    select: (animalId: string | null) => void;
    setWords: (words: Loose, locale: string) => void;
    dispose: () => void;
};

type Card = {name: string; lesson: string | null; how: string | null} | null;

const STYLE_ID = "ark-ripple-style";
const FONT = "var(--font-sans, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif)";
/** Each relation's colour: what it eats in the brand lime, what hunts it warm red, rivals amber, neighbours quiet. */
const REL_COLOR: Record<ArkRippleRel, string> = {eats: "#c8fa63", huntedBy: "#ff8a6b", rival: "#ffc155", home: "rgba(255,252,244,.55)"};
const CSS = `
.arkr{margin:0 -16px 8px;padding:0}
.arkr[hidden]{display:none}
.arkr-band{padding:14px 16px;border-top:1px solid rgba(255,255,255,.08);background:rgba(14,20,14,.78)}
.arkr-band+.arkr-band{border-top-color:rgba(255,255,255,.06)}
.arkr-h{margin:0 0 2px;font:700 12px/1.2 ${FONT};letter-spacing:.08em;text-transform:uppercase;color:rgba(255,252,244,.62)}
.arkr-tag{margin:0 0 10px;color:rgba(255,252,244,.8);font:600 14px/1.35 ${FONT}}
.arkr-pick{display:flex;gap:8px;overflow-x:auto;margin:0 -16px;padding:2px 16px 6px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.arkr-pick::-webkit-scrollbar{display:none}
.arkr-grp{flex:none;align-self:center;font:700 10px/1 ${FONT};letter-spacing:.06em;text-transform:uppercase;color:rgba(255,252,244,.5);padding-inline:2px}
.arkr-chip{flex:none;display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:3px 11px 3px 3px;border:0;border-radius:999px;background:rgba(255,255,255,.08);color:inherit;font:600 12.5px/1.2 ${FONT};cursor:pointer;white-space:nowrap}
.arkr-chip[aria-pressed="true"]{background:#c8fa63;color:#14200c}
.arkr-chip:focus-visible{outline:2px solid #a7f432;outline-offset:2px}
.arkr-i{flex:none;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;border-radius:50%;background:#f6f1e7}
.arkr-i img{object-fit:contain}
.arkr-chip .arkr-i{width:30px;height:30px}
.arkr-chip .arkr-i img{width:25px;height:25px}
.arkr-who{display:flex;gap:14px;align-items:flex-start;scroll-margin-top:calc(16px + env(safe-area-inset-top,0px) + var(--ark-inset-top,0px))}
.arkr-who .arkr-i{width:64px;height:64px}
.arkr-who .arkr-i img{width:54px;height:54px}
.arkr-who .m{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px}
.arkr-name{margin:0;font:700 19px/1.2 ${FONT};letter-spacing:-.01em}
.arkr-lab{font:700 10.5px/1.2 ${FONT};letter-spacing:.06em;text-transform:uppercase;color:rgba(255,252,244,.55);margin-top:4px}
.arkr-lesson{display:flex;align-items:center;gap:6px;font:700 15px/1.25 ${FONT};color:#c8fa63}
.arkr-lesson svg{flex:none}
.arkr-line{margin:0;color:rgba(255,252,244,.86);font-size:13.5px;line-height:1.4}
.arkr-wild{margin:4px 0 0;color:rgba(255,252,244,.7);font-size:12.5px;line-height:1.4}
.arkr-wild b{font-weight:700;color:rgba(255,252,244,.85)}
.arkr-web{display:block;width:100%;max-width:420px;height:auto;margin:4px auto 0}
.arkr-web text{font:600 10px ${FONT};fill:rgba(255,252,244,.86)}
.arkr-hint{margin:2px 0 10px;color:rgba(255,252,244,.55);font-size:11.5px;line-height:1.35}
.arkr-groups{display:grid;grid-template-columns:1fr;gap:10px}
.arkr-g{border-radius:14px;background:rgba(255,255,255,.05);padding:8px 10px}
.arkr-gh{display:flex;align-items:center;gap:6px;margin:0 0 4px;font:700 11px/1.2 ${FONT};letter-spacing:.05em;text-transform:uppercase;color:rgba(255,252,244,.7)}
.arkr-gh i{width:8px;height:8px;border-radius:4px;flex:none}
.arkr-g ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.arkr-g li{display:flex;align-items:center;gap:8px;padding:4px 0;font-size:12.5px;line-height:1.3}
.arkr-g li+li{border-top:1px solid rgba(255,255,255,.06)}
.arkr-g li .arkr-i{width:26px;height:26px}
.arkr-g li .arkr-i img{width:22px;height:22px}
.arkr-g li button{all:unset;cursor:pointer;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.arkr-g li button:focus-visible{outline:2px solid #a7f432;outline-offset:2px}
.arkr-g li .d{flex:none;color:rgba(255,252,244,.6);font-size:11.5px;font-variant-numeric:tabular-nums;text-align:end}
.arkr-facts{list-style:none;margin:6px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.arkr-facts li{position:relative;padding-inline-start:14px;font-size:14px;line-height:1.4;color:rgba(255,252,244,.92)}
.arkr-facts li::before{content:"";position:absolute;inset-inline-start:0;top:.55em;width:6px;height:6px;border-radius:3px;background:rgba(255,252,244,.45)}
.arkr-facts li.sub{font-size:12.5px;color:rgba(255,252,244,.7)}
.arkr-facts li.sub::before{background:transparent;border:1px solid rgba(255,252,244,.35);box-sizing:border-box}
.arkr-you{border-inline-start:3px solid #c8fa63}
.arkr-you p{margin:2px 0 0;font:600 14px/1.4 ${FONT}}
.arkr-wait{margin:8px 0 0;color:rgba(255,252,244,.55);font-size:12.5px}
`;

function ensureStyle() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

const SVG = "http://www.w3.org/2000/svg";
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    return node;
}

const BOLT = `<svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true" focusable="false"><path d="M9.2 1 3 9h4.2l-1 6L13 6.8H8.7z"/></svg>`;

function fill(template: string, vars: Record<string, string | number>, locale: string): string {
    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
        const value = vars[name];
        if (value === undefined) return match;
        return typeof value === "number" ? value.toLocaleString(locale) : value;
    });
}

/**
 * The web's layout: hunters in a row above, prey in a row below (up to 4 each), rivals in a column on the left and
 * neighbours on the right (up to 3 each), so no node or label meets another at a phone's 390 px.
 */
const W = 360;
const H = 360;
const CX = W / 2;
const CY = H / 2;
const ROW_Y: Partial<Record<ArkRippleRel, number>> = {huntedBy: 34, eats: H - 44};
const COL_X: Partial<Record<ArkRippleRel, number>> = {rival: 48, home: W - 48};
const ROW_STEP = 84;
const COL_STEP = 62;

function place(rel: ArkRippleRel, index: number, count: number): {x: number; y: number} {
    const offset = index - (count - 1) / 2;
    const row = ROW_Y[rel];
    if (row !== undefined) return {x: CX + offset * ROW_STEP, y: row};
    return {x: COL_X[rel] ?? CX, y: CY + offset * COL_STEP};
}

function shortName(name: string): string {
    return name.length > 14 ? `${name.slice(0, 13).trimEnd()}…` : name;
}

export function mountArkRipple(host: HTMLElement, options: ArkRippleOptions): ArkRippleHandle {
    ensureStyle();
    let words: ArkRippleWords = arkRippleWords(options.words?.ripple);
    let locale = options.locale || "en";
    let snapshot: ArkSnapshot | null = null;
    let notable: ArkRippleNotable[] | null = null;
    let available: boolean | null = null;
    /** The one shown; the reader's own tap; the animal the app is on. */
    let picked: string | null = null;
    let tapped: string | null = null;
    let askedId: string | null = null;
    let drawn = "";
    const choicesNow = () => {
        const asked = arkRippleKindOf(snapshot, askedId);
        const choices = arkRippleChoices(snapshot, notable, asked);
        return {choices, pick: arkRipplePick(choices, tapped, asked)};
    };
    const signOf = ({choices, pick}: ReturnType<typeof choicesNow>) => JSON.stringify([pick, choices.map((choice) => [choice.kind, choice.mine])]);
    let disposed = false;
    const ripples = new Map<string, ArkRipple | "failed" | "reading">();
    const cards = new Map<string, Card | "reading">();
    const root = el("section", "arkr");
    root.dataset.arkRipple = "1";
    root.hidden = true;
    host.appendChild(root);

    function readNotable() {
        fetch(options.rippleUrl, {cache: "no-store"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: unknown) => {
                if (disposed) return;
                notable = decodeArkRippleNotable(body);
                available = notable !== null;
                render();
            })
            .catch(() => {
                if (disposed) return;
                available = false;
                render();
            });
    }

    function readRipple(kind: string) {
        if (ripples.has(kind)) return;
        ripples.set(kind, "reading");
        fetch(`${options.rippleUrl}?kind=${encodeURIComponent(kind)}`, {credentials: "same-origin"})
            .then((response) => (response.ok ? response.json() : null))
            .then((body: unknown) => {
                if (disposed) return;
                ripples.set(kind, decodeArkRipple(body, kind) ?? "failed");
                if (picked === kind) render();
            })
            .catch(() => {
                if (disposed) return;
                ripples.set(kind, "failed");
                if (picked === kind) render();
            });
    }

    function readCard(choice: ArkRippleChoice) {
        if (!options.cardUrl || cards.has(choice.kind)) return;
        cards.set(choice.kind, "reading");
        const params = new URLSearchParams({id: choice.kind});
        if (choice.slug && !isArkPlaceholderSlug(choice.slug)) params.set("slug", choice.slug);
        fetch(`${options.cardUrl}?${params.toString()}`)
            .then((response) => (response.ok ? response.json() : null))
            .then((body: {card?: {power?: {name?: unknown; lesson?: unknown; how?: unknown} | null} | null} | null) => {
                if (disposed) return;
                const power = body?.card?.power;
                const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
                const name = text(power?.name);
                cards.set(choice.kind, name ? {name, lesson: text(power?.lesson), how: text(power?.how)} : null);
                if (picked === choice.kind) render();
            })
            .catch(() => {
                if (disposed) return;
                cards.set(choice.kind, null);
            });
    }

    function icon(slug: string | null, className = "arkr-i"): HTMLElement {
        const box = el("span", className);
        const img = el("img");
        img.alt = "";
        img.decoding = "async";
        img.loading = "lazy";
        img.onerror = () => {
            if (!img.src.endsWith(ARK_PLACEHOLDER_ICON)) img.src = ARK_PLACEHOLDER_ICON;
        };
        img.src = slug && !isArkPlaceholderSlug(slug) ? options.iconUrl(slug) || ARK_PLACEHOLDER_ICON : ARK_PLACEHOLDER_ICON;
        box.appendChild(img);
        return box;
    }

    function pick(kind: string) {
        tapped = kind;
        render();
        bringIntoView();
    }

    function bringIntoView() {
        root.querySelector<HTMLElement>(".arkr-who")?.scrollIntoView?.({block: "nearest", behavior: "smooth"});
    }

    function chooser(choices: ArkRippleChoice[]): HTMLElement {
        const band = el("div", "arkr-band");
        band.appendChild(el("h2", "arkr-h", words.pick));
        band.appendChild(el("p", "arkr-tag", words.tagline));
        const row = el("div", "arkr-pick");
        let group: boolean | null = null;
        for (const choice of choices) {
            if (!choice.asked && choice.mine !== group) {
                group = choice.mine;
                row.appendChild(el("span", "arkr-grp", choice.mine ? words.yours : words.busy));
            }
            const chip = el("button", "arkr-chip");
            chip.type = "button";
            chip.dataset.kind = choice.kind;
            chip.setAttribute("aria-pressed", choice.kind === picked ? "true" : "false");
            chip.appendChild(icon(choice.slug));
            chip.appendChild(el("span", undefined, choice.name));
            chip.addEventListener("click", () => pick(choice.kind));
            row.appendChild(chip);
        }
        band.appendChild(row);
        return band;
    }

    function focus(choice: ArkRippleChoice): HTMLElement {
        const band = el("div", "arkr-band");
        const who = el("div", "arkr-who");
        who.appendChild(icon(choice.slug));
        const main = el("div", "m");
        main.appendChild(el("h3", "arkr-name", choice.name));
        const card = cards.get(choice.kind);
        if (card && card !== "reading") {
            main.appendChild(el("span", "arkr-lab", words.lesson));
            const lesson = el("span", "arkr-lesson");
            lesson.innerHTML = BOLT;
            const name = el("span", undefined, card.name);
            // (The catalog's Lesson is English today, as the 3D card marks it.)
            name.lang = "en";
            lesson.appendChild(name);
            main.appendChild(lesson);
            if (card.lesson) {
                const line = el("p", "arkr-line", card.lesson);
                line.lang = "en";
                main.appendChild(line);
            }
            if (card.how) {
                const wild = el("p", "arkr-wild");
                wild.appendChild(el("b", undefined, `${words.wild}: `));
                const how = el("span", undefined, card.how[0].toLocaleUpperCase("en") + card.how.slice(1) + (/[.!?]$/.test(card.how) ? "" : "."));
                how.lang = "en";
                wild.appendChild(how);
                main.appendChild(wild);
            }
        }
        who.appendChild(main);
        band.appendChild(who);
        return band;
    }

    function web(choice: ArkRippleChoice, links: ArkRippleLink[]): SVGSVGElement {
        const root = svg("svg", {viewBox: `0 0 ${W} ${H}`, class: "arkr-web", role: "img", "aria-label": `${words.web}: ${choice.name}`});
        const by: Record<ArkRippleRel, ArkRippleLink[]> = {eats: [], huntedBy: [], rival: [], home: []};
        for (const link of links) by[link.rel].push(link);
        const max = Math.max(1, ...links.filter((link) => link.rel !== "home").map((link) => link.weight));
        const lines = svg("g", {});
        const nodes = svg("g", {});
        root.append(lines, nodes);
        // (The picture is cut to the rows it has: no empty band above a kind nothing hunted.)
        let top = CY - 36;
        let bottom = CY + 36;
        for (const rel of Object.keys(by) as ArkRippleRel[]) {
            const group = by[rel];
            group.forEach((link, index) => {
                const {x, y} = place(rel, index, group.length);
                top = Math.min(top, y - (rel === "huntedBy" ? 36 : 22));
                bottom = Math.max(bottom, y + 36);
                const width = rel === "home" ? 1.2 : 1.4 + 3.6 * Math.sqrt(link.weight / max);
                lines.appendChild(svg("line", {x1: CX, y1: CY, x2: x.toFixed(1), y2: y.toFixed(1), stroke: REL_COLOR[rel], "stroke-width": width.toFixed(2), "stroke-linecap": "round", "stroke-dasharray": rel === "home" ? "3 4" : "none", opacity: rel === "home" ? 0.8 : 0.9}));
                const node = svg("g", {transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})`});
                node.appendChild(svg("circle", {r: 17, fill: "#f6f1e7", stroke: REL_COLOR[rel], "stroke-width": 2.5}));
                const image = svg("image", {x: -13, y: -13, width: 26, height: 26, href: link.slug && !isArkPlaceholderSlug(link.slug) ? options.iconUrl(link.slug) : ARK_PLACEHOLDER_ICON});
                image.addEventListener("error", () => image.setAttribute("href", ARK_PLACEHOLDER_ICON));
                node.appendChild(image);
                // (Hunters' names above them, so their line to the centre never runs through a name.)
                const label = svg("text", {y: rel === "huntedBy" ? -23 : 29, "text-anchor": "middle"});
                label.textContent = shortName(link.name);
                node.appendChild(label);
                nodes.appendChild(node);
            });
        }
        root.setAttribute("viewBox", `0 ${Math.floor(top)} ${W} ${Math.ceil(bottom - top)}`);
        const center = svg("g", {transform: `translate(${CX} ${CY})`});
        center.appendChild(svg("circle", {r: 30, fill: "#f6f1e7", stroke: "#c8fa63", "stroke-width": 3}));
        const image = svg("image", {x: -24, y: -24, width: 48, height: 48, href: choice.slug && !isArkPlaceholderSlug(choice.slug) ? options.iconUrl(choice.slug) : ARK_PLACEHOLDER_ICON});
        image.addEventListener("error", () => image.setAttribute("href", ARK_PLACEHOLDER_ICON));
        center.appendChild(image);
        nodes.appendChild(center);
        return root;
    }

    function groups(links: ArkRippleLink[]): HTMLElement {
        const box = el("div", "arkr-groups");
        const titles: Record<ArkRippleRel, string> = {eats: words.eats, huntedBy: words.huntedBy, rival: words.rivals, home: words.home};
        for (const rel of ["eats", "huntedBy", "rival", "home"] as ArkRippleRel[]) {
            const list = links.filter((link) => link.rel === rel);
            if (!list.length) continue;
            const group = el("div", "arkr-g");
            group.dataset.rel = rel;
            const head = el("h4", "arkr-gh");
            const dot = el("i");
            dot.style.background = REL_COLOR[rel];
            head.append(dot, el("span", undefined, titles[rel]));
            group.appendChild(head);
            const ul = el("ul");
            for (const link of list) {
                const li = el("li");
                li.appendChild(icon(link.slug));
                const name = el("button", undefined, link.name);
                name.type = "button";
                name.addEventListener("click", () => pick(link.kind));
                li.appendChild(name);
                li.appendChild(el("span", "d", link.details.map((detail) => fill(words[detail.key], {count: detail.count}, locale)).join(" · ")));
                ul.appendChild(li);
            }
            group.appendChild(ul);
            box.appendChild(group);
        }
        return box;
    }

    function rippleBands(choice: ArkRippleChoice, ripple: ArkRipple): HTMLElement[] {
        const out: HTMLElement[] = [];
        const links = arkRippleLinks(ripple, arkRippleHome(snapshot, choice.kind));
        const webBand = el("div", "arkr-band");
        webBand.appendChild(el("h2", "arkr-h", words.web));
        webBand.appendChild(el("p", "arkr-hint", words.webHint));
        if (links.length) {
            webBand.appendChild(web(choice, links));
            webBand.appendChild(groups(links));
        }
        out.push(webBand);
        const changed = el("div", "arkr-band");
        changed.dataset.arkRippleChanged = "1";
        changed.appendChild(el("h2", "arkr-h", words.changed));
        const list = el("ul", "arkr-facts");
        for (const fact of arkRippleFacts(ripple)) {
            const text = arkRippleFactText(fact, words, locale);
            const li = el("li", fact.key === "down" || fact.key === "up" || fact.key === "same" || fact.key === "born" ? "sub" : undefined, text);
            li.dataset.fact = fact.key;
            list.appendChild(li);
        }
        changed.appendChild(list);
        out.push(changed);
        const part = arkRippleYourPart(ripple);
        if (part) {
            const you = el("div", "arkr-band arkr-you");
            you.dataset.arkRippleYou = part.key;
            you.appendChild(el("h2", "arkr-h", words.yourPart));
            you.appendChild(el("p", undefined, arkRippleFactText(part, words, locale)));
            out.push(you);
        }
        return out;
    }

    function render() {
        if (disposed) return;
        const now = choicesNow();
        const {choices} = now;
        drawn = signOf(now);
        // No ripple read on this server (or none yet), no Ark yet (whose animals are the reader's is in it), or nothing to pick: nothing shown, Lite as before.
        if (available !== true || !snapshot || !choices.length) {
            root.hidden = true;
            root.replaceChildren();
            return;
        }
        const moved = picked !== now.pick && now.pick !== tapped;
        picked = now.pick;
        const choice = choices.find((candidate) => candidate.kind === picked)!;
        readRipple(choice.kind);
        readCard(choice);
        const scrollLeft = root.querySelector(".arkr-pick")?.scrollLeft ?? 0;
        const bands: HTMLElement[] = [chooser(choices), focus(choice)];
        const ripple = ripples.get(choice.kind);
        if (ripple && ripple !== "reading" && ripple !== "failed") bands.push(...rippleBands(choice, ripple));
        else {
            const wait = el("div", "arkr-band");
            wait.appendChild(el("p", "arkr-wait", ripple === "failed" ? words.unavailable : words.loading));
            bands.push(wait);
        }
        root.replaceChildren(...bands);
        root.hidden = false;
        const row = root.querySelector<HTMLElement>(".arkr-pick");
        if (row) row.scrollLeft = scrollLeft;
        // (Not the reader's own tap: brought into the row's view, or its light is off the screen.)
        const chip = moved ? row?.querySelector<HTMLElement>('[aria-pressed="true"]') : null;
        if (row && chip) {
            const [r, c] = [row.getBoundingClientRect(), chip.getBoundingClientRect()];
            if (c.right > r.right || c.left < r.left) row.scrollLeft += c.left - r.left - 16;
        }
    }

    readNotable();
    return {
        update: (next) => {
            const first = snapshot === null;
            snapshot = next;
            // (The snapshot comes every 45 s: redrawn only when it changes the chooser. The reader's own may come in a later one.)
            if (first || signOf(choicesNow()) !== drawn) render();
        },
        select: (animalId) => {
            if (askedId === animalId) return;
            askedId = animalId;
            // (Another animal opened in the app: that one, whatever was tapped before.)
            tapped = null;
            const now = choicesNow();
            if (signOf(now) !== drawn) render();
            // Somebody else's ("See it in the Ark"): it is shown nowhere else on this page, so it comes into view, as after a tap.
            if (now.choices.some((choice) => !choice.mine && choice.kind === arkRippleKindOf(snapshot, animalId))) bringIntoView();
        },
        setWords: (next, nextLocale) => {
            words = arkRippleWords(next?.ripple);
            locale = nextLocale || locale;
            render();
        },
        dispose: () => {
            disposed = true;
            root.remove();
        }
    };
}
