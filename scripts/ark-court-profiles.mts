/**
 * COURTSHIP DISPLAYS FOR MORE KINDS (coordinator 70, 2026-12-04; lane ARK-FOOD): the kinds whose recipes row has no
 * courtship recipe (court_dance, court_display, strut_display) but whose family really courts with a display the
 * existing blocks can show. Those kinds just called before.
 *
 * usage: npx tsx scripts/ark-court-profiles.mts texts.json
 *   texts.json: the read-only export the PLAY profiles read, {rows: [{id, cls, ord, fam, fg, ev}]}: each kind's taxonomy
 *   and stored text.
 * Writes data/ark/court-profiles.json (each kind with its prior's source and the phrase in its text, if any) and
 * src/ark-scene/court.json (the scene's rows: slug -> recipe id).
 *
 * Realism first: a kind gets a display only where its family's courtship is a documented display on the ground or in
 * the water (the cited priors below), or where its own text says so (COURT_TEXT). The 2026-12-04 catalogue: of the
 * kinds without a court recipe, the stored text names a courtship display for almost none (the recipes generator had
 * already read those phrases), so the priors carry it. Left with the call (no invented display), with the reason:
 *   - song and call courtship (frogs and toads, songbirds, owls, bats): the call is the courtship;
 *   - aerial displays (raptors, swifts, swallows, lapwings, hummingbirds): flight displays, not standing ones;
 *   - courtship feeding, nest showing or none described (hornbills, corvids, kingfishers, woodpeckers' drumming,
 *     snakes, monitors, skinks, geckos, sharks, most fish, invertebrates);
 *   - mammals whose courtship is following and scent (carnivores, primates, rodents, pigs, elephants, rhinos).
 * A kind's own row always wins: this only fills the gap.
 */
import fs from "node:fs";
import path from "node:path";

type Recipe = "court_display" | "court_dance" | "strut_display" | "court_headbob";
type Prior = {recipe: Recipe; source: string};

