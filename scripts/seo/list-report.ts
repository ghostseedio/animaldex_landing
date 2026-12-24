// The weekly list report (SEO plan, Dec 2026): ONE table, one row per list. Run every Monday from a checkout that is
// linked to the Supabase project:
//
//   npx tsx scripts/seo/list-report.ts [--week 2026-12-21] [--ga4 taps.csv] [--apple campaigns.csv] [--out report.md]
//
// --week    the Monday the week starts on (default: the last full week).
// --ga4     GA4 export of the event store_link_clicked for that week: columns "Page path", "Store" (the event's `store`
//           parameter, registered once as a custom dimension) or "Operating system", and "Event count".
// --apple   App Store Connect → Analytics → Acquisition → Campaigns export for that week.
// --linked  a checkout already linked with `supabase link`, when this one is not.
// A column whose file is not given, and a number Apple hides, reads "not known". Apple's numbers are never added to ours.
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {LIST_CAMPAIGNS, LIST_SLUGS, listSlugForPage} from "../../src/lib/list-campaigns";
import {appleByList, ga4TapsByList, lastFullWeek, listReportTable} from "../../src/lib/list-report";

const here = dirname(fileURLToPath(import.meta.url));
const flag = (name: string) => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : undefined;
};

const week = lastFullWeek(flag("week"));
const sql = readFileSync(join(here, "list-signups.sql"), "utf8").replace(/\{\{from\}\}/g, week.from).replace(/\{\{to\}\}/g, week.to);
const filled = join(mkdtempSync(join(tmpdir(), "list-report-")), "signups.sql");
writeFileSync(filled, sql);
const raw = execFileSync("supabase", ["db", "query", "--linked", "--file", filled], {encoding: "utf8", cwd: resolve(flag("linked") ?? join(here, "../..")), stdio: ["ignore", "pipe", "pipe"]});
const rows = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)).rows as Array<{list: string; signups: number}>;

const file = (name: string) => (flag(name) ? readFileSync(resolve(flag(name)!), "utf8") : null);
const ga4 = file("ga4");
const apple = file("apple");
const table = listReportTable({
    week,
    lists: LIST_SLUGS,
    signups: new Map(rows.map((row) => [row.list, row.signups])),
    taps: ga4 === null ? null : ga4TapsByList(ga4, listSlugForPage),
    apple: apple === null ? null : appleByList(apple, LIST_CAMPAIGNS)
});
if (flag("out")) writeFileSync(resolve(flag("out")!), table);
process.stdout.write(table);
