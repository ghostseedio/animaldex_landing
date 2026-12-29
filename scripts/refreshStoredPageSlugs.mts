/**
 * Rebuild src/data/stored-page-slugs.json: the help articles and the location guides there are, for the middleware
 * (src/lib/stored-pages.ts), which cannot read their data files. Run it after adding or renaming one:
 *   npx tsx scripts/refreshStoredPageSlugs.mts
 * src/lib/stored-pages.test.ts fails while the file is old.
 */
import {writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {locationPages} from "../src/data/locations.ts";
import {supportAddresses} from "../src/lib/support-articles.ts";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", "src/data/stored-page-slugs.json");
const support = supportAddresses();
const locations = locationPages.map((page) => page.slug).sort();
writeFileSync(file, `${JSON.stringify({
    note: "Read by the middleware (src/lib/stored-pages.ts). Rebuild with: npx tsx scripts/refreshStoredPageSlugs.mts",
    support,
    locations
}, null, 1)}\n`);
console.log(`${support.length} help articles, ${locations.length} location guides`);
process.exit(0);
