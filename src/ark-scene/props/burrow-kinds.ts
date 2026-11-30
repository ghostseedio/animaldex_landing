/**
 * Which animals have a burrow or a den dug into the ground, and how big and what shape its way in is
 * (docs/ark/props.md, "Burrows and dens"; the table with its quotes and links is docs/ark/burrow-sizes.md). The Ark
 * is drawn true to life (`stats.ts` arkBody: no curve, no floor, no cap), so an entrance is its real size: a rabbit's
 * hole is a hand across, a badger's a wide low arch.
 *
 * - `BURROW_KINDS` is the table: one row per kind of digger. Every number in it was read from a source (named in the
 *   row's comment, quoted in the doc); none is a guess. A row is one of three things, in falling order of trust:
 *   - `width` (and `height`): the entrance as measured (cm);
 *   - `area`: the tunnel's measured cross-section (cm²), where no entrance was measured; the mouth is drawn with it;
 *   - `allometry`: nothing measured was found for an animal a source says digs. Its tunnel is White's (2005)
 *     regression of burrow cross-section on body mass, the mass from its stored length by the catalogue's own
 *     allometry (`stats.ts` lengthFromMass). An estimate, and labelled as one (`estimate` on the spec).
 * - `BURROW_SPECIES` says which kind a species is, by its slug. A species with no row has no dug entrance: it does
 *   not dig (a hare lies in a form, a marten dens in a tree, a dog on the ground), or nothing was found to size one
 *   from. `borrowed` marks an animal that lives in another's burrow (a warthog in an aardvark's): the hole is its
 *   maker's size.
 * - A rock den (a crevice between rocks) is not dug: it is as wide as the animal that squeezes into it (`rockGap`).
 *
 * Pure data, read by the props lane (`burrows.ts`) and by the sleep lane (`sleep.ts`: only an animal with a way in
 * goes into its roost).
 */

/**
 * The way in's cross-section: round; taller than wide; wider than tall; a low arch on a flat floor (a D on its side,
 * a half moon); or a shaft down through a mound.
 */
export type BurrowShape = "round" | "tall" | "wide" | "arch" | "mound";

/** Each shape's height over its width, as it is drawn (`burrows.ts` MOUTH_FORMS). */
export const SHAPE_ASPECT: Record<BurrowShape, number> = {round: 1, tall: 1.3, wide: 0.75, arch: 0.67, mound: 1};

export type BurrowKind = {
    /** Entrance width and height (cm), each the range read (a single figure: both ends). */
    width?: [number, number];
    height?: [number, number];
    /** The tunnel's measured cross-section (cm²), where no entrance was measured. */
    area?: number;
    /** Nothing measured: White's allometry from the animal's own mass (an estimate). */
    allometry?: true;
    /** The width as a share of the animal's own length, within `width` (a tortoise's burrow is as wide as the tortoise is long). */
    perBody?: number;
    shape: BurrowShape;
    /** The dug earth before it: 0 none to speak of, 1 a little (or not described), 2 a fan, 3 heaps. */
    spoil: 0 | 1 | 2 | 3;
    /** A mound the hole goes down through: how high and how far across (cm). */
    mound?: {height: [number, number]; across: [number, number]};
    /** Ways in drawn at one roost (holes close together), from the source's count, four at most. */
    entrances: number;
    /** The body length (m, head and body) of the animal measured: a bigger or smaller relative is sized within the range by its own. */
    body: number;
};

