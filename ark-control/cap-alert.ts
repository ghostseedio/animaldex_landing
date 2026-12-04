/**
 * The owner's warning before the live-watching cap (owner 12-04, GROWTH item 6): once a month, when the month's
 * live-play bytes pass `ALERT_SHARE` (80%: $20 of the $25 cap, `meter.ts`), one notification to the owner through the
 * project's own admin path: Supabase's `send-admin-notification` function, which writes a `user_notifications` row (the
 * app's inbox) and pushes it to the owner's devices (APNs, FCM). Nothing about any viewer is in it.
 *
 * Off unless all four are set in ark-control's env file (never the repository):
 *   ARK_CONTROL_ALERT_SUPABASE_URL   the project URL (https://<ref>.supabase.co)
 *   ARK_CONTROL_ALERT_KEY            the project's publishable (anon) key: the functions gateway asks for one
 *   ARK_CONTROL_ALERT_TOKEN          the admin notification token (the web's ADMIN_NOTIFICATION_TOKEN)
 *   ARK_CONTROL_ALERT_USER           the owner's account id
 *
 * Once a month: the month alerted is kept beside the meter's count (`<meter file>.alert.json`), so a restart or a
 * deploy does not send it again; without a meter file, in memory only. A failed send is tried again on the next
 * check (each minute), at most `MAX_TRIES` times a month, and logged; the token is never logged.
 */

import {readFileSync, renameSync, writeFileSync} from "node:fs";

export const ALERT_SHARE = 0.8;
const MAX_TRIES = 10;

export type CapAlertConfig = {supabaseUrl: string; key: string; token: string; userId: string};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The alert's settings from the env, null when off; `problem` when set but wrong (said at startup). */
export function capAlertConfig(env: Readonly<Record<string, string | undefined>>): {config: CapAlertConfig | null; problem: string | null} {
    const supabaseUrl = (env.ARK_CONTROL_ALERT_SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const key = (env.ARK_CONTROL_ALERT_KEY || "").trim();
    const token = (env.ARK_CONTROL_ALERT_TOKEN || "").trim();
    const userId = (env.ARK_CONTROL_ALERT_USER || "").trim();
    if (!supabaseUrl && !key && !token && !userId) return {config: null, problem: null};
    if (!supabaseUrl || !key || !token || !userId) return {config: null, problem: "the cap alert needs all of ARK_CONTROL_ALERT_SUPABASE_URL, _KEY, _TOKEN and _USER: it is off"};
    if (!/^https:\/\//.test(supabaseUrl)) return {config: null, problem: "ARK_CONTROL_ALERT_SUPABASE_URL must be https: the cap alert is off"};
    if (!UUID.test(userId)) return {config: null, problem: "ARK_CONTROL_ALERT_USER is not an account id: the cap alert is off"};
    return {config: {supabaseUrl, key, token, userId}, problem: null};
}

export type MeterReading = {month: string; usd: number; capUsd: number};

/** The words: what was used, of what, and what happens at the cap. */
export function capAlertMessage(reading: MeterReading): {title: string; body: string} {
    const pct = Math.round((reading.usd / reading.capUsd) * 100);
    return {
        title: `Ark live data at ${pct}% of the month's cap`,
        body: `Live watching has used $${reading.usd.toFixed(2)} of the $${reading.capUsd.toFixed(0)} data cap for ${reading.month}. At the cap, new watchers are turned away until the 1st (steering keeps working). Raise ARK_CONTROL_EGRESS_CAP_USD to allow more.`
    };
}

export type Send = (config: CapAlertConfig, message: {title: string; body: string}, dryRun: boolean) => Promise<{ok: boolean; status: number; detail: string}>;

/** One notification through `send-admin-notification` (mode user). */
export const sendCapAlert: Send = async (config, message, dryRun) => {
    try {
        const response = await fetch(`${config.supabaseUrl}/functions/v1/send-admin-notification`, {
            method: "POST",
            headers: {"Content-Type": "application/json", apikey: config.key, Authorization: `Bearer ${config.key}`, "x-admin-token": config.token},
            body: JSON.stringify({mode: "user", user_id: config.userId, title: message.title, body: message.body, dry_run: dryRun})
        });
        const text = await response.text().catch(() => "");
        return {ok: response.ok, status: response.status, detail: text.slice(0, 300)};
    } catch (error) {
        return {ok: false, status: 0, detail: error instanceof Error ? error.message.slice(0, 200) : "fetch failed"};
    }
};

type Kept = {month: string; tries: number; sent: boolean};

export class CapAlert {
    private kept: Kept | null = null;
    private busy = false;

    constructor(private readonly o: {config: CapAlertConfig | null; file: string | null; send?: Send; log?: (line: string) => void}) {
        this.load();
    }

    private load(): void {
        if (!this.o.file) return;
        try {
            const raw = JSON.parse(readFileSync(this.o.file, "utf8")) as Partial<Kept>;
            if (typeof raw.month === "string") this.kept = {month: raw.month, tries: Number(raw.tries) || 0, sent: raw.sent === true};
        } catch {
            // (No file yet, or not ours: nothing alerted this month as far as we know.)
        }
    }

    private save(): void {
        if (!this.o.file || !this.kept) return;
        try {
            const tmp = `${this.o.file}.tmp`;
            writeFileSync(tmp, JSON.stringify(this.kept));
            renameSync(tmp, this.o.file);
        } catch (error) {
            this.o.log?.(`cap alert: cannot keep its state in ${this.o.file}: ${(error as NodeJS.ErrnoException).code ?? "error"}`);
        }
    }

    /** Whether a reading calls for the alert now (past the share, not yet sent this month, tries left). */
    due(reading: MeterReading): boolean {
        if (!this.o.config || reading.capUsd <= 0) return false;
        if (reading.usd < reading.capUsd * ALERT_SHARE) return false;
        const kept = this.kept?.month === reading.month ? this.kept : null;
        return !kept || (!kept.sent && kept.tries < MAX_TRIES);
    }

    /** Check a reading; sends at most once a month. Resolves to whether it sent now. */
    async check(reading: MeterReading): Promise<boolean> {
        if (this.busy || !this.due(reading)) return false;
        this.busy = true;
        try {
            const kept: Kept = this.kept?.month === reading.month ? this.kept : {month: reading.month, tries: 0, sent: false};
            kept.tries += 1;
            const result = await (this.o.send ?? sendCapAlert)(this.o.config!, capAlertMessage(reading), false);
            kept.sent = result.ok;
            this.kept = kept;
            this.save();
            this.o.log?.(result.ok ? `cap alert: sent for ${reading.month} at $${reading.usd.toFixed(2)} of $${reading.capUsd}` : `cap alert: send failed (${result.status}: ${result.detail}); try ${kept.tries} of ${MAX_TRIES}`);
            return result.ok;
        } finally {
            this.busy = false;
        }
    }
}
