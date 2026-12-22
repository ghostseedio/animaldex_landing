import "server-only";
import { fetchRows, isMissingTableError } from "@/app/api/admin/growth/_lib/rows";
import { addDays, cohortStats, dayKeyOf, indexAnalytics } from "@/lib/product-analytics";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { loadAnalytics } from "./load";

/**
 * The First Story view of /admin/metrics (lane FS-SERVER, 2026-12-22; brief ~/AnimalDex-work/first-story/BRIEF.md "Numbers to
 * report"): the brief's seven measures for accounts made after first_story went on for everyone, beside the baseline.
 *
 * Six measures are one service-role aggregate in the database (first_story_metrics_v1, app migration 20270287100000: counts only,
 * dev testers left out). "Back after a week" is the product analytics' own D7 (any activity on day 7), the same number as the
 * Retention tab. Before that migration is applied, or before the switch goes on, the view says so instead of failing.
 */

/** The brief's baselines (accounts made 1-20 Dec, except where a row says otherwise) and targets. */
export const FIRST_STORY_BASELINE = {
  captured: { baseline: 51, target: 70 },
  firstAboard: { baseline: 32, target: 55 },
  named: { baseline: 1, target: 60 },
  pushToken: { baseline: 9, target: 40 },
  story24h: { baseline: null, target: 80 },
  threeIn48h: { baseline: 19, target: 40 },
  backAfterWeek: { baseline: 17, target: 25 },
} as const;

/** The live baseline windows: the brief's December cohort, and its 12 Oct-7 Dec cohort for the two retention-style measures. */
export const FIRST_STORY_BASELINE_WINDOW = { from: "2026-12-01", to: "2026-12-21" } as const;
export const FIRST_STORY_RETENTION_WINDOW = { from: "2026-10-12", to: "2026-12-08" } as const;

export type FirstStoryCounts = {
  from: string;
  to: string;
  accounts: number;
  captured: number;
  first_aboard: number;
  aboard: number;
  named: number;
  push_token: number;
  story_24h: number;
  aboard_24h_ago: number;
  first_day_sent: number;
  three_in_48h: number;
  old_48h: number;
  old_7d: number;
};

export type Rate = { hit: number; of: number; rate: number | null };