export const BURROW_KINDS: Record<string, BurrowKind> = {
    // European rabbit. BBC Wildlife field guide: warren holes "10-15cm in diameter", "extensive spoil"; many holes a warren.
    rabbit: {width: [10, 15], height: [10, 15], shape: "round", spoil: 2, entrances: 3, body: 0.42},
    // Red fox. BBC Wildlife: "taller than broad, around 20cm in diameter", "only a few holes, sometimes with extensive spoil"; Mammalian Species 537: main entrance "usually 40 cm high".
    red_fox: {width: [20, 20], height: [20, 40], shape: "tall", spoil: 2, entrances: 2, body: 0.67},
    // Arctic fox. Université Laval den survey guide: openings "round or slightly oval, measuring 15-20 cm in diameter"; ADW: 4-8 entrances.
    arctic_fox: {width: [15, 20], height: [15, 20], shape: "round", spoil: 1, entrances: 4, body: 0.55},
    // Swift fox. USDA FEIS: openings "oval or key-shaped", mean 19 cm wide by 22 cm high, 1-4 a den.
    swift_fox: {width: [19, 19], height: [22, 22], shape: "tall", spoil: 1, entrances: 2, body: 0.45},
    // European badger. NatureScot "Badgers and Development": "a flattened arch shape around 20–30cm high by 25–35cm wide", 6-12 holes typical; DAERA: spoil "much larger" and coarser than a fox's or a rabbit's.
    badger: {width: [25, 35], height: [20, 30], shape: "arch", spoil: 3, entrances: 4, body: 0.75},
    // American badger. UTEP Laboratory for Environmental Biology: "roughly elliptical entrance about 20-30 cm in diameter", "a large mound of earth surrounds the hole".
    american_badger: {width: [20, 30], shape: "wide", spoil: 3, entrances: 2, body: 0.65},
    // Common wombat. Tunnel cross-section 916.7 cm² (McIlroy et al. 1981, in White's table); San Diego Zoo: "elliptical in cross-section (width > height)", single-entrance burrows, the soil left outside as a ramp.
    wombat: {area: 916.7, shape: "wide", spoil: 3, entrances: 1, body: 0.95},
    // Southern hairy-nosed wombat. Tunnel cross-section 754.4 cm² (Flösser 1984, in White's table); warrens of 1 to 28 entrances (Journal of Zoology).
    hairy_nosed_wombat: {area: 754.4, shape: "wide", spoil: 3, entrances: 2, body: 0.9},
    // Aardvark. Mammalian Species 300: the entrance "about 40 to 50 cm in diameter", 15 of 25 burrows with one entrance; the subsoil thrown out round it.
    aardvark: {width: [40, 50], height: [40, 50], shape: "round", spoil: 2, entrances: 1, body: 1.05},
    // Black-tailed prairie dog. Mammalian Species 535: "10 to 30 cm in diameter at the entrances"; dome craters "2–3 m" across and "no higher than 0.2–0.3 m"; one or two entrances a burrow.
    prairie_dog: {width: [10, 30], shape: "mound", spoil: 0, mound: {height: [20, 30], across: [200, 300]}, entrances: 2, body: 0.34},
    // Groundhog. UConn Extension: main entrance "ten to twelve inch in diameter hole with a mound of soil next to it"; Mammalian Species 591: a plunge hole besides.
    groundhog: {width: [25, 30], shape: "round", spoil: 2, entrances: 2, body: 0.43},
    // Marmots. The alpine marmot's own was not found: the Himalayan marmot's, a relative (Ecology and Evolution 2021): oval entrances 28.6 by 23.0 cm, a mound of about 2 m².
    marmot: {width: [23, 29], shape: "round", spoil: 2, entrances: 1, body: 0.5},
    // Banner-tailed kangaroo rat. Mammalian Species 311: entrances "10 to 15 cm in diameter", "three to 12 openings in each mound", the earth "thrown out fan-wise". (Its 4 m mound is not drawn.)
    kangaroo_rat: {width: [10, 15], shape: "round", spoil: 2, entrances: 3, body: 0.14},
    // Meerkat. Mammalian Species 483: "Entrance holes, 15 cm in diameter, are dug at 40° angle to the soil surface", about 15 a burrow; shared with Cape ground squirrels and yellow mongooses.
    meerkat: {width: [15, 15], shape: "round", spoil: 1, entrances: 4, body: 0.3},
    // Springhare. Tunnel cross-section 240.5 cm² (Butynski and Mattingly 1979, in White's table); up to ten entrances (Handbook of the Mammals of the World 6).
    springhare: {area: 240.5, shape: "round", spoil: 1, entrances: 3, body: 0.4},
    // Greater bilby. Journal of the Royal Society of Western Australia 91: entrances "about 300 mm high and 250 mm wide", the mound "spread up to 1.5 m".
    bilby: {width: [25, 25], height: [30, 30], shape: "tall", spoil: 3, entrances: 1, body: 0.42},
    // Nine-banded armadillo. Mammalian Species 162: burrows "averaged 17 cm in diameter"; University of Arkansas Extension: 7 to 8 inches.
    armadillo: {width: [17, 20], shape: "round", spoil: 1, entrances: 1, body: 0.45},
    // Giant armadillo. Handbook of the Mammals of the World 8: "semicircular, 41-47 cm wide, and 30-37 cm high".
    giant_armadillo: {width: [41, 47], height: [30, 37], shape: "arch", spoil: 1, entrances: 1, body: 0.85},
    // Pichi. Handbook of the Mammals of the World 8: "Single, dome-shaped burrow entrance c.15 cm wide and 8 cm high".
    pichi: {width: [15, 15], height: [8, 8], shape: "arch", spoil: 1, entrances: 1, body: 0.3},
    // Gopher and desert tortoises. Florida FWC: "half-moon shaped entrances", "2.5-15 inches wide"; UF/IFAS: "approximately the same width as the length of the tortoise"; FEIS: the apron up to 2 m across.
    tortoise: {width: [6, 38], perBody: 1, shape: "arch", spoil: 3, entrances: 1, body: 0.29},
    // African penguin. San Diego Zoo (Frost et al. 1976): mean entrance 32.6 cm wide by 18.2 cm high.
    penguin: {width: [33, 33], height: [18, 18], shape: "wide", spoil: 1, entrances: 1, body: 0.65},
    // Brown kiwi. New Zealand Journal of Ecology: "a single well-concealed entrance, approximately 14cm wide by 12 cm high".
    kiwi: {width: [14, 14], height: [12, 12], shape: "round", spoil: 0, entrances: 1, body: 0.4},
    // Platypus. Wildlife Queensland: "Burrow entrances in banks are typically 10–15 cm in diameter".
    platypus: {width: [10, 15], shape: "round", spoil: 0, entrances: 1, body: 0.36},
    // Gray wolf. Murie, The Wolves of Mount McKinley: two dens' entrances 16 by 21 and 15 by 20 inches, "a large mound of dirt at its mouth".
    wolf: {width: [51, 53], height: [38, 41], shape: "wide", spoil: 3, entrances: 1, body: 1.3},
    // Coyote. USDA FEIS: dens "usually about 1 foot (0.3 m) in diameter", usually more than one entrance.
    coyote: {width: [30, 30], shape: "round", spoil: 1, entrances: 2, body: 0.9},
    // Brown bear, a dug den. fRI Research (Alberta): "Entrance 0.4-1.5m x 0.3-1.1m", the debris below it.
    brown_bear: {width: [40, 150], height: [30, 110], shape: "wide", spoil: 2, entrances: 1, body: 2.15},
    // American black bear, an underground den. Five Minnesota dens (PMC7401642): 53-77 cm wide by 29-55 cm high.
    black_bear: {width: [53, 77], height: [29, 55], shape: "wide", spoil: 2, entrances: 1, body: 1.5},
    // Striped hyena. Mammalian Species 150: one lair's opening "0.4 m in diameter", wider than high.
    hyena: {width: [40, 40], shape: "wide", spoil: 1, entrances: 1, body: 1.05},
    // Aardwolf. Mammalian Species 363: "oval-shaped, about 32 cm high and 42 cm wide at the entrance", usually single.
    aardwolf: {width: [42, 42], height: [32, 32], shape: "wide", spoil: 1, entrances: 1, body: 0.65},
    // Atlantic puffin. Harris (ITE Occasional Paper 10): the entrance "usually wider (c. 25 cm)" than the tunnel, which is 17-20 by 10-12 cm; the soil within 50 cm of it.
    puffin: {width: [25, 25], shape: "wide", spoil: 2, entrances: 1, body: 0.3},
    // Sand martin (bank swallow). Four Turkish colonies (PMC10668749): openings 5.4-6.4 cm wide by 3.4-3.8 cm high.
    sand_martin: {width: [5.4, 6.4], height: [3.4, 3.8], shape: "wide", spoil: 0, entrances: 1, body: 0.13},
    // Common kingfisher. BBC Wildlife: "The tunnel is just 5cm wide"; Bangladesh Journal of Zoology: 3.8-5 cm across, 7.7-10 cm high.
    kingfisher: {width: [3.8, 5], height: [7.7, 10], shape: "tall", spoil: 0, entrances: 1, body: 0.165},
    // Estimates (no entrance measured; each digs, by the source named): White's allometry from its own mass.
    // Fennec fox. Mammalian Species 714: "The fennec digs its own burrows"; one entrance to fifteen.
    fennec: {allometry: true, shape: "round", spoil: 1, entrances: 2, body: 0.38},
    // Bat-eared fox. Animal Diversity Web: dens "dug by the foxes themselves or those left by other animals such as aardvarks", "multiple entrances".
    bat_eared_fox: {allometry: true, shape: "round", spoil: 1, entrances: 2, body: 0.55},
    // Honey badger. Mammalian Species 721: "dens excavated by themselves, or abandoned burrows of porcupines".
    honey_badger: {allometry: true, shape: "round", spoil: 1, entrances: 1, body: 0.68},
    // The owner, 2026-11-30 ("whatever you recommend"): the wild diggers with no entrance of their own in this table had
    // no hole at all. Sized by White's allometry from each one's own mass, said so (`estimate`); the species are the
    // coordinator's pick of known burrow diggers, not sourced one by one (docs/ark/burrow-sizes.md).
    // Small mammals, mongooses, wild canids and the like: a round hole with a little spoil.
    digger: {allometry: true, shape: "round", spoil: 1, entrances: 2, body: 0.4},
    // Lizards, the tuatara and the burrowing crocodilians: a low, wide mouth, more earth thrown out.
    digger_wide: {allometry: true, shape: "wide", spoil: 2, entrances: 1, body: 0.5},
    // Spiders, scorpions, crabs and mole crickets: one small hole, no heap to speak of.
    small_hole: {allometry: true, shape: "round", spoil: 0, entrances: 1, body: 0.06}
};

