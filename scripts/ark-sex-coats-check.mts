/**
 * ANIMATIONS 12-05 (coordinator 70: a peahen replayed in the peacock's blue): every kind in `SEX_COATS` must have its
 * female map beside its live near model, `<modelBase>/<slug>/<version>.female.jpg`. The map is keyed by the model's
 * version, so a model exported again leaves its hen without one (she then wears the male's map, silently): the Indian
 * peafowl's went that way (live 4a8ec7ff48f4, no map). Run after publishing models; exits 1 naming each kind without one.
 *   npx tsx scripts/ark-sex-coats-check.mts [--base <model base>]
 */
import {SEX_COATS, sexCoatUrl} from "@/ark-scene/sex-coat";

const at = process.argv.indexOf("--base");
const base = (at > 0 ? process.argv[at + 1] : null) ?? "https://wwhsdzpczekgdlobwaej.supabase.co/storage/v1/object/public/talking-models/v1/ark";
const manifest = await (await fetch(`${base.replace(/\/+$/, "")}/manifest.json`)).json() as {models?: Record<string, unknown>} & Record<string, unknown>;
const models = (manifest.models ?? manifest) as Record<string, unknown>;
const versionOf = (slug: string): string | null => {
    const entry = models[slug];
    if (typeof entry === "string") return entry;
    return entry && typeof entry === "object" && typeof (entry as {version?: unknown}).version === "string" ? (entry as {version: string}).version : null;
};
const missing: string[] = [];
for (const slug of SEX_COATS) {
    const version = versionOf(slug);
    if (!version) {
        missing.push(`${slug}: not in the manifest`);
        continue;
    }
    const answer = await fetch(sexCoatUrl(base, slug, version), {method: "HEAD"});
    console.log(`${answer.ok ? "ok     " : "MISSING"} ${slug} ${version}`);
    if (!answer.ok) missing.push(`${slug}: no ${version}.female.jpg`);
}
if (missing.length) {
    console.error(`${missing.length} of ${SEX_COATS.size} kinds have no female map for their live model:\n  ${missing.join("\n  ")}`);
    process.exit(1);
}
console.log(`all ${SEX_COATS.size} kinds have their female map`);
