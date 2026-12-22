/**
 * ARK-PERIL P4 on the web (CONTRACT-PERIL.md section 12; lane PERIL-2): the focus panel's "Danger and home" for the person's own animal,
 * as `ark_peril_focus_v1` words it in the reader's language (45 languages): how well it handles danger alone (its self-reliance meter,
 * from the person's lesson practice: the engine's own number), whether it is in danger now, the food left where it lives, and the homes
 * it fled and went back to. Port of iOS `ArkPerilFocus`. Rows are drawn generically, so a new kind of row (a flood, a drought, a fire, a
 * move for food) ships from the server alone. Pure.
 */

import type {FocusIcon} from "@/components/ark/ark-focus-parts";

export type ArkPerilFocusRow = {icon: FocusIcon; text: string; tone: "alert" | "good" | "neutral"};
export type ArkPerilFocus = {title: string; meter: {label: string; value: number; hint: string}; rows: ArkPerilFocusRow[]};

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown, max = 300): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The server names an SF Symbol (iOS); the web draws its nearest glyph. Unknown: a flag. */
export function arkPerilFocusIcon(symbol: string): FocusIcon {
    const s = symbol.toLowerCase();
    // (Friends together: a home move near a friend or with one.)
    if (s.includes("heart")) return "heart";
    if (s.includes("shield")) return "check";
    if (s.includes("triangle") || s.includes("exclamation")) return "warn";
    if (s.includes("leaf") || s.includes("carrot") || s.includes("fork")) return "leaf";
    if (s.includes("uturn") || s.includes("return")) return "uturn";
    if (s.includes("house") || s.includes("home")) return "house";
    if (s.includes("flame") || s.includes("fire")) return "flame";
    if (s.includes("sun")) return "sun";
    if (s.includes("pawprint") || s.includes("paw")) return "paw";
    if (s.includes("figure.run") || s.includes("run")) return "run";
    if (s.includes("drop") || s.includes("water") || s.includes("wave") || s.includes("rain")) return "drop";
    if (s.includes("walk") || s.includes("map") || s.includes("location") || s.includes("arrow")) return "map";
    return "flag";
}

/** `{ok:true, title, meter:{label, value, hint}, rows:[{symbol, text, tone}]}`; null for anything else (off, not aboard, a failure). */
export function decodeArkPerilFocus(raw: unknown): ArkPerilFocus | null {
    if (!isRecord(raw) || raw.ok !== true || !isRecord(raw.meter)) return null;
    const title = text(raw.title, 80);
    if (!title) return null;
    const value = typeof raw.meter.value === "number" && Number.isFinite(raw.meter.value) ? Math.round(raw.meter.value) : 0;
    const rows: ArkPerilFocusRow[] = [];
    for (const row of Array.isArray(raw.rows) ? raw.rows.slice(0, 12) : []) {
        if (!isRecord(row)) continue;
        const line = text(row.text);
        if (!line) continue;
        const tone = row.tone === "alert" || row.tone === "good" ? row.tone : "neutral";
        rows.push({icon: arkPerilFocusIcon(text(row.symbol, 60)), text: line, tone});
    }
    return {title, meter: {label: text(raw.meter.label, 120), value: Math.max(0, Math.min(100, value)), hint: text(raw.meter.hint)}, rows};
}
