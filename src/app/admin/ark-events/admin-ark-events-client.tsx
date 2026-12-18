"use client";

import {useCallback, useEffect, useMemo, useState} from "react";
import {
    AdminPage,
    Alert,
    Badge,
    Button,
    Card,
    CardContent,
    CardHeader,
    EmptyState,
    Field,
    ListSkeleton,
    PageHeader,
    RefreshButton,
    Section,
    Segmented,
    Stat,
    StatGrid,
    StatGridSkeleton,
    Table,
    TD,
    TH,
    fieldClass
} from "@/components/admin/ui";
import {
    ENV_SWITCHES,
    ENV_SWITCH_KEYS,
    type AdminState,
    type Calendar,
    type Episode,
    type EnvSwitchKey,
    type SwitchState,
    ARK_DAY_MINUTES,
    episodeSummary,
    episodeTitle
} from "@/lib/ark-events-admin";
import EnvForcePanel from "@/app/admin/ark-events/env-force-panel";

/**
 * The Ark's environment events: switches, a calendar of what has happened and is happening, and who changed what.
 *
 * Past and present only. The calendar and every number here come from the engine's own rows; the server never sends a planned end,
 * and this page has no countdown (owner decision 389: no look-ahead). Turning a switch ON asks for its name typed back and, for the
 * two harsh ones, a tick; the server then runs DECISIONS 507's one-transaction window. Turning OFF is one click and a confirm.
 */

type Payload = {
    ok: boolean;
    code?: string;
    error?: string;
    state?: AdminState;
    calendar?: Calendar;
    generatedAt?: string;
};

type Banner = {tone: "good" | "bad" | "warn"; text: string} | null;

type FamilyFilter = "all" | Episode["family"];

const FAMILY_LABEL: Record<Episode["family"], string> = {drought: "Drought", fire: "Wildfire", mast: "Mast and blooms", emergence: "Emergence"};

