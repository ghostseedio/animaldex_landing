/**
 * The byte meter (decisions 531 and 532; contract §6.5): ark-control counts its own live-play bytes, priced at GCP's
 * Premium-tier internet egress from Seoul ($0.19 per GiB, decision 132), against the month's $25: about 131.6 GiB. Past
 * it, new watcher sockets are refused (server.mts) while controllers keep working. The month is the calendar month in
 * UTC, so the count starts again on the 1st.
 *
 * Each frame is priced as its payload plus `FRAME_OVERHEAD_BYTES` (66: the WebSocket, TLS and TCP/IP framing; the same
 * cost model as the room's counters). The count is kept in a small JSON file (`ARK_CONTROL_METER_FILE`) so a restart or
 * a deploy does not start the month again; without one it is kept in memory only. Only a missing file means "nothing
 * counted yet": a file that can't be read or isn't the meter's sets `loadError`, the meter never writes over it, and
 * production refuses to start (server.mts) rather than begin the month again from 0.
 */

import {mkdirSync, readFileSync, renameSync, writeFileSync} from "node:fs";
import {dirname} from "node:path";

export const USD_PER_GIB = 0.19;
export const CAP_USD = 25;
const GIB = 1024 ** 3;

export type MeterOptions = {
    capUsd?: number;
    usdPerGib?: number;
    /** Where the month's count is kept (null: memory only). */
    file?: string | null;
    now?: () => number;
    log?: (line: string) => void;
};

/** The calendar month (UTC) of a moment, as `YYYY-MM`. */
export function monthOf(ms: number): string {
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export class EgressMeter {
    readonly capUsd: number;
    readonly usdPerGib: number;
    private month: string;
    private count = 0;
    private readonly now: () => number;
    private savedCount = -1;
    private warned = false;
    /** Why the kept count could not be read (anything but a missing file), or null. The meter then never saves. */
    loadError: string | null = null;

    constructor(private readonly o: MeterOptions = {}) {
        this.capUsd = o.capUsd ?? CAP_USD;
        this.usdPerGib = o.usdPerGib ?? USD_PER_GIB;
        this.now = o.now ?? Date.now;
        this.month = monthOf(this.now());
        this.load();
    }

    /** The cap in bytes. */
    capBytes(): number {
        return (this.capUsd / this.usdPerGib) * GIB;
    }

    private roll(): void {
        const month = monthOf(this.now());
        if (month === this.month) return;
        this.o.log?.(`meter: ${this.month} ended at ${(this.count / GIB).toFixed(3)} GiB; ${month} starts at 0`);
        this.month = month;
        this.count = 0;
    }

    add(bytes: number): void {
        if (!(bytes > 0)) return;
        this.roll();
        this.count += bytes;
    }

    bytes(): number {
        this.roll();
        return this.count;
    }

    usd(): number {
        return (this.bytes() / GIB) * this.usdPerGib;
    }

    /** Past the month's cap: new watcher sockets are refused. */
    over(): boolean {
        return this.bytes() >= this.capBytes();
    }

    state(): {month: string; bytes: number; gib: number; usd: number; capUsd: number; over: boolean} {
        const bytes = this.bytes();
        return {month: this.month, bytes, gib: Math.round((bytes / GIB) * 1000) / 1000, usd: Math.round(this.usd() * 100) / 100, capUsd: this.capUsd, over: this.over()};
    }

    private load(): void {
        const file = this.o.file;
        if (!file) return;
        let text: string;
        try {
            text = readFileSync(file, "utf8");
        } catch (error) {
            // (No file yet: nothing counted this month. Anything else, unreadable, is an error.)
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
            return this.failLoad(`cannot read ${file}: ${(error as NodeJS.ErrnoException).code ?? "error"}`);
        }
        let saved: unknown;
        try {
            saved = JSON.parse(text);
        } catch {
            return this.failLoad(`${file} is not JSON`);
        }
        const s = saved as {month?: unknown; bytes?: unknown} | null;
        if (typeof s !== "object" || s === null || typeof s.month !== "string" || typeof s.bytes !== "number" || !Number.isFinite(s.bytes) || s.bytes < 0) {
            return this.failLoad(`${file} is not the meter's ({month, bytes})`);
        }
        if (s.month === this.month) {
            this.count = s.bytes;
            this.savedCount = s.bytes;
        }
    }

    private failLoad(why: string): void {
        this.loadError = why;
        this.o.log?.(`meter: ${why}; it is left as it is`);
    }

    /**
     * Whether the count can be kept (a write now). Production refuses to start without it (a restart must not reset the
     * month), and when the kept count could not be read (the write would replace it with 0).
     */
    canKeep(): boolean {
        if (!this.o.file || this.loadError) return false;
        this.savedCount = -1;
        this.save();
        return this.savedCount === this.bytes();
    }

    /** Keep the month's count (atomically: a temporary file, then a rename). Quiet when nothing changed. */
    save(): void {
        const file = this.o.file;
        if (!file || this.loadError) return;
        const bytes = this.bytes();
        if (bytes === this.savedCount) return;
        try {
            mkdirSync(dirname(file), {recursive: true});
            const tmp = `${file}.tmp`;
            writeFileSync(tmp, JSON.stringify({month: this.month, bytes}));
            renameSync(tmp, file);
            this.savedCount = bytes;
            this.warned = false;
        } catch (error) {
            if (!this.warned) this.o.log?.(`meter: cannot keep the count in ${file}: ${(error as NodeJS.ErrnoException).code ?? "error"} (kept in memory)`);
            this.warned = true;
        }
    }
}