/** The wild diggers sized by the allometry (the owner, 2026-11-30). */
const DIGGERS = /^(african-wild-dog|arctic-ground-squirrel|baluchistan-pygmy-jerboa|banded-mongoose|black-footed-cat|brush-tailed-mulgara|bush-dog|bushy-tailed-mongoose|cairo-spiny-mouse|cape-golden-mole|cliff-chipmunk|common-cusimanse|common-dwarf-mongoose|common-tenrec|coypu|crest-tailed-mulgara|culpeo|damaraland-mole-rat|desert-dormouse|desert-hedgehog|desert-kangaroo-rat|desert-pocket-mouse|dhole|eastern-quoll|egyptian-mongoose|ethiopian-wolf|giant-kangaroo-rat|golden-jackal|gray-fox|greater-fairy-armadillo|hispaniolan-solenodon|hog-badger|island-fox|javan-ferret-badger|kakarratul|kowari|lesser-egyptian-jerboa|long-eared-hedgehog|long-eared-jerboa|malagasy-giant-rat|malayan-porcupine|meadow-vole|merriams-kangaroo-rat|middle-east-blind-mole-rat|naked-mole-rat|northern-collared-lemming|ords-kangaroo-rat|patagonian-mara|plateau-zokor|raccoon-dog|ring-tailed-vontsira|sand-cat|screaming-hairy-armadillo|spinifex-hopping-mouse|star-nosed-mole|stoat|sumatran-bamboo-rat|tasmanian-devil|tibetan-fox|zorilla)$/;
const WIDE_DIGGERS = /^(desert-iguana|gila-monster|red-tegu|rhinoceros-iguana|anegada-rock-iguana|ornate-spiny-tailed-lizard|sahara-spiny-tailed-lizard|indonesian-blue-tongued-skink|sri-lankan-skink|mexican-mole-lizard|chinese-alligator|mugger-crocodile|tuatara)$/;
const SMALL_HOLES = /^(burgundy-goliath-birdeater|chaco-golden-knee-tarantula|red-kneed-tarantula|carolina-wolf-spider|tunnelweb-spider|ladybird-spider|giant-forest-scorpion|malaysian-forest-scorpion|christmas-island-red-crab|semaphore-crab|mangrove-crab|vampire-crab|rainbow-crab|swamp-forest-crab|european-mole-cricket|southern-mole-cricket)$/;

