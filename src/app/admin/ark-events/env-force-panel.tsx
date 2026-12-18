"use client";

import {useCallback, useEffect, useMemo, useState} from "react";
import {
    Alert,
    Badge,
    Button,
    Card,
    CardContent,
    CardHeader,
    EmptyState,
    Field,
    ListSkeleton,
    RefreshButton,
    Section,
    Segmented,
    Stat,
    StatGrid,
    Table,
    TD,
    TH,
    fieldClass
} from "@/components/admin/ui";
import {
    ENV_FORCE_DEFAULT_VARIANT,
    ENV_FORCE_ENDABLE,
    ENV_FORCE_KINDS,
    ENV_FORCE_KIND_INFO,
    ENV_FORCE_SWITCH_KEY,
    ENV_FORCE_VARIANTS,
    ENV_FORCE_ZONES,
    type EnvForceKind,
    type EnvForceState,
    type EnvForceStatus,
    type EnvForceTrigger,
    envForceConfirmText,
    envForceZoneLabel,
    isEnvForceKind
} from "@/lib/ark-env-force-admin";

/**
 * "Trigger now (testers)": force one environment event in one wild zone, then watch it on /ark.
 *
 * Testers only (the database keeps the list). The shared admin password sees the panel but can only use the kill. Past and present
 * only: this panel shows live / ended / killed / over, who asked and when it was asked, and never a countdown, a start or an end
 * (owner rule: no look-ahead). The rules live in src/lib/ark-env-force-admin.ts (tested); the database is the authority on caps.
 */

type Payload = {
    ok: boolean;
    code?: string;
    error?: string;
    actorKind?: "named_email" | "shared_password" | "none";
} & Partial<EnvForceState>;

type Banner = {tone: "good" | "bad" | "warn"; text: string} | null;

const ENDPOINT = "/api/admin/ark-events/force";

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

/** A log row's time: a real timestamp, or an Ark day that has already come. */
function logWhen(at: string | null): {main: string; sub: string} {
    if (!at) return {main: "—", sub: ""};
    if (/^\d+(\.\d+)?$/.test(at)) return {main: `Ark day ${Math.floor(Number(at))}`, sub: ""};
    return {main: ago(at), sub: utc(at)};
}

function eventTitle(kind: string, zone: string | null, variant: string | null): string {
    const label = isEnvForceKind(kind) ? ENV_FORCE_KIND_INFO[kind].label : kind || "Event";
    return `${label}${variant ? ` (${variant})` : ""} · ${envForceZoneLabel(zone)}`;
}

const STATUS_TONE: Record<EnvForceStatus, "good" | "neutral" | "warn" | "bad"> = {live: "good", ended: "neutral", killed: "bad", over: "neutral"};

