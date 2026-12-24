// The weekly report (SEO plan, Dec 2026): store taps and sign-ups per list and per matchup, the last 7 full days beside
// the 7 before. It only reads: one SELECT, and the answer is counts per page, never a person.
// Run it from a checkout that is linked to the Supabase project:
//
//   npx tsx scripts/seo/list-report.ts [--to 2026-12-28] [--apple campaigns.csv] [--out report.md]
//   npx tsx scripts/seo/list-report.ts --names
//
// --to      the day after the last day counted (default: today, so the last 7 full days, Asia/Jakarta).
// --apple   App Store Connect → Analytics → Acquisition → Campaigns export for the same last 7 days.
// --linked  a checkout already linked with `supabase link`, when this one is not.
// --names   only lists the App Store campaign name of every list and matchup; asks no database.
// Apple's numbers are Apple's own and are never added to ours. This repo is public: keep the report out of it.
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join, relative, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {LIST_CAMPAIGNS, LIST_SLUGS, matchupCampaign, pageCampaign} from "../../src/lib/list-campaigns";
import {appleByCampaign, countsByPage, reportText, reportWindows, type ReportRow} from "../../src/lib/list-report";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const flag = (name: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : undefined;
};

if (process.argv.includes("--names")) {
    const published = (JSON.parse(readFileSync(join(root, "src/data/closed-seo-namespace-slugs.json"), "utf8")) as {comparisons: string[]}).comparisons;
    const names = [
        ["/tier-list", pageCampaign("/tier-list")],
        ...LIST_SLUGS.map((slug) => [`/tier-list/${slug}`, LIST_CAMPAIGNS[slug]]),
        ["/comparisons", pageCampaign("/comparisons")],
        ...published.map((slug) => [`/comparisons/${slug}`, matchupCampaign(slug)])
    ];
    process.stdout.write(`${names.map(([page, name]) => `${name}\t${page}`).join("\n")}\n`);
    process.exit(0);
}

const out = flag("out") ? resolve(flag("out")!) : null;
if (out && !relative(root, out).startsWith("..")) throw new Error("--out must be outside this repo: the repo is public");

const windows = reportWindows(flag("to"));
const sql = readFileSync(join(here, "list-report.sql"), "utf8")
    .replace(/\{\{before\}\}/g, windows.before.from)
    .replace(/\{\{from\}\}/g, windows.last.from)
    .replace(/\{\{to\}\}/g, windows.last.to);
const folder = mkdtempSync(join(tmpdir(), "list-report-"));
let raw: string;
try {
    writeFileSync(join(folder, "report.sql"), sql);
    raw = execFileSync("supabase", ["db", "query", "--linked", "--file", join(folder, "report.sql")], {
        encoding: "utf8",
        cwd: flag("linked") ? resolve(flag("linked")!) : root,
        stdio: ["ignore", "pipe", "pipe"]
    });
} finally {
    rmSync(folder, {recursive: true, force: true});
}
const rows = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)).rows as ReportRow[];

const text = reportText({
    windows,
    lists: LIST_SLUGS,
    counts: countsByPage(rows),
    apple: flag("apple") ? appleByCampaign(readFileSync(resolve(flag("apple")!), "utf8")) : null,
    campaignOf: (section, page) => pageCampaign(section === "list" ? `/tier-list${page === "overview" ? "" : `/${page}`}` : `/comparisons${page === "overview" ? "" : `/${page}`}`)
});
if (out) writeFileSync(out, text);
process.stdout.write(text);