const FAMILY: Record<string, Prior> = {
    // Birds.
    Anatidae: {recipe: "court_display", source: "Lorenz 1941 (comparative courtship of the Anatinae); Johnsgard 1965 (Handbook of Waterfowl Behavior)"},
    Columbidae: {recipe: "court_display", source: "Goodwin 1983 (Pigeons and Doves of the World: the bow-coo)"},
    Phasianidae: {recipe: "strut_display", source: "Johnsgard 1999 (The Pheasants of the World: lateral and frontal displays)"},
    Numididae: {recipe: "court_display", source: "Johnsgard 1999 (guineafowl lateral display)"},
    Otididae: {recipe: "strut_display", source: "Johnsgard 1991 (Bustards, Hemipodes and Sandgrouse: the balloon display)"},
    Ardeidae: {recipe: "court_display", source: "Mock 1976 (the stretch and snap displays of herons)"},
    Threskiornithidae: {recipe: "court_display", source: "Hancock, Kushlan & Kahl 1992 (Storks, Ibises and Spoonbills of the World)"},
    Ciconiidae: {recipe: "court_display", source: "Kahl 1972 (comparative ethology of the Ciconiidae: the up-down display)"},
    Phoenicopteridae: {recipe: "court_display", source: "Studer-Thiersch 2000 (flamingo head-flagging and wing-salute)"},
    Pelecanidae: {recipe: "court_display", source: "Johnsgard 1993 (Cormorants, Darters and Pelicans of the World: the strut and pouch display)"},
    Phalacrocoracidae: {recipe: "court_display", source: "Johnsgard 1993 (cormorant wing-waving)"},
    Laridae: {recipe: "court_display", source: "Tinbergen 1959 (comparative studies of the behaviour of gulls)"},
    Spheniscidae: {recipe: "court_display", source: "Williams 1995 (The Penguins: the ecstatic display)"},
    Psittacidae: {recipe: "court_display", source: "Forshaw 1989 (Parrots of the World: head-bobbing, wing-drooping, eye-pinning)"},
    Cacatuidae: {recipe: "court_display", source: "Forshaw 1989 (the cockatoo's crest-raised strut)"},
    Sturnidae: {recipe: "court_display", source: "Feare 1984 (The Starling: the male's wing-waving song display)"},
    Rallidae: {recipe: "court_display", source: "Gullion 1952 (American coot displays); Craig 1977 (pukeko)"},
    Rheidae: {recipe: "court_display", source: "Bruning 1974 (the greater rhea male's wing display)"},
    Estrildidae: {recipe: "court_display", source: "Goodwin 1982 (Estrildid Finches of the World: the stem display and dance)"},
    Passeridae: {recipe: "court_display", source: "Summers-Smith 1963 (The House Sparrow: the male's wings-drooped display round a female)"},
    Icteridae: {recipe: "court_display", source: "Selander & Giller 1961 (grackle ruff-out display)"},
    Podicipedidae: {recipe: "court_dance", source: "Huxley 1914 (the great crested grebe's weed dance)"},
    Gruidae: {recipe: "court_dance", source: "Masatomi 1983; Ellis et al. 1998 (crane dancing)"},
    Diomedeidae: {recipe: "court_dance", source: "Pickering & Berrow 2001 (albatross courtship dance)"},
    Sulidae: {recipe: "court_dance", source: "Nelson 1978 (The Sulidae: sky-pointing and parading)"},
    Fregatidae: {recipe: "court_display", source: "Nelson 1975 (the frigatebird's gular pouch display)"},
    Paradisaeidae: {recipe: "court_display", source: "Scholes 2008 (bird-of-paradise display repertoires)"},
    Pipridae: {recipe: "court_display", source: "Prum 1990 (manakin display elements)"},
    Ptilonorhynchidae: {recipe: "court_display", source: "Borgia 1985 (bowerbird court displays)"},
    Cotingidae: {recipe: "strut_display", source: "Trail 1985 (the cock-of-the-rock lek)"},
    // Mammals: the hoofed mammals' courtship displays (the neck stretch, the foreleg kick, the stallion's arched neck).
    Cervidae: {recipe: "court_display", source: "Walther 1984 (Communication and Expression in Hoofed Mammals); Clutton-Brock, Guinness & Albon 1982"},
    Bovidae: {recipe: "court_display", source: "Walther 1984 (the laufschlag and the low-stretch)"},
    Giraffidae: {recipe: "court_display", source: "Dagg 2014 (Giraffe: the bull's courtship approach)"},
    Equidae: {recipe: "court_display", source: "McDonnell 2000 (the stallion's courtship sequence)"},
    // Reptiles.
    Agamidae: {recipe: "court_headbob", source: "Carpenter 1967 (display patterns of lizards: head-bob and push-up); Martins 1993"},
    Iguanidae: {recipe: "court_headbob", source: "Carpenter 1967 (iguanid head-bob displays); Dugan 1982 (green iguana)"},
    Phrynosomatidae: {recipe: "court_headbob", source: "Carpenter 1967; Martins 1993 (Sceloporus push-up displays)"},
    Corytophanidae: {recipe: "court_headbob", source: "Carpenter 1967 (basilisk head-bob displays)"},
    Dactyloidae: {recipe: "court_headbob", source: "Jenssen 1977 (anole courtship head-bob and dewlap)"},
    Tropiduridae: {recipe: "court_headbob", source: "Carpenter 1967"},
    Chamaeleonidae: {recipe: "court_headbob", source: "Kelso & Martins 2008 (chameleon head-bob and colour displays)"},
    Testudinidae: {recipe: "court_display", source: "Auffenberg 1965 (sign-stimuli in tortoise courtship: head-bobbing)"},
    Crocodylidae: {recipe: "court_display", source: "Garrick & Lang 1977 (crocodilian social signals: head-slaps and the courtship display)"},
    Alligatoridae: {recipe: "court_display", source: "Garrick & Lang 1977; Vliet 1989 (alligator courtship)"},
    // Amphibians: the newts' and mole salamanders' courtship dances (frogs and toads call).
    Ambystomatidae: {recipe: "court_display", source: "Arnold 1977 (courtship of New World salamanders: the axolotl's hula)"},
    // Fish.
    Cichlidae: {recipe: "court_display", source: "Baerends & Baerends-van Roon 1950 (cichlid courtship)"},
    Poeciliidae: {recipe: "court_display", source: "Liley 1966 (the poeciliid sigmoid display)"},
    Osphronemidae: {recipe: "court_display", source: "Simpson 1968 (the Siamese fighting fish's display); gourami courtship"},
    Pomacentridae: {recipe: "court_display", source: "Myrberg 1972 (damselfish signal jumps and courtship)"},
    Syngnathidae: {recipe: "court_dance", source: "Vincent 1994; Masonjones & Lewis 1996 (the seahorse pair's greeting dance)"},
    Gasterosteidae: {recipe: "court_display", source: "Tinbergen 1951 (the stickleback's zigzag dance)"},
    Melanotaeniidae: {recipe: "court_display", source: "Allen 1995 (rainbowfish male display)"},
    // Arthropods.
    Ocypodidae: {recipe: "court_display", source: "Crane 1975 (fiddler crab claw-waving)"},
    Salticidae: {recipe: "court_display", source: "Elias et al. 2003 (jumping spider courtship displays)"},
    Lycosidae: {recipe: "court_display", source: "Stratton & Uetz 1983 (wolf spider leg-waving)"}
};