export default function EnvForcePanel() {
    const [payload, setPayload] = useState<Payload | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<string | null>(null);
    const [banner, setBanner] = useState<Banner>(null);

    const [kind, setKind] = useState<EnvForceKind>("wildfire");
    const [zone, setZone] = useState("grassland");
    const [variant, setVariant] = useState<string>(ENV_FORCE_DEFAULT_VARIANT);
    const [typed, setTyped] = useState("");
    const [typedOn, setTypedOn] = useState("");

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const response = await fetch(ENDPOINT, {cache: "no-store"});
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

    async function send(body: Record<string, unknown>): Promise<{ok: boolean; message: string; answer: Record<string, unknown>}> {
        try {
            const response = await fetch(ENDPOINT, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
            const answer = (await response.json().catch(() => ({}))) as Record<string, unknown>;
            if (response.ok && answer.ok) return {ok: true, message: "Done.", answer};
            return {ok: false, message: String(answer.error || answer.message || `Refused (${response.status})`), answer};
        } catch {
            return {ok: false, message: "Request failed", answer: {}};
        }
    }

    const ready = payload?.ok === true;
    const state = ready ? (payload as Payload & EnvForceState) : null;
    const named = payload?.actorKind === "named_email";

    // The database's own lists win; the constants cover a database that does not send them.
    const kindState = state?.kinds.find((k) => k.kind === kind);
    const zones = useMemo(() => (kindState?.zones.length ? kindState.zones : [...ENV_FORCE_ZONES[kind]]), [kindState, kind]);
    const zoneValue = zones.includes(zone) ? zone : (zones[0] ?? "");
    const variants = kindState?.variants?.length ? kindState.variants : [...ENV_FORCE_VARIANTS];
    const variantValue = variants.includes(variant) ? variant : variants.includes(ENV_FORCE_DEFAULT_VARIANT) ? ENV_FORCE_DEFAULT_VARIANT : (variants[0] ?? "");
    const required = envForceConfirmText(kind, zoneValue);
    const missingPrerequisites = state ? ([!state.prerequisites.vegetation ? "vegetation" : null, !state.prerequisites.food_supply ? "food supply" : null].filter(Boolean) as string[]) : [];

    /** Why the Trigger button is off, in the order an operator would fix it. null means it is on. */
    const blocked: string | null = !state
        ? "Loading."
        : !named
          ? "The shared admin password cannot trigger. Sign in with your named admin account."
          : !state.on
            ? "Turn the tester switch on first."
            : !state.tester
              ? "You are not on the tester list."
              : kindState?.live
                ? `A forced ${kind} is already live (1 live per kind).${kindState.endable || ENV_FORCE_ENDABLE[kind] ? " End it first." : " It ends by itself."}`
                : state.caps.left <= 0
                  ? `The daily cap is reached (${state.caps.perDay} a day).`
                  : typed.trim() !== required
                    ? `Type "${required}" to enable the button.`
                    : null;

    async function trigger() {
        if (blocked) return;
        setBusy("trigger");
        const result = await send({action: "trigger", kind, zone: zoneValue, ...(kind === "drought" ? {variant: variantValue} : {}), confirm: required});
        setBanner(
            result.ok
                ? {tone: "good", text: `${ENV_FORCE_KIND_INFO[kind].label} requested in ${envForceZoneLabel(zoneValue)}. Open /ark and watch; the engine picks it up on its own schedule.`}
                : {tone: "bad", text: result.message}
        );
        if (result.ok) setTyped("");
        setBusy(null);
        await load();
    }

    async function end(id: number) {
        setBusy(`end-${id}`);
        const result = await send({action: "end", id});
        setBanner({tone: result.ok ? "good" : "bad", text: result.ok ? "Ended." : result.message});
        setBusy(null);
        await load();
    }

    async function switchOn() {
        setBusy("on");
        const result = await send({action: "switch", on: true, confirm: typedOn.trim()});
        setBanner({tone: result.ok ? "good" : "bad", text: result.ok ? "The tester switch is on." : result.message});
        if (result.ok) setTypedOn("");
        setBusy(null);
        await load();
    }

    async function kill() {
        if (!window.confirm("Kill: turn the tester switch off and end every forced event that can be ended?")) return;
        setBusy("kill");
        const result = await send({action: "switch", on: false});
        const killed = Number(result.answer.killed);
        setBanner(
            result.ok
                ? {tone: "good", text: `Killed: the tester switch is off${Number.isFinite(killed) && killed > 0 ? ` and ${killed} forced event${killed === 1 ? "" : "s"} ended` : ""}${result.answer.via === "direct" ? " (switched off directly)" : ""}.`}
                : {tone: "bad", text: result.message}
        );
        setBusy(null);
        await load();
    }

    const triggers: EnvForceTrigger[] = state?.triggers ?? [];

    return (
        <Section
            title="Trigger now (testers)"
            description="Force one environment event in one wild zone and watch it on /ark. Testers only; every trigger is logged with who asked. Past and present only: no countdown, no start or end time."
            action={
                <span className="flex flex-wrap items-center gap-2">
                    <a className="text-xs font-black text-primary-300 underline underline-offset-2" href="/ark" target="_blank" rel="noreferrer">
                        Open /ark
                    </a>
                    <RefreshButton loading={loading} onClick={() => void load()} />
                </span>
            }
        >
            <div className="space-y-4">
                {banner ? (
                    <Alert tone={banner.tone} action={<Button variant="ghost" size="sm" onClick={() => setBanner(null)}>Dismiss</Button>}>
                        {banner.text}
                    </Alert>
                ) : null}

                {loading && !payload ? <ListSkeleton rows={3} /> : null}

                {payload && !payload.ok ? (
                    payload.code === "not_installed" ? (
                        <EmptyState
                            title="The tester trigger is not installed yet"
                            description={payload.error || "Apply migration 20270211100000 (ark_env_force) from the AnimalDex app repo with db-migrate.sh, then refresh."}
                            action={<RefreshButton loading={loading} onClick={() => void load()} />}
                        />
                    ) : (
                        <Alert tone="bad" title="Could not load">
                            {payload.error || "Unknown error"}
                        </Alert>
                    )
                ) : null}

                {state ? (
                    <>
                        <StatGrid>
                            <Stat label="Tester switch" value={state.on ? "On" : "Off"} tone={state.on ? "good" : undefined} hint="env_force: off means no forced event can start" />
                            <Stat label="You" value={state.tester ? "Tester" : "Not a tester"} tone={state.tester ? "good" : "warn"} hint={named ? "signed in with your named admin account" : "shared admin password: kill switch only"} />
                            <Stat
                                label="Today"
                                value={`${state.caps.left} left`}
                                tone={state.caps.left > 0 ? undefined : "warn"}
                                hint={`${state.caps.perKindLive} live per kind · ${state.caps.perDay} a day · ${state.caps.left} left today`}
                            />
                            <Stat label="/ark draws it" value={state.webFlag ? "Yes" : "No"} tone={state.webFlag ? "good" : "warn"} hint="the ark_environment web flag" />
                        </StatGrid>

                        {!state.webFlag ? (
                            <Alert tone="warn" title="/ark is not showing environment events">
                                /ark will not draw it until the ark_environment web flag is on. The event still happens in the engine.
                            </Alert>
                        ) : null}
                        {missingPrerequisites.length ? (
                            <Alert tone="warn" title="Prerequisites are off">
                                {missingPrerequisites.join(" and ")} {missingPrerequisites.length === 1 ? "is" : "are"} off, and the environment events need them. The database will refuse a trigger until they are on.
                            </Alert>
                        ) : null}
                        {!named ? (
                            <Alert tone="info" title="Shared admin password">
                                You can look at everything here and use the kill switch. Triggering, ending and turning the switch on need your named admin account.
                            </Alert>
                        ) : null}

                        <Card>
                            <CardHeader
                                title={
                                    <span className="flex flex-wrap items-center gap-2">
                                        Tester switch
                                        <Badge tone={state.on ? "good" : "neutral"}>{state.on ? "On" : "Off"}</Badge>
                                    </span>
                                }
                                description="Off by default. The kill is always available and ends every forced event it can, even with the shared password."
                            />
                            <CardContent className="space-y-3">
                                {!state.on ? (
                                    <div className="grid gap-3 sm:grid-cols-[minmax(0,16rem)_auto] sm:items-end">
                                        <Field label={`Type ${ENV_FORCE_SWITCH_KEY} to turn it on`}>
                                            <input
                                                className={fieldClass}
                                                value={typedOn}
                                                onChange={(event) => setTypedOn(event.target.value)}
                                                placeholder={ENV_FORCE_SWITCH_KEY}
                                                autoComplete="off"
                                                spellCheck={false}
                                                disabled={!named}
                                                aria-label={`Type ${ENV_FORCE_SWITCH_KEY} to turn it on`}
                                            />
                                        </Field>
                                        <Button variant="primary" size="sm" disabled={!named || typedOn.trim() !== ENV_FORCE_SWITCH_KEY || busy !== null} loading={busy === "on"} onClick={() => void switchOn()}>
                                            Turn the tester switch on
                                        </Button>
                                    </div>
                                ) : null}
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button variant="danger" size="sm" loading={busy === "kill"} onClick={() => void kill()}>
                                        Kill: end all forced events
                                    </Button>
                                    <span className="text-[11px] text-ink-500">Turns the switch off and ends whatever it can. Never blocked.</span>
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader title="Force an event" description="Pick the kind, the zone and (for a drought) how severe, then type the confirm text." />
                            <CardContent className="space-y-4">
                                <div className="grid gap-3 sm:grid-cols-3">
                                    <Field label="Kind">
                                        <select
                                            className={fieldClass}
                                            value={kind}
                                            onChange={(event) => {
                                                const next = event.target.value as EnvForceKind;
                                                const nextZones = state.kinds.find((k) => k.kind === next)?.zones ?? ENV_FORCE_ZONES[next];
                                                setKind(next);
                                                if (!nextZones.includes(zoneValue)) setZone(nextZones[0] ?? "");
                                                setTyped("");
                                            }}
                                            aria-label="Kind"
                                        >
                                            {ENV_FORCE_KINDS.map((k) => (
                                                <option key={k} value={k}>
                                                    {ENV_FORCE_KIND_INFO[k].label}
                                                </option>
                                            ))}
                                        </select>
                                    </Field>
                                    <Field label="Zone">
                                        <select
                                            className={fieldClass}
                                            value={zoneValue}
                                            onChange={(event) => {
                                                setZone(event.target.value);
                                                setTyped("");
                                            }}
                                            aria-label="Zone"
                                        >
                                            {zones.map((z) => (
                                                <option key={z} value={z}>
                                                    {envForceZoneLabel(z)}
                                                </option>
                                            ))}
                                        </select>
                                    </Field>
                                    {kind === "drought" ? (
                                        <div>
                                            <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[.12em] text-ink-400">Severity</span>
                                            <Segmented<string>
                                                label="Severity"
                                                value={variantValue}
                                                onChange={(next) => {
                                                    setVariant(next);
                                                    setTyped("");
                                                }}
                                                options={variants.map((v) => ({value: v, label: v.charAt(0).toUpperCase() + v.slice(1)}))}
                                            />
                                        </div>
                                    ) : null}
                                </div>

                                <p className="text-xs leading-5 text-ink-300">{ENV_FORCE_KIND_INFO[kind].blurb}</p>

                                <Field
                                    label={
                                        <>
                                            Type <span className="font-mono normal-case tracking-normal text-white">{required}</span> to confirm
                                        </>
                                    }
                                >
                                    <input
                                        className={fieldClass}
                                        value={typed}
                                        onChange={(event) => setTyped(event.target.value)}
                                        placeholder={required}
                                        autoComplete="off"
                                        spellCheck={false}
                                        aria-label={`Type ${required} to confirm`}
                                    />
                                </Field>

                                <div className="flex flex-wrap items-center gap-3">
                                    <Button variant="primary" size="sm" disabled={blocked !== null || busy !== null} loading={busy === "trigger"} onClick={() => void trigger()}>
                                        Trigger {ENV_FORCE_KIND_INFO[kind].label.toLowerCase()} in {envForceZoneLabel(zoneValue)}
                                    </Button>
                                    {blocked ? <span className="text-[11px] text-amber-200">{blocked}</span> : null}
                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader title="Recent forced triggers" description={triggers.length ? `${triggers.length} shown, newest first` : undefined} />
                            {triggers.length ? (
                                <Table minWidth={680}>
                                    <thead>
                                        <tr>
                                            <TH>What</TH>
                                            <TH>Who</TH>
                                            <TH>Asked</TH>
                                            <TH>Status</TH>
                                            <TH>{""}</TH>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {triggers.map((t) => {
                                            const live = t.status === "live";
                                            const endable = isEnvForceKind(t.kind) && (state.kinds.find((k) => k.kind === t.kind)?.endable ?? ENV_FORCE_ENDABLE[t.kind]);
                                            return (
                                                <tr key={t.id}>
                                                    <TD>
                                                        <span className="font-black text-white">{eventTitle(t.kind, t.zone, t.variant)}</span>
                                                    </TD>
                                                    <TD>{t.actor || "—"}</TD>
                                                    <TD>
                                                        {ago(t.createdAt)}
                                                        <span className="block text-[11px] text-ink-500">{utc(t.createdAt)}</span>
                                                    </TD>
                                                    <TD>
                                                        <Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>
                                                    </TD>
                                                    <TD>
                                                        {live && endable ? (
                                                            <Button variant="danger" size="sm" disabled={!named || busy !== null} loading={busy === `end-${t.id}`} onClick={() => void end(t.id)}>
                                                                End
                                                            </Button>
                                                        ) : null}
                                                    </TD>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </Table>
                            ) : (
                                <CardContent>
                                    <p className="text-xs text-ink-400">Nothing has been forced yet.</p>
                                </CardContent>
                            )}
                        </Card>

                        <Card>
                            <CardHeader title="Log" description="Every trigger, end and switch change, with who asked and what came of it." />
                            {state.log.length ? (
                                <Table minWidth={680}>
                                    <thead>
                                        <tr>
                                            <TH>When</TH>
                                            <TH>Action</TH>
                                            <TH>What</TH>
                                            <TH>Who</TH>
                                            <TH>Outcome</TH>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {state.log.map((l, index) => {
                                            const when = logWhen(l.at);
                                            return (
                                                <tr key={`${l.at}-${l.action}-${index}`}>
                                                    <TD>
                                                        {when.main}
                                                        {when.sub ? <span className="block text-[11px] text-ink-500">{when.sub}</span> : null}
                                                    </TD>
                                                    <TD>
                                                        <span className="font-mono text-ink-100">{l.action}</span>
                                                    </TD>
                                                    <TD>{l.kind ? eventTitle(l.kind, l.zone, null) : "—"}</TD>
                                                    <TD>{l.actor || "—"}</TD>
                                                    <TD>{l.outcome || "—"}</TD>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </Table>
                            ) : (
                                <CardContent>
                                    <p className="text-xs text-ink-400">No log entries yet.</p>
                                </CardContent>
                            )}
                        </Card>
                    </>
                ) : null}
            </div>
        </Section>
    );
}
