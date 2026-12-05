import "server-only";

/**
 * Writes the website's Ark events (lib/ark-measure) to `web_ark_events` with
 * the service role. No account goes with them: only the browser's own random
 * visitor id, the kind of screen, and whether it is the operator's browser.
 *
 * Off with `WEB_ARK_EVENTS=off`. Outside production it logs instead of
 * writing (`WEB_ARK_EVENTS_RECORD_IN_DEV=1` writes), as the hero funnel does,
 * so a dev server pointed at the production project never adds test opens to
 * the dashboard. Before landing migration 20261110130000 a write reports
 * `missing_table` and the site carries on.
 */

import {getSupabaseHeaders, getSupabaseServiceKey, getSupabaseUrl} from "@/lib/supabase-http";
import {arkMeasureRow, type ArkMeasureContext, type ArkMeasureReport} from "@/lib/ark-measure";

export type ArkMeasureRecording = "on" | "off" | "log";

export function arkMeasureRecording(): ArkMeasureRecording {
    if (process.env.WEB_ARK_EVENTS?.trim().toLowerCase() === "off") return "off";
    if (process.env.NODE_ENV !== "production" && process.env.WEB_ARK_EVENTS_RECORD_IN_DEV !== "1") return "log";
    return "on";
}

export type ArkMeasureWriteResult = {recorded: boolean; reason?: "off" | "log" | "unconfigured" | "missing_table" | "failed"};

let missingTableLogged = false;
/** Set once a write finds the visitor columns missing (before landing migration 20261126120000); later writes skip them. */
let visitorColumnsMissing = false;
/** No `gpu` column yet (landing migration 20261206120000 not applied): opens written without it. */
let gpuColumnMissing = false;

export async function recordArkMeasureEvent(report: ArkMeasureReport, context?: ArkMeasureContext): Promise<ArkMeasureWriteResult> {
    const mode = arkMeasureRecording();
    if (mode === "off") return {recorded: false, reason: "off"};
    const row = arkMeasureRow(report, visitorColumnsMissing ? undefined : context, !gpuColumnMissing);
    if (mode === "log") {
        console.info("[ark-measure] not written outside production", row);
        return {recorded: false, reason: "log"};
    }
    const url = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    if (!url || !key) return {recorded: false, reason: "unconfigured"};
    try {
        const response = await fetch(`${url}/rest/v1/web_ark_events`, {
            method: "POST",
            headers: getSupabaseHeaders(key, {"Content-Type": "application/json", Prefer: "return=minimal"}),
            body: JSON.stringify(row),
            cache: "no-store"
        });
        if (response.ok) return {recorded: true};
        const text = await response.text().catch(() => "");
        // (An open's `gpu` before landing migration 20261206120000: the open written without it, not lost. Before the
        // visitor columns' check below, which any PGRST204 would set off.)
        if ("gpu" in row && !gpuColumnMissing && /PGRST204/.test(text) && /'gpu'|"gpu"|\bgpu\b/.test(text)) {
            gpuColumnMissing = true;
            console.warn("[ark-measure] gpu column missing: apply landing migration 20261206120000");
            return recordArkMeasureEvent(report, context);
        }
        // PGRST204: a column the table does not have. Write the older row rather than lose the event.
        // (Not for `ark_world_data`: its own columns, `math` and `platform`, are missing before landing migration
        // 20261205120000, and only its rows fail then.)
        if (context && !visitorColumnsMissing && report.event !== "ark_world_data" && /PGRST204|visitor_id|"device"|"internal"/.test(text)) {
            visitorColumnsMissing = true;
            console.warn("[ark-measure] visitor columns missing: apply landing migration 20261126120000");
            return recordArkMeasureEvent(report);
        }
        if (/PGRST205|42P01/.test(text)) {
            if (!missingTableLogged) console.warn("[ark-measure] web_ark_events is missing: apply landing migration 20261110130000");
            missingTableLogged = true;
            return {recorded: false, reason: "missing_table"};
        }
        console.warn("[ark-measure] write failed", response.status, text.slice(0, 200));
        return {recorded: false, reason: "failed"};
    } catch (error) {
        console.warn("[ark-measure] write failed", error instanceof Error ? error.message.slice(0, 200) : "unknown");
        return {recorded: false, reason: "failed"};
    }
}