/** Kinds whose family prior is wrong for them, by name, with why; or one kind's own display where its family has none. */
const KIND: Record<string, Prior | null> = {
    // (Its courtship is a chase and the orgle call, not a display: Camelidae has no prior. The dromedary bull's dulla is one.)
    "dromedary-camel": {recipe: "court_display", source: "Gauthier-Pilters & Dagg 1981 (The Camel: the bull's dulla display)"}
};

/** Its own text, where it names a display to a mate (the only text that makes a kind court without its family). */
const COURT_TEXT = /courtship (display|dance)s?|(display|dance)s? (to|for) (attract )?(a |the )?(females?|mates?|hens?|does?)|court(s|ing)? (the )?females? (with|by) (a |the )?(display|dance|bob|bow|strut)/i;

const RECIPES_TO_FILL = ["court_dance", "court_display", "strut_display", "court_headbob"];

const [exportPath] = process.argv.slice(2);
if (!exportPath) {
    console.error("usage: ark-court-profiles.mts texts.json");
    process.exit(1);
}
const root = path.resolve(import.meta.dirname, "..");
const rows = (JSON.parse(fs.readFileSync(exportPath, "utf8")) as {rows: Array<{id: string; cls: string | null; ord: string | null; fam: string | null; fg: string | null; ev: string | null}>}).rows;
const profiles = (JSON.parse(fs.readFileSync(path.join(root, "data/ark/intelligence-profiles.json"), "utf8")) as {profiles: Array<{id: string; slug: string; excluded?: unknown}>}).profiles;
const slugOf = new Map(profiles.filter((p) => !p.excluded).map((p) => [p.id, p.slug]));
const recipes = (JSON.parse(fs.readFileSync(path.join(root, "src/ark-scene/recipes.json"), "utf8")) as {species: Record<string, string>}).species;
const ownCourt = (slug: string) =>
    (recipes[slug] ?? "").split("|")[0].split(",").some((part) => RECIPES_TO_FILL.includes(part.split(".")[0].split("~")[0]));

type Out = {slug: string; family: string | null; recipe: Recipe; prior: string; phrase: string | null};
const out: Out[] = [];
for (const r of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    const slug = slugOf.get(r.id);
    if (!slug || !(slug in recipes) || ownCourt(slug)) continue;
    const text = [r.fg, r.ev].filter(Boolean).join(" | ");
    const phrase = text.split(/(?<=[.!?])\s+|\s*\|\s*/).map((s) => s.trim()).find((s) => s && COURT_TEXT.test(s)) ?? null;
    const kind = slug in KIND ? KIND[slug] : undefined;
    const family = r.fam ? FAMILY[r.fam] : undefined;
    const prior = kind === null ? undefined : kind ?? family;
    if (prior) out.push({slug, family: r.fam, recipe: prior.recipe, prior: kind ? `${slug}: ${prior.source}` : `${r.fam}: ${prior.source}`, phrase: phrase?.slice(0, 240) ?? null});
    // (Its own words alone: a display to her, named in its text.)
    else if (phrase && kind !== null) out.push({slug, family: r.fam, recipe: /dance/i.test(phrase) ? "court_dance" : "court_display", prior: "its own text", phrase: phrase.slice(0, 240)});
}
out.sort((a, b) => a.slug.localeCompare(b.slug));
fs.writeFileSync(
    path.join(root, "data/ark/court-profiles.json"),
    JSON.stringify({about: "Generated by scripts/ark-court-profiles.mts (ARK-FOOD 12-04): courtship recipes for kinds whose recipes row has none, from cited family priors or their own text. No AI calls.", generated: new Date().toISOString().slice(0, 10), kinds: out.length, profiles: out}, null, 1) + "\n"
);
const compact: Record<string, string> = {};
for (const p of out) compact[p.slug] = p.recipe;
fs.writeFileSync(path.join(root, "src/ark-scene/court.json"), JSON.stringify(compact) + "\n");
const by = new Map<string, number>();
for (const p of out) by.set(p.recipe, (by.get(p.recipe) ?? 0) + 1);
console.log(`${out.length} kinds given a courtship: ${[...by].map(([k, n]) => `${k} ${n}`).join(", ")}`);