/** A rabbit by any breed's name: the domestic breeds are the European rabbit, and dig as it does. */
const RABBITS = /^(european|domestic|californian|dutch|english-angora|flemish-giant|french-lop|harlequin|havana|holland-lop|jersey-wooly|lionhead|lop|mini-lop|mini-rex|netherland-dwarf|new-zealand-white|rex|silver-fox)-rabbit$|^mini-lop$/;

/**
 * Which kind each species is: its slug (or a pattern it matches; the first match wins), and whether the burrow is
 * another animal's that it lives in (`borrowed`: drawn its maker's size, whatever the lodger's).
 */
const BURROW_SPECIES: Array<[pattern: RegExp, kind: string, borrowed?: boolean]> = [
    [RABBITS, "rabbit"],
    [/^red-fox$/, "red_fox"],
    [/^arctic-fox$/, "arctic_fox"],
    [/^swift-fox$/, "swift_fox"],
    [/^fennec-fox$/, "fennec"],
    [/^bat-eared-fox$/, "bat_eared_fox"],
    [/^european-badger$/, "badger"],
    [/^american-badger$/, "american_badger"],
    [/^honey-badger$/, "honey_badger"],
    [/^common-wombat$/, "wombat"],
    // (The northern's own entrance was not found: its southern relative's.)
    [/^(southern|northern)-hairy-nosed-wombat$/, "hairy_nosed_wombat"],
    [/^aardvark$/, "aardvark"],
    // (San Diego Zoo: warthogs "do not dig their own burrows", they shelter in aardvarks'; Mammalian Species 788: the Cape porcupine "either digs burrows or occupies burrows of aardvarks".)
    [/^(common-warthog|southern-african-porcupine)$/, "aardvark", true],
    [/^black-tailed-prairie-dog$/, "prairie_dog"],
    [/^groundhog$/, "groundhog"],
    [/^(alpine|hoary)-marmot$/, "marmot"],
    // (Mammalian Species 832: a corsac's den is often a marmot's burrow, altered.)
    [/^corsac-fox$/, "marmot", true],
    [/^banner-tailed-kangaroo-rat$/, "kangaroo_rat"],
    [/^meerkat$/, "meerkat"],
    // (Mammalian Species 432 and 781: yellow mongooses and Cape ground squirrels share these burrow clusters with meerkats.)
    [/^(yellow-mongoose|cape-ground-squirrel)$/, "meerkat", true],
    [/^springhare$/, "springhare"],
    [/^greater-bilby$/, "bilby"],
    [/^nine-banded-armadillo$/, "armadillo"],
    [/^giant-armadillo$/, "giant_armadillo"],
    [/^pichi-armadillo$/, "pichi"],
    [/^(gopher|mojave-desert)-tortoise$/, "tortoise"],
    // (The Humboldt penguin's own was not found: the African penguin's, of its genus.)
    [/^(african|humboldt)-penguin$/, "penguin"],
    [/kiwi$/, "kiwi"],
    [/^platypus$/, "platypus"],
    [/^(gray|eurasian)-wolf$/, "wolf"],
    [/^coyote$/, "coyote"],
    [/^brown-bear$/, "brown_bear"],
    [/^american-black-bear$/, "black_bear"],
    [/^striped-hyena$/, "hyena"],
    [/^aardwolf$/, "aardwolf"],
    [/^atlantic-puffin$/, "puffin"],
    [/^(bank-swallow|sand-martin)$/, "sand_martin"],
    [/^common-kingfisher$/, "kingfisher"],
    // (The owner, 2026-11-30.) Lodgers in another's burrow: the black-footed ferret in prairie dogs', Pallas's cat in
    // marmots', the cottontails in a woodchuck's over winter, the indigo snake and the gopher frog in tortoises'.
    [/^black-footed-ferret$/, "prairie_dog", true],
    [/^pallass-cat$/, "marmot", true],
    [/^(eastern|desert)-cottontail$/, "groundhog", true],
    [/^(eastern-indigo-snake|dusky-gopher-frog)$/, "tortoise", true],
    [/^(sulcata|russian)-tortoise$/, "tortoise"],
    [DIGGERS, "digger"],
    [WIDE_DIGGERS, "digger_wide"],
    [SMALL_HOLES, "small_hole"]
];