export type FirstStoryCohort = {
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

export type FirstStoryPanel = {
  since: string | null;
  applied: boolean;
  cohort: FirstStoryCohort | null;
  baseline: FirstStoryCohort | null;
  retentionBaseline: Pick<FirstStoryCohort, "label" | "from" | "to" | "accounts" | "threeIn48h" | "backAfterWeek"> | null;
  notes: string[];
};

function rate(hit: number, of: number): Rate {
  return { hit, of, rate: of > 0 ? Math.round((hit / of) * 1000) / 10 : null };
}

async function counts(fromIso: string, toIso: string): Promise<FirstStoryCounts | null> {
  const service = createSupabaseServiceClient();
  if (!service) throw new Error("Supabase service role is not configured.");
  const { data, error } = await service.rpc("first_story_metrics_v1", { p_from: fromIso, p_to: toIso });
  if (error) {
    if (/first_story_metrics_v1/.test(error.message) && /(does not exist|Could not find)/i.test(error.message)) return null;
    throw new Error(error.message);
  }
  return data as FirstStoryCounts;
}

/** D7 ("back after a week"): the Retention tab's own rule, for accounts made in [from, to). */
function backAfterWeek(index: ReturnType<typeof indexAnalytics>, from: string, to: string): Rate {
  const users = index.users.filter((user) => {
    const day = dayKeyOf(user.createdAt);
    return day >= from && day < to;
  });
  const d7 = cohortStats(index, users).d7;
  return rate(d7.users, d7.eligible);
}

function cohortOf(label: string, c: FirstStoryCounts, from: string, to: string, d7: Rate): FirstStoryCohort {
  return {
    label,
    from,
    to,
    accounts: c.accounts,
    captured: rate(c.captured, c.accounts),
    firstAboard: rate(c.first_aboard, c.accounts),
    named: rate(c.named, c.aboard),
    pushToken: rate(c.push_token, c.accounts),
    story24h: rate(c.story_24h, c.aboard_24h_ago),
    threeIn48h: rate(c.three_in_48h, c.old_48h),
    backAfterWeek: d7,
    firstDaySent: c.first_day_sent,
  };
}

export async function loadFirstStory(options: { since?: string | null } = {}): Promise<FirstStoryPanel> {
  const notes: string[] = [];
  const today = dayKeyOf(Date.now());
  const tomorrow = addDays(today, 1);

  // When the First Story went on for everyone (first_story_settings.since); an override (?since=) previews another start.
  let since: string | null = options.since ?? null;
  let applied = true;
  if (!since) {
    try {
      const rows = await fetchRows<{ since: string | null }>("first_story_settings", "select=since&id=eq.true");
      since = rows[0]?.since ?? null;
      if (!since) notes.push("first_story has not been switched on for everyone yet (testers only, or off): there is no First Story cohort. The baseline is below.");
    } catch (error) {
      if (!isMissingTableError(error, "first_story_settings")) throw error;
      applied = false;
      notes.push("App migration 20270287100000 (First Story) is not applied yet: these numbers start once it is.");
    }
  }
  if (!applied) return { since: null, applied, cohort: null, baseline: null, retentionBaseline: null, notes };

  const sinceDay = since ? dayKeyOf(since) : null;
  const analyticsFrom = [FIRST_STORY_RETENTION_WINDOW.from, sinceDay ?? today].sort()[0];
  const [cohortCounts, baselineCounts, retentionCounts, analytics] = await Promise.all([
    since ? counts(since, new Date(Date.now() + 60_000).toISOString()) : Promise.resolve(null),
    counts(`${FIRST_STORY_BASELINE_WINDOW.from}T00:00:00Z`, `${FIRST_STORY_BASELINE_WINDOW.to}T00:00:00Z`),
    counts(`${FIRST_STORY_RETENTION_WINDOW.from}T00:00:00Z`, `${FIRST_STORY_RETENTION_WINDOW.to}T00:00:00Z`),
    loadAnalytics(analyticsFrom, today),
  ]);
  if (!baselineCounts) {
    notes.push("first_story_metrics_v1 is missing: apply app migration 20270287100000.");
    return { since, applied: false, cohort: null, baseline: null, retentionBaseline: null, notes };
  }
  const index = indexAnalytics(analytics);
  const cohort = cohortCounts && sinceDay
    ? cohortOf("Since the switch", cohortCounts, sinceDay, tomorrow, backAfterWeek(index, sinceDay, tomorrow))
    : null;
  const baseline = cohortOf("Baseline (1-20 Dec)", baselineCounts, FIRST_STORY_BASELINE_WINDOW.from, FIRST_STORY_BASELINE_WINDOW.to,
    backAfterWeek(index, FIRST_STORY_BASELINE_WINDOW.from, FIRST_STORY_BASELINE_WINDOW.to));
  const retention = retentionCounts
    ? {
      label: "Baseline (12 Oct-7 Dec)",
      from: FIRST_STORY_RETENTION_WINDOW.from,
      to: FIRST_STORY_RETENTION_WINDOW.to,
      accounts: retentionCounts.accounts,
      threeIn48h: rate(retentionCounts.three_in_48h, retentionCounts.old_48h),
      backAfterWeek: backAfterWeek(index, FIRST_STORY_RETENTION_WINDOW.from, FIRST_STORY_RETENTION_WINDOW.to),
    }
    : null;
  if (cohort && cohort.accounts < 100) {
    notes.push(`${cohort.accounts} accounts since the switch: the brief reports after the first 100. With ~150 new accounts a month this is a before-and-after comparison, not an A/B test; small differences are noise.`);
  }
  notes.push(...analytics.notes.filter((note) => /opens|activity/i.test(note)));
  return { since, applied, cohort, baseline, retentionBaseline: retention, notes };
}
