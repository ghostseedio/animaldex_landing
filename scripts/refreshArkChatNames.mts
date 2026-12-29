/**
 * The names the chats of Ark animals open under: src/data/ark-chat-names.json, ark-chat-taken.json and
 * ark-chat-entries.json.
 *
 * The Ark knows an animal by the name of its 3D model, the website by its page name. For most kinds these are the same,
 * or the website finds the animal under the model's name anyway: nothing is written for those, so their chats keep their
 * threads (`species:<name>`). For the others this follows the species id:
 *   - names: the model's name, then the animal's own page name (cow: domestic-cattle). A look that is hidden in the
 *     catalogue opens its kind (village-dog-black: domestic-dog).
 *   - taken: the same, where the model's name is another animal's page name (common-toad is the Spiny Toad's). The Ark
 *     links to the right name, and the other animal keeps its address.
 *   - entries: the animals with a catalogue entry and no page (the breeds), by the name their chat opens under: species
 *     id and name.
 *
 * npm starts it after `refresh:published-seo`, whose last step records the renamed pages: a model that has a page's old
 * name is found by it. By hand when `src/lib/ark-chat-names.test.ts` asks for it: npm run refresh:ark-chat-names. Needs
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (.env / .env.local).
 */
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join} from "node:path";

const require = createRequire(import.meta.url);
require.cache[require.resolve("server-only")] = {id: "server-only", filename: "server-only", loaded: true, exports: {}} as never;

const root = join(import.meta.dirname, "..");
for (const file of [".env.local", ".env"]) {
    if (!existsSync(join(root, file))) continue;
    for (const line of readFileSync(join(root, file), "utf8").split("\n")) {
        const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
        if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
}
const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");

// The website's own lookup, from its files alone: what the chat finds without this table.
process.env.ADEX_SEO_SSG_NO_REMOTE = "1";
const {databaseSpeciesCanonicalSlug, getResolvedSpeciesBySlug} = await import("../src/data/database-species-pages");

type Kind = {model_slug: string; species_profile_id: string; parent_species_profile_id: string | null};
type CatalogRow = {
    species_profile_id: string;
    canonical_species_profile_id: string | null;
    animaldex_number: number;
    display_name: string | null;
    landing_page_slug: string | null;
    normalized_identity_key: string;
    catalog_status: string | null;
};
/** Rows a question: the database is small and serves the website and the apps at the same time. */
const ROWS = 100;
const CATALOG = "species_profile_id,canonical_species_profile_id,animaldex_number,display_name,landing_page_slug,normalized_identity_key,catalog_status";
const isLive = (row: CatalogRow | undefined): row is CatalogRow => row?.catalog_status === "active" || row?.catalog_status === "seeded";

async function read<T>(table: string, query: Record<string, string>): Promise<T[]> {
    const response = await fetch(`${url}/rest/v1/${table}?${new URLSearchParams(query)}`, {headers: {apikey: key, Authorization: `Bearer ${key}`}});
    if (!response.ok) throw new Error(`${table} ${response.status}: ${await response.text()}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
    return await response.json() as T[];
}

async function catalogRowsWith(column: "species_profile_id" | "landing_page_slug", values: string[]): Promise<CatalogRow[]> {
    const rows: CatalogRow[] = [];
    for (let at = 0; at < values.length; at += ROWS) rows.push(...await read<CatalogRow>("species_catalog_v1", {select: CATALOG, [column]: `in.(${values.slice(at, at + ROWS).join(",")})`}));
    return rows;
}

const kinds = new Map<string, Kind>();
for (let offset = 0, last = ROWS; last === ROWS; offset += ROWS) {
    const page = await read<Kind>("voyage_species", {select: "model_slug,species_profile_id,parent_species_profile_id", model_slug: "not.is.null", order: "model_slug.asc", limit: String(ROWS), offset: String(offset)});
    for (const kind of page) kinds.set(kind.model_slug, kind);
    last = page.length;
}
const inFiles = (JSON.parse(readFileSync(join(root, "src/ark-scene/species-stats.json"), "utf8")) as {species: object}).species;
const models = Array.from(new Set([...Object.keys(inFiles), ...Array.from(kinds.keys())])).sort();
const unknown: string[] = [];
for (const model of models) if (!(await getResolvedSpeciesBySlug(model))) unknown.push(model);

const catalog = new Map<string, CatalogRow>();
async function readCatalog(ids: Array<string | null | undefined>) {
    const missing = Array.from(new Set(ids.filter((id): id is string => Boolean(id) && !catalog.has(id!))));
    for (const row of await catalogRowsWith("species_profile_id", missing)) catalog.set(row.species_profile_id, row);
}
await readCatalog(unknown.flatMap((model) => [kinds.get(model)?.species_profile_id, kinds.get(model)?.parent_species_profile_id]));
await readCatalog(Array.from(catalog.values()).filter((row) => !isLive(row)).map((row) => row.canonical_species_profile_id));
const ownerOf = new Map((await catalogRowsWith("landing_page_slug", unknown)).filter(isLive).map((row) => [row.landing_page_slug!, row]));

const names: Record<string, string> = {};
const taken: Record<string, string> = {};
const entries: Record<string, [id: string, name: string]> = {};
const without: string[] = [];
for (const model of unknown) {
    const kind = kinds.get(model);
    const own = kind && catalog.get(kind.species_profile_id);
    const animal = [own, catalog.get(own?.canonical_species_profile_id ?? ""), catalog.get(kind?.parent_species_profile_id ?? "")].find(isLive);
    if (!animal) {
        without.push(model);
        continue;
    }
    const name = databaseSpeciesCanonicalSlug(animal);
    const page = await getResolvedSpeciesBySlug(name);
    if (page?.speciesProfileId && page.speciesProfileId !== animal.species_profile_id) throw new Error(`${model}: the page ${name} is another animal (${page.name})`);
    if (!page) entries[name] = [animal.species_profile_id, animal.display_name?.trim() || name];
    const owner = ownerOf.get(model);
    if (owner && owner.species_profile_id !== animal.species_profile_id) taken[model] = name;
    else if (name !== model) names[model] = name;
}

/** One row to a line, in the order of the names, so that a refresh shows what changed. */
const table = (rows: Record<string, unknown>, indent: string) => `{\n${Object.keys(rows).sort().map((row) => `${indent}  ${JSON.stringify(row)}: ${JSON.stringify(rows[row])}`).join(",\n")}\n${indent}}`;
const write = (file: string, text: string) => writeFileSync(join(root, "src/data", file), `${text}\n`);
write("ark-chat-names.json", `{\n  "note": "Ark model names that are not the animal's page name, and that page name. Written by scripts/refreshArkChatNames.mts; read by src/lib/ark-chat-name.ts and src/data/ark-chat-species.ts.",\n  "names": ${table(names, "  ")}\n}`);
write("ark-chat-taken.json", table(taken, ""));
write("ark-chat-entries.json", `{\n  "note": "Ark animals with a catalogue entry and no page, by the name their chat opens under: species id, name. Written by scripts/refreshArkChatNames.mts; read by src/data/ark-chat-species.ts.",\n  "entries": ${table(entries, "  ")}\n}`);
console.log(`${models.length} model names: ${models.length - unknown.length} open as they are, ${Object.keys(names).length} under another name, ${Object.keys(taken).length} under a name of their own because theirs is taken.`);
console.log(`${Object.keys(entries).length} animals have a catalogue entry and no page. Without a chat: ${without.join(", ") || "none"}.`);