function utc(value: string | null | undefined): string {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : `${d.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

function ago(value: string | null | undefined, now = Date.now()): string {
    if (!value) return "";
    const t = new Date(value).getTime();
    if (!Number.isFinite(t)) return "";
    const minutes = Math.max(0, Math.round((now - t) / 60_000));
    if (minutes < 1) return "just now";
    if (minutes < 90) return `${minutes} min ago`;
    const hours = minutes / 60;
    if (hours < 48) return `${Math.round(hours)} h ago`;
    return `${Math.round(hours / 24)} days ago`;
}

function jsonText(value: unknown): string {
    return value === null || value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);
}

function SwitchCard({
    state,
    prerequisites,
    cooldownUntil,
    busy,
    onOff,
    onOn
}: {
    state: SwitchState;
    prerequisites: AdminState["prerequisites"];
    cooldownUntil: string | null;
    busy: boolean;
    onOff: (key: EnvSwitchKey) => Promise<void>;
    onOn: (key: EnvSwitchKey, confirm: string, acknowledge: boolean) => Promise<void>;
}) {
    const info = ENV_SWITCHES[state.key];
    const [panel, setPanel] = useState<"none" | "on" | "off">("none");
    const [typed, setTyped] = useState("");
    const [ack, setAck] = useState(false);
    const prerequisitesOk = prerequisites.vegetation && prerequisites.food_supply;
    const cooling = cooldownUntil != null && new Date(cooldownUntil).getTime() > Date.now();
    const canConfirmOn = typed.trim() === state.key && (!info.harsh || ack) && prerequisitesOk && !cooling && !busy;

    return (
        <Card>
            <CardHeader
                title={
                    <span className="flex flex-wrap items-center gap-2">
                        {info.label}
                        <Badge tone={state.on ? "good" : "neutral"}>{state.on ? "On" : "Off"}</Badge>
                        {info.harsh ? <Badge tone="warn">Harsh</Badge> : null}
                    </span>
                }
                description={info.blurb}
            />
            <CardContent className="space-y-3 text-xs leading-5 text-ink-300">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                    <div>
                        <dt className="text-[10px] font-black uppercase tracking-[.12em] text-ink-500">Switch key</dt>
                        <dd className="font-mono text-ink-200">{state.key}</dd>
                    </div>
                    <div>
                        <dt className="text-[10px] font-black uppercase tracking-[.12em] text-ink-500">Counts from</dt>
                        <dd className="text-ink-200">{state.fromDay != null ? `Ark day ${state.fromDay} (${state.key}_from_day)` : "not set"}</dd>
                    </div>
                    <div>
                        <dt className="text-[10px] font-black uppercase tracking-[.12em] text-ink-500">Needs</dt>
                        <dd className="flex flex-wrap gap-1.5">
                            <Badge tone={prerequisites.vegetation ? "good" : "bad"}>vegetation</Badge>
                            <Badge tone={prerequisites.food_supply ? "good" : "bad"}>food supply</Badge>
                        </dd>
                    </div>
                    <div>
                        <dt className="text-[10px] font-black uppercase tracking-[.12em] text-ink-500">Last changed</dt>
                        <dd className="text-ink-200">{state.updatedAt ? `${ago(state.updatedAt)} · ${utc(state.updatedAt)}` : "never"}</dd>
                    </div>
                </dl>

                {!state.installed ? (
                    <Alert tone="warn" title="Not installed">
                        This switch&apos;s migration is not applied, so there is nothing to turn on.
                    </Alert>
                ) : null}

                {state.installed && panel === "none" ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        {state.on ? (
                            <Button variant="danger" size="sm" disabled={busy} onClick={() => setPanel("off")}>
                                Turn off
                            </Button>
                        ) : (
                            <Button variant="outline" size="sm" disabled={busy || !prerequisitesOk} onClick={() => setPanel("on")}>
                                Turn on…
                            </Button>
                        )}
                        <span className="text-[11px] text-ink-500">
                            {state.on ? "Off is always allowed. It takes effect on the next tick (every 10 minutes)." : "Off now: the engine writes nothing of this kind."}
                        </span>
                    </div>
                ) : null}

                {panel === "off" ? (
                    <div className="space-y-2 border border-red-400/30 bg-red-500/5 p-3">
                        <p className="text-xs text-red-100">
                            Turn <span className="font-mono">{state.key}</span> off? A running episode stops being simulated; nothing already written is undone.
                        </p>
                        <div className="flex gap-2">
                            <Button
                                variant="danger"
                                size="sm"
                                loading={busy}
                                onClick={async () => {
                                    await onOff(state.key);
                                    setPanel("none");
                                }}
                            >
                                Yes, turn off
                            </Button>
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setPanel("none")}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                ) : null}

                {panel === "on" ? (
                    <div className="space-y-3 border border-line-300 bg-canvas-900 p-3">
                        <p className="text-xs leading-5 text-ink-300">
                            This sets <span className="font-mono">{state.key}_from_day</span> to the next whole Ark day, turns <span className="font-mono">{state.key}</span> on, and (while the
                            freeze is active) does it as one audited transaction: anti_staging off, the key on, anti_staging back (decision 507). Episodes that began earlier are skipped.
                        </p>
                        {cooling ? (
                            <Alert tone="warn" title="Wait">
                                Another engine switch was turned on in the last 30 minutes. Switch-ons are one per window, with two clean ticks between: try again after {utc(cooldownUntil)}.
                            </Alert>
                        ) : null}
                        <Field label={`Type ${state.key} to confirm`}>
                            <input
                                className={fieldClass}
                                value={typed}
                                onChange={(event) => setTyped(event.target.value)}
                                placeholder={state.key}
                                autoComplete="off"
                                spellCheck={false}
                                aria-label={`Type ${state.key} to confirm`}
                            />
                        </Field>
                        {info.harsh ? (
                            <label className="flex items-start gap-2 text-xs leading-5 text-amber-100">
                                <input type="checkbox" className="mt-1" checked={ack} onChange={(event) => setAck(event.target.checked)} />
                                <span>I understand this can starve or burn wild animals (animals with a card always get away).</span>
                            </label>
                        ) : null}
                        <div className="flex gap-2">
                            <Button
                                variant="primary"
                                size="sm"
                                disabled={!canConfirmOn}
                                loading={busy}
                                onClick={async () => {
                                    await onOn(state.key, typed.trim(), ack);
                                    setPanel("none");
                                    setTyped("");
                                    setAck(false);
                                }}
                            >
                                Turn {info.label.toLowerCase()} on
                            </Button>
                            <Button
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                    setPanel("none");
                                    setTyped("");
                                    setAck(false);
                                }}
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                ) : null}
            </CardContent>
        </Card>
    );
}

function EpisodeRows({events, day, showEnd}: {events: Episode[]; day: number; showEnd: boolean}) {
    return (
        <Table minWidth={760}>
            <thead>
                <tr>
                    <TH>What</TH>
                    <TH>Began</TH>
                    {showEnd ? <TH>Ended</TH> : null}
                    <TH>{showEnd ? "How it went" : "So far"}</TH>
                </tr>
            </thead>
            <tbody>
                {events.map((e) => (
                    <tr key={e.id}>
                        <TD>
                            <span className="font-black text-white">{episodeTitle(e)}</span>
                            <span className="mt-0.5 block text-[11px] text-ink-500">{FAMILY_LABEL[e.family]}</span>
                        </TD>
                        <TD>
                            Ark day {Math.floor(e.beganDay)}
                            <span className="block text-[11px] text-ink-500">{e.beganAt ? `${ago(e.beganAt)} · ${utc(e.beganAt)}` : ""}</span>
                        </TD>
                        {showEnd ? (
                            <TD>
                                {e.endedDay != null ? `Ark day ${Math.floor(e.endedDay)}` : "—"}
                                <span className="block text-[11px] text-ink-500">{e.endedAt ? utc(e.endedAt) : ""}</span>
                            </TD>
                        ) : null}
                        <TD>{episodeSummary(e, day)}</TD>
                    </tr>
                ))}
            </tbody>
        </Table>
    );
}

export default function AdminArkEventsClient() {
    const [payload, setPayload] = useState<Payload | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<EnvSwitchKey | "all" | null>(null);
    const [banner, setBanner] = useState<Banner>(null);
    const [filter, setFilter] = useState<FamilyFilter>("all");

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const response = await fetch("/api/admin/ark-events", {cache: "no-store"});
            const body = (await response.json().catch(() => ({ok: false, error: "The page could not read the answer"}))) as Payload;
            setPayload(response.ok ? body : {...body, ok: false, error: body.error || `Request failed (${response.status})`});
        } catch {
            setPayload({ok: false, error: "Request failed"});
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    async function send(body: Record<string, unknown>): Promise<{ok: boolean; message: string}> {
        try {
            const response = await fetch("/api/admin/ark-events", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
            const answer = await response.json().catch(() => ({}));
            if (response.ok && answer.ok) return {ok: true, message: answer.changed === false ? "Nothing to change." : "Done."};
            return {ok: false, message: String(answer.error || answer.message || `Refused (${response.status})`)};
        } catch {
            return {ok: false, message: "Request failed"};
        }
    }

    async function turnOff(key: EnvSwitchKey) {
        setBusy(key);
        const result = await send({key, on: false});
        setBanner({tone: result.ok ? "good" : "bad", text: result.ok ? `${ENV_SWITCHES[key].label} is off.` : result.message});
        setBusy(null);
        await load();
    }

    async function turnOn(key: EnvSwitchKey, confirm: string, acknowledge: boolean) {
        setBusy(key);
        const result = await send({key, on: true, confirm, acknowledge});
        setBanner({tone: result.ok ? "good" : "bad", text: result.ok ? `${ENV_SWITCHES[key].label} is on: it counts from the next whole Ark day.` : result.message});
        setBusy(null);
        await load();
    }

    async function turnAllOff() {
        const keys = (payload?.state?.switches ?? []).filter((s) => s.on).map((s) => s.key);
        if (!keys.length) return;
        if (!window.confirm(`Turn off ${keys.join(", ")}?`)) return;
        setBusy("all");
        const failed: string[] = [];
        for (const key of keys) {
            const result = await send({key, on: false});
            if (!result.ok) failed.push(`${key}: ${result.message}`);
        }
        setBanner(failed.length ? {tone: "bad", text: failed.join(" · ")} : {tone: "good", text: "Every environment switch is off."});
        setBusy(null);
        await load();
    }

    const state = payload?.ok ? payload.state : undefined;
    const calendar = payload?.ok ? payload.calendar : undefined;
    const day = calendar?.day ?? state?.day ?? 0;

    const filtered = useMemo(() => (calendar?.events ?? []).filter((e) => filter === "all" || e.family === filter), [calendar, filter]);
    const current = filtered.filter((e) => e.status === "current");
    const past = filtered.filter((e) => e.status === "past");
    const counts = useMemo(() => {
        const c: Record<string, number> = {all: calendar?.events.length ?? 0};
        for (const e of calendar?.events ?? []) c[e.family] = (c[e.family] ?? 0) + 1;
        return c;
    }, [calendar]);
    const switchesOn = state ? state.switches.filter((s) => s.on).length : 0;

    return (
        <AdminPage>
            <PageHeader
                eyebrow="Operations"
                title="Ark events"
                description="The Ark's weather and seasons: the four environment switches, and what has happened and is happening. Past and present only: nothing on this page looks ahead."
                meta={payload?.generatedAt ? `Updated ${ago(payload.generatedAt)}` : undefined}
                actions={
                    <>
                        {switchesOn > 0 ? (
                            <Button variant="danger" size="sm" loading={busy === "all"} onClick={() => void turnAllOff()}>
                                Turn all off
                            </Button>
                        ) : null}
                        <RefreshButton loading={loading} onClick={() => void load()} />
                    </>
                }
            />

            {banner ? (
                <Alert className="mt-4" tone={banner.tone} action={<Button variant="ghost" size="sm" onClick={() => setBanner(null)}>Dismiss</Button>}>
                    {banner.text}
                </Alert>
            ) : null}

            {payload && !payload.ok ? (
                payload.code === "not_installed" ? (
                    <EmptyState
                        className="mt-6"
                        title="The Ark events database pieces are not applied yet"
                        description="Apply 20270208100000 (calendar) and 20270208110000 (switch) from the AnimalDex app repo with db-migrate.sh, then refresh."
                        action={<RefreshButton loading={loading} onClick={() => void load()} />}
                    />
                ) : (
                    <Alert className="mt-6" tone="bad" title="Could not load">
                        {payload.error || "Unknown error"}
                    </Alert>
                )
            ) : null}

            <EnvForcePanel />

            {loading && !payload ? (
                <div className="mt-6 space-y-6">
                    <StatGridSkeleton count={4} />
                    <ListSkeleton rows={4} />
                </div>
            ) : null}

            {state ? (
                <>
                    <StatGrid className="mt-6">
                        <Stat label="Ark day" value={Math.floor(state.day)} hint={`${state.voyage} voyage · 1 Ark day is about ${Math.round(ARK_DAY_MINUTES)} minutes`} />
                        <Stat
                            label="Crises open"
                            value={state.crisesOpen}
                            tone={state.crisisOpen ? "warn" : "good"}
                            hint={state.antiStaging ? (state.crisisOpen ? "freeze active: switch-ons use the audited window" : "freeze armed, no crisis open") : "freeze off"}
                        />
                        <Stat label="Switches on" value={`${switchesOn} of ${ENV_SWITCH_KEYS.length}`} tone={switchesOn ? "good" : undefined} hint="drought, wildfire, mast, emergence" />
                        <Stat label="Public read" value={state.publicRead ? "On" : "Off"} hint="what's happening now, for the apps (ark_events)" tone={state.publicRead ? "good" : undefined} />
                    </StatGrid>

                    {state.cooldownUntil && new Date(state.cooldownUntil).getTime() > Date.now() ? (
                        <Alert className="mt-4" tone="warn" title="One engine switch-on at a time">
                            An engine switch was turned on in the last 30 minutes. The next switch-on can go after {utc(state.cooldownUntil)} (two clean ticks between). Turning off is never held up.
                        </Alert>
                    ) : null}

                    <Section title="Switches" description="Every switch starts off. On means the engine draws these events at real rates from the next whole Ark day; it never starts one that began before.">
                        <div className="grid gap-4 lg:grid-cols-2">
                            {state.switches.map((s) => (
                                <SwitchCard
                                    key={s.key}
                                    state={s}
                                    prerequisites={state.prerequisites}
                                    cooldownUntil={state.cooldownUntil}
                                    busy={busy === s.key || busy === "all"}
                                    onOff={turnOff}
                                    onOn={turnOn}
                                />
                            ))}
                        </div>
                    </Section>

                    <Section
                        title="Calendar"
                        description="From the engine's event rows: what is going on now, and what has already happened. There is no future in this list, and no end date for anything still going."
                        action={
                            <Segmented<FamilyFilter>
                                label="Filter by kind"
                                value={filter}
                                onChange={setFilter}
                                options={[
                                    {value: "all", label: "All", count: counts.all},
                                    {value: "drought", label: "Drought", count: counts.drought ?? 0},
                                    {value: "fire", label: "Fire", count: counts.fire ?? 0},
                                    {value: "mast", label: "Mast", count: counts.mast ?? 0},
                                    {value: "emergence", label: "Emergence", count: counts.emergence ?? 0}
                                ]}
                            />
                        }
                    >
                        <div className="space-y-4">
                            <Card>
                                <CardHeader title="Under way now" description={current.length ? `${current.length} going on at Ark day ${Math.floor(day)}` : undefined} />
                                {current.length ? (
                                    <EpisodeRows events={current} day={day} showEnd={false} />
                                ) : (
                                    <CardContent>
                                        <p className="text-xs text-ink-400">Nothing environmental is going on right now{switchesOn === 0 ? " (every switch is off)" : ""}.</p>
                                    </CardContent>
                                )}
                            </Card>
                            <Card>
                                <CardHeader title="Past" description={past.length ? `${past.length} over, newest first` : undefined} />
                                {past.length ? (
                                    <EpisodeRows events={past} day={day} showEnd />
                                ) : (
                                    <CardContent>
                                        <p className="text-xs text-ink-400">No environment event has finished yet.</p>
                                    </CardContent>
                                )}
                            </Card>
                        </div>
                    </Section>

                    <Section title="Changes" description="Every switch change, with who asked. The audit rows are the database's own (voyage_config_audit); a switch-on shows the window: anti_staging off, from_day, the key on, anti_staging back.">
                        <Card>
                            {state.recent.length ? (
                                <Table minWidth={720}>
                                    <thead>
                                        <tr>
                                            <TH>When</TH>
                                            <TH>Key</TH>
                                            <TH>Change</TH>
                                            <TH>By</TH>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {state.recent.map((r, index) => (
                                            <tr key={`${r.txid}-${r.key}-${index}`}>
                                                <TD>
                                                    {ago(r.at)}
                                                    <span className="block text-[11px] text-ink-500">{utc(r.at)}</span>
                                                </TD>
                                                <TD>
                                                    <span className="font-mono text-ink-100">{r.key}</span>
                                                </TD>
                                                <TD>
                                                    {r.op.toLowerCase()}: {jsonText(r.old)} → {jsonText(r.new)}
                                                </TD>
                                                <TD>{r.by || "database login"}</TD>
                                            </tr>
                                        ))}
                                    </tbody>
                                </Table>
                            ) : (
                                <CardContent>
                                    <p className="text-xs text-ink-400">No change to these switches yet.</p>
                                </CardContent>
                            )}
                        </Card>
                    </Section>
                </>
            ) : null}
        </AdminPage>
    );
}