const kindOf = new Map<string, {kind: string; borrowed: boolean} | null>();

function rowOf(slug: string): {kind: string; borrowed: boolean} | null {
    let found = kindOf.get(slug);
    if (found === undefined) {
        const match = BURROW_SPECIES.find(([pattern]) => pattern.test(slug));
        found = match ? {kind: match[1], borrowed: Boolean(match[2])} : null;
        kindOf.set(slug, found);
    }
    return found;
}

/** A species' kind of burrow, or null: it has no dug way in. */
export function burrowKindOf(slug: string): string | null {
    return rowOf(slug)?.kind ?? null;
}

/** A way in, sized: its width and height (m), its shape, its spoil, its mound, how many holes; `estimate`: sized by the allometry, not measured. */
export type BurrowSpec = {kind: string; width: number; height: number; shape: BurrowShape; spoil: 0 | 1 | 2 | 3; mound: {height: number; radius: number} | null; entrances: number; estimate?: boolean};

const middle = (range: [number, number], t: number) => range[0] + (range[1] - range[0]) * t;
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * White, C. R. (2005), "The allometry of burrow geometry", Journal of Zoology 265: 395–403: across 96 species (mammals,
 * reptiles, frogs, fish, spiders, scorpions, crickets, crabs) a burrow's cross-section is `1.34 M^0.65` cm², M the
 * digger's mass in grams (r² = 0.95). The coefficients are from the author's thesis chapter of the same title; the
 * journal's own page was not read.
 */
