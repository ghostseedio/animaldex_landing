"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Card, CardContent, CardHeader, StatGridSkeleton, TD, TH, Table } from "@/components/admin/ui";
import { errorFromBody } from "@/lib/admin-fetch-json";
import { num, pct } from "./format";
import { Tile, TileGrid } from "./tabs";

type Rate = { hit: number; of: number; rate: number | null };
type Cohort = {
  label: string;
  from: string;
  to: string;
  accounts: number;
  captured: Rate;
  firstAboard: Rate;
  named: Rate;
  pushToken: Rate;
  story24h: Rate;
  threeIn48h: Rate;
  backAfterWeek: Rate;
  firstDaySent: number;
};

/** GET /api/admin/analytics/first-story */
export type FirstStoryResponse = {
  ok: true;
  generatedAt: string;
  since: string | null;
  applied: boolean;
  cohort: Cohort | null;
  baseline: Cohort | null;
  retentionBaseline: Pick<Cohort, "label" | "from" | "to" | "accounts" | "threeIn48h" | "backAfterWeek"> | null;
  notes: string[];
};

/** The brief's measures, its stated baseline and its target (percent). */
const MEASURES: Array<{ key: keyof Pick<Cohort, "captured" | "firstAboard" | "named" | "pushToken" | "story24h" | "threeIn48h" | "backAfterWeek">; label: string; brief: string; target: number; of: string }> = [
  { key: "captured", label: "Made a first capture", brief: "51%", target: 70, of: "accounts" },
  { key: "firstAboard", label: "First animal reached the Ark", brief: "32%", target: 55, of: "accounts" },
  { key: "named", label: "Named their first animal", brief: "under 1% of captured animals", target: 60, of: "accounts with one aboard" },
  { key: "pushToken", label: "Allowed notifications", brief: "9%", target: 40, of: "accounts" },
  { key: "story24h", label: "Story within 24 h (animal aboard)", brief: "not measured; median 61 h", target: 80, of: "aboard 24 h or more" },
  { key: "threeIn48h", label: "Three captures in 48 h", brief: "19% (12 Oct-7 Dec)", target: 40, of: "accounts 48 h or older" },
  { key: "backAfterWeek", label: "Back after a week", brief: "17% (12 Oct-7 Dec)", target: 25, of: "accounts 8 days or older" },
];

function rateText(r: Rate | undefined | null) {
  if (!r) return "—";
  return r.rate === null ? `— (0 of ${num(r.of)})` : `${pct(r.rate)} · ${num(r.hit)} of ${num(r.of)}`;
}

/**
 * The First Story view (lane FS-SERVER): the brief's seven numbers for accounts made after first_story went on for everyone, beside
 * the live baseline and the brief's targets. Report after the first 100 new accounts.
 */
export function FirstStoryTab() {
  const [since, setSince] = useState("");
  const [data, setData] = useState<FirstStoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (/^\d{4}-\d{2}-\d{2}$/.test(since)) params.set("since", since);
      const response = await fetch(`/api/admin/analytics/first-story?${params}`, { cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok) throw new Error(errorFromBody(body, `The First Story numbers failed to load (${response.status})`));
      setData(body as FirstStoryResponse);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "The First Story numbers failed to load");
    } finally {
      setLoading(false);
    }
  }, [since]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <Alert tone="bad">{error}</Alert>;
  if (loading && !data) return <StatGridSkeleton count={7} />;
  if (!data) return null;
  const { cohort, baseline, retentionBaseline } = data;
  const baselineFor = (key: (typeof MEASURES)[number]["key"]) =>
    (key === "threeIn48h" || key === "backAfterWeek") && retentionBaseline ? retentionBaseline[key] : baseline?.[key];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="First Story · new accounts since the switch"
          description={`Accounts made ${data.since ? `since ${data.since.slice(0, 16).replace("T", " ")} UTC` : "after the switch"} (dev testers left out), against the baseline and the brief's targets. Server counts (first_story_metrics_v1); "back after a week" is the Retention tab's D7. About 150 new accounts a month: a before-and-after comparison, not an A/B test.`}
          action={<Badge tone={cohort ? "neutral" : "warn"}>{cohort ? `${num(cohort.accounts)} accounts` : "No cohort yet"}</Badge>}
        />
        <CardContent>
          {cohort ? (
            <TileGrid>
              {MEASURES.map((m) => (
                <Tile
                  key={m.key}
                  label={m.label}
                  value={pct(cohort[m.key].rate)}
                  hint={`${num(cohort[m.key].hit)} of ${num(cohort[m.key].of)} · target ${m.target}%`}
                  info={`Of ${m.of}. Brief's baseline: ${m.brief}.`}
                />
              ))}
              <Tile label="First-evening stories sent" value={num(cohort.firstDaySent)} info="ark_story_sends with worth first_day, for these accounts." />
            </TileGrid>
          ) : (
            <p className="text-sm text-ink-400">No First Story cohort yet. Preview another start date:</p>
          )}
          <label className="mt-3 flex items-center gap-2 text-xs text-ink-400">
            Start (preview)
            <input
              type="date"
              value={since}
              onChange={(event) => setSince(event.target.value)}
              className="border border-line-300 bg-surface-900 px-2 py-1 text-ink-200"
            />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader title="Against the baseline" description="Live baseline from the same counts: accounts made 1-20 Dec; three in 48 h and back after a week use 12 Oct-7 Dec, as the brief does." />
        <CardContent>
          <Table>
            <thead>
              <tr>
                <TH>Measure</TH>
                <TH>Baseline (live)</TH>
                <TH>Brief's baseline</TH>
                <TH>Since the switch</TH>
                <TH>Target</TH>
              </tr>
            </thead>
            <tbody>
              {MEASURES.map((m) => (
                <tr key={m.key}>
                  <TD>{m.label}</TD>
                  <TD>{rateText(baselineFor(m.key))}</TD>
                  <TD>{m.brief}</TD>
                  <TD>{cohort ? rateText(cohort[m.key]) : "—"}</TD>
                  <TD>{m.target}%</TD>
                </tr>
              ))}
            </tbody>
          </Table>
        </CardContent>
      </Card>

      {data.notes.length ? (
        <ul className="list-disc space-y-1 pl-5 text-xs text-ink-400">
          {data.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