export function allometricArea(massGrams: number): number {
    return 1.34 * Math.pow(massGrams, 0.65);
}

/** The mass (g) the catalogue's own allometry gives a body of this length (`stats.ts` lengthFromMass, turned round). */
function massOfLength(length: number): number {
    return 1000 * Math.pow(length / 0.33, 3);
}

/** The width (cm) of a mouth of a shape whose opening has this cross-section (cm²): an ellipse as high over its width as the shape. */
function widthOfArea(area: number, shape: BurrowShape): number {
    return Math.sqrt(area / ((Math.PI / 4) * SHAPE_ASPECT[shape]));
}

/**
 * The way in of an animal `length` metres long (its body, `arkBody(...).metres`), or null when its kind has none. A
 * measured entrance is the source's range: the middle for an animal the size of the one measured, toward its ends
 * for a smaller or a bigger one of its kind (a dwarf rabbit's hole against a Flemish giant's), never outside it. A
 * lodger's is its host's.
 */
export function burrowSpecOf(slug: string, length: number): BurrowSpec | null {
    const found = rowOf(slug);
    if (!found) return null;
    const row = BURROW_KINDS[found.kind];
    const body = found.borrowed ? row.body : length;
    // Half the range either side of the measured animal's size: ±40% in body length spans it.
    const t = clamp(0.5 + (body / row.body - 1) / 0.8, 0, 1);
    let width: number;
    let height: number;
    if (row.width) {
        width = row.perBody ? clamp(body * 100 * row.perBody, row.width[0], row.width[1]) : middle(row.width, t);
        height = row.height ? middle(row.height, t) : width * SHAPE_ASPECT[row.shape];
    } else {
        // A cross-section grows with mass as White's regression has it (M^0.65), mass as the cube of length.
        const area = row.area ? row.area * clamp(Math.pow(body / row.body, 1.95), 0.7, 1.4) : allometricArea(massOfLength(body));
        width = widthOfArea(area, row.shape);
        // An estimate never wider than the body allows: mass from length overrates a long, tailed body (a 3.2 m mugger
        // came out 1.3 m across); a third of its length, a quarter for the long-tailed reptiles.
        if (row.allometry) width = Math.min(width, body * 100 * (found.kind === "digger_wide" ? 0.25 : 0.35));
        height = width * SHAPE_ASPECT[row.shape];
    }
    return {
        kind: found.kind,
        width: width / 100,
        height: height / 100,
        shape: row.shape,
        spoil: row.spoil,
        mound: row.mound ? {height: middle(row.mound.height, t) / 100, radius: middle(row.mound.across, t) / 200} : null,
        entrances: row.entrances,
        ...(row.allometry ? {estimate: true} : {})
    };
}

/**
 * A rock den's gap (m across) for an animal `length` metres long: a crevice is not dug, so it is as wide as what
 * squeezes into it, a little over its body's width (about a quarter of its length), within what a crevice between the
 * scene's rocks can be.
 */
export function rockGap(length: number): number {
    return Math.min(Math.max(length * 0.3, 0.05), 0.9);
}
