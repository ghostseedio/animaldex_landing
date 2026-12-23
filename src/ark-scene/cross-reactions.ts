/**
 * Cross-species reactions (lane LOOK for coordinator 70, owner 2026-12-05: "do all gaps", "do animals chase each other,
 * like birds"): what one kind does when it meets another near the camera, by data and cited behaviour, visual and
 * sound only. Nothing here decides a meal, a fight or a move of the shared layer: every reaction is an offset inside
 * the reactive envelope (`reactive.ts` `reactiveEnvelope`), a look, a stance and a call from the kind's own bank (the
 * held banks never play: `held-sound-banks.ts`).
 *
 * The roles come from the DB's families (`species_taxonomy`, read 2026-12-05), kept to the kinds aboard
 * (`behaviours.json`); a role names the family it was taken from. The rules (`CROSS_RULES`) carry their citation, the
 * call they make and the closest existing clip, and the pose ANIMATIONS is asked for where none fits.
 *
 * Pure: the paths are functions of the pair's seed and the time, the same for every viewer of the same frame.
 */
import type {ArkCallType} from "@/lib/ark-call-context";

// MARK: Roles

/** The kinds in each role (Ark slugs). Families from the DB, kept to the kinds aboard. */
const ROLE_SLUGS = {
    dog: "domestic-dog akita australian-cattle-dog australian-shepherd basenji basset-hound beagle bernese-mountain-dog border-collie boston-terrier boxer bulldog cavalier-king-charles-spaniel chihuahua cocker-spaniel dachshund smooth-haired-dachshund dalmatian doberman-pinscher french-bulldog german-shepherd great-dane kangal labrador-retriever maltese miniature-schnauzer newfoundland-dog papillon pembroke-welsh-corgi pomeranian poodle pug rottweiler samoyed shiba-inu siberian-husky weimaraner yorkshire-terrier american-pit-bull-terrier goldendoodle village-dog-black village-dog-black-tan village-dog-brown village-dog-fawn village-dog-white village-dog-white-tan",
    cat: "abyssinian-cat american-curl-cat american-shorthair-cat bengal-cat birman-cat burmese-cat cornish-rex-cat devon-rex-cat domestic-cat domestic-longhair-cat exotic-shorthair-cat maine-coon-cat manx-cat norwegian-forest-cat oriental-shorthair-cat persian-cat ragdoll-cat russian-blue-cat savannah-cat scottish-fold-cat selkirk-rex-cat siamese-cat siberian-cat sphynx-cat tonkinese-cat turkish-van-cat",
    fox: "arctic-fox bat-eared-fox corsac-fox crab-eating-fox culpeo darwins-fox fennec-fox gray-fox island-fox red-fox swift-fox tibetan-fox raccoon-dog golden-jackal coyote",
    hunter: "african-wild-dog dhole gray-wolf eurasian-wolf ethiopian-wolf red-wolf coyote golden-jackal spotted-hyena striped-hyena african-lion bengal-tiger indochinese-tiger malayan-tiger sumatran-tiger amur-leopard persian-leopard jaguar cougar cheetah snow-leopard clouded-leopard sunda-clouded-leopard",
    bigCat: "african-lion bengal-tiger indochinese-tiger malayan-tiger sumatran-tiger amur-leopard persian-leopard jaguar cougar cheetah snow-leopard clouded-leopard sunda-clouded-leopard",
    treeSquirrel: "american-red-squirrel black-giant-squirrel eastern-gray-squirrel finlaysons-squirrel fox-squirrel giant-malabar-squirrel plantain-squirrel prevosts-squirrel red-squirrel",
    corvid: "alpine-chough american-crow azure-winged-magpie black-billed-magpie california-scrub-jay carrion-crow chihuahuan-raven clarks-nutcracker common-green-magpie common-raven eurasian-jay eurasian-magpie florida-scrub-jay green-jay hawaiian-crow house-crow jackdaw new-caledonian-crow pied-crow pinyon-jay rook spotted-nutcracker",
    songbird: "blue-tit coal-tit great-tit marsh-tit willow-tit domestic-canary eurasian-bullfinch european-goldfinch european-greenfinch house-finch purple-finch red-crossbill american-robin common-blackbird fieldfare mistle-thrush orange-headed-thrush redwing rufous-bellied-thrush song-thrush european-robin european-stonechat oriental-magpie-robin seychelles-magpie-robin whinchat white-rumped-shama eurasian-tree-sparrow house-sparrow eastern-phoebe great-kiskadee masked-water-tyrant northern-mockingbird great-tailed-grackle greater-antillean-grackle red-winged-blackbird western-meadowlark cactus-wren carolina-wren house-wren sedge-wren bank-swallow barn-swallow chilean-swallow cliff-swallow welcome-swallow red-breasted-nuthatch andean-sparrow dark-eyed-junco song-sparrow northern-cardinal painted-bunting ovenbird palm-warbler eurasian-blackcap garden-warbler common-chiffchaff willow-warbler new-zealand-bellbird tui black-capped-bulbul red-vented-bulbul yellow-vented-bulbul forest-wagtail grey-wagtail western-yellow-wagtail ruby-throated-hummingbird rivolis-hummingbird xantuss-hummingbird",
    raptor: "african-fish-eagle african-harrier-hawk bald-eagle bateleur black-shouldered-kite brahminy-kite common-buzzard coopers-hawk crested-serpent-eagle crowned-eagle eurasian-sparrowhawk galapagos-hawk golden-eagle harpy-eagle harriss-hawk martial-eagle mississippi-kite oriental-honey-buzzard philippine-eagle red-kite red-tailed-hawk roadside-hawk stellers-sea-eagle steppe-eagle swallow-tailed-kite swamp-harrier wedge-tailed-eagle white-bellied-sea-eagle zone-tailed-hawk american-kestrel collared-falconet common-kestrel peregrine-falcon osprey barred-eagle-owl blakistons-fish-owl boobook-owl brown-wood-owl buffy-fish-owl burrowing-owl eastern-screech-owl elf-owl eurasian-eagle-owl great-gray-owl great-horned-owl little-owl long-eared-owl northern-hawk-owl short-eared-owl snowy-owl spectacled-owl spotted-wood-owl sunda-scops-owl tawny-owl barn-owl masked-owl",
    waterfowl: "andean-goose bar-headed-goose barnacle-goose black-necked-swan black-swan canada-goose coscoroba-swan domestic-goose egyptian-goose emperor-goose greylag-goose mute-swan nene red-breasted-goose snow-goose trumpeter-swan upland-goose whooper-swan",
    primate: "black-howler-monkey mantled-howler-monkey woolly-monkey common-marmoset cotton-top-tamarin emperor-tamarin golden-headed-lion-tamarin golden-lion-tamarin pygmy-marmoset bolivian-squirrel-monkey squirrel-monkey tufted-capuchin white-faced-capuchin barbary-macaque celebes-crested-macaque de-brazzas-monkey diana-monkey drill dusky-leaf-monkey francois-langur gees-golden-langur gelada golden-snub-nosed-monkey hamadryas-baboon japanese-macaque javan-surili kipunji lion-tailed-macaque long-tailed-macaque mandrill northern-pig-tailed-macaque olive-baboon patas-monkey proboscis-monkey red-shanked-douc roloway-monkey silvery-lutung stump-tailed-macaque toque-macaque tufted-gray-langur vervet-monkey bonobo bornean-orangutan chimpanzee mountain-gorilla sumatran-orangutan tapanuli-orangutan western-gorilla western-lowland-gorilla hoolock-gibbon lar-gibbon northern-white-cheeked-gibbon siamang silvery-gibbon black-and-white-ruffed-lemur eastern-lesser-bamboo-lemur greater-bamboo-lemur ring-tailed-lemur coquerels-sifaka indri verreauxs-sifaka bald-uakari coppery-titi-monkey red-bellied-titi white-faced-saki",
    snake: "mole-viper arabian-sand-boa boa-constrictor emerald-tree-boa green-anaconda madagascar-ground-boa yellow-anaconda asian-vine-snake boomslang common-rat-snake common-wolf-snake corn-snake dice-snake dione-ratsnake eastern-indigo-snake eastern-rat-snake false-water-cobra korean-rat-snake ladder-snake mangrove-snake milk-snake paradise-flying-snake red-sided-garter-snake rhinoceros-rat-snake western-hognose-snake black-mamba chinese-cobra egyptian-cobra king-cobra monocled-cobra tentacled-snake african-rock-python ball-python boelens-python burmese-python green-tree-python indian-rock-python reticulated-python common-madagascar-cat-snake madagascar-hognose-snake sunbeam-snake bushmaster desert-horned-viper eyelash-viper flat-nosed-pit-viper gaboon-viper golden-lancehead mangshan-pit-viper pigmy-rattlesnake rhinoceros-viper sidewinder sundas-pit-viper western-diamondback-rattlesnake",
    equid: "domestic-horse grevys-zebra kiang mountain-zebra onager plains-zebra domestic-donkey",
    elephant: "african-bush-elephant african-forest-elephant asian-elephant bornean-pygmy-elephant sri-lankan-elephant",
    klepto: "black-headed-gull ring-billed-gull silver-gull yellow-legged-gull great-skua great-frigatebird magnificent-frigatebird",
    territorial: "european-robin american-robin forest-wagtail grey-wagtail western-yellow-wagtail ruby-throated-hummingbird rivolis-hummingbird xantuss-hummingbird bee-hummingbird black-crested-coquette horned-sungem marvellous-spatuletail sword-billed-hummingbird african-pygmy-kingfisher belted-kingfisher common-kingfisher malachite-kingfisher oriental-dwarf-kingfisher pied-kingfisher sacred-kingfisher white-throated-kingfisher loggerhead-shrike broad-bodied-chaser scarlet-skimmer common-bluetail red-admiral tropical-carpenter-bee",
    courtChase: "barn-swallow european-roller lilac-breasted-roller northern-lapwing red-billed-tropicbird red-tailed-tropicbird",
    carrion: "andean-condor black-vulture california-condor king-vulture turkey-vulture bearded-vulture cinereous-vulture hooded-vulture lappet-faced-vulture white-backed-vulture white-headed-vulture white-rumped-vulture common-raven chihuahuan-raven carrion-crow american-crow pied-crow house-crow marabou-stork crested-caracara striated-caracara",
    herd: "pronghorn alpaca bactrian-camel dromedary-camel guanaco llama vicuna giraffe okapi bawean-deer chital elk fallow-deer hog-deer indian-muntjac javan-rusa-deer marsh-deer moose mule-deer pere-davids-deer red-deer reevess-muntjac reindeer roe-deer sambar-deer sika-deer southern-pudu tufted-deer water-deer white-tailed-deer domestic-horse grevys-zebra kiang mountain-zebra onager plains-zebra addax african-forest-buffalo alpine-ibex american-bison arabian-oryx argali banteng barbary-sheep bharal bighorn-sheep black-lechwe blackbuck blesbok bontebok cape-buffalo chamois chiru common-eland dall-sheep dama-gazelle gaur gemsbok gerenuk giant-eland goitered-gazelle greater-kudu himalayan-tahr hirola impala lesser-kudu markhor marco-polo-sheep mountain-goat mountain-nyala mountain-reedbuck musk-ox nile-lechwe nilgai nilgiri-tahr nubian-ibex nyala puku red-hartebeest roan-antelope sable-antelope saiga-antelope scimitar-horned-oryx siberian-ibex sitatunga southern-lechwe springbok takin topi ugandan-kob urial walia-ibex water-buffalo waterbuck wild-yak blue-wildebeest east-african-oryx domestic-sheep domestic-goat alpine-goat angora-goat angus-cattle ankole-watusi-cattle ayrshire-cattle belted-galloway-cattle black-bengal-goat brahman-cattle brangus-cattle brown-swiss-cattle cashmere-goat charolais-cattle cheviot-sheep clun-forest-sheep dexter-cattle domestic-donkey dorper-sheep dorset-sheep east-friesian-sheep garut-sheep golden-guernsey-goat guernsey-cattle hereford-cattle highland-cattle holstein-friesian icelandic-sheep jacob-sheep jersey-cattle kiko-goat lamancha-goat leicester-longwool-sheep limousin-cattle lincoln-sheep merino-sheep myotonic-goat nigerian-dwarf-goat nubian-goat oberhasli-goat ouessant-sheep pygmy-goat pygora-goat romney-sheep saanen-goat shetland-sheep shorthorn-cattle simmental-cattle southdown-sheep suffolk-sheep texas-longhorn-cattle texel-sheep toggenburg-goat valais-blacknose-sheep wagyu-cattle zebu",
    livestock: "alpaca alpine-goat american-landrace-pig angora-goat angus-cattle ankole-watusi-cattle ayrshire-cattle belted-galloway-cattle berkshire-pig black-bengal-goat brahman-cattle brangus-cattle brown-swiss-cattle cashmere-goat charolais-cattle cheviot-sheep clun-forest-sheep dexter-cattle domestic-donkey domestic-goat domestic-horse domestic-pig domestic-sheep dorper-sheep dorset-sheep duroc-pig east-friesian-sheep garut-sheep gloucestershire-old-spot-pig golden-guernsey-goat guernsey-cattle hampshire-pig hereford-cattle highland-cattle holstein-friesian icelandic-sheep jacob-sheep jersey-cattle kiko-goat kunekune-pig lamancha-goat landrace-pig large-black-pig leicester-longwool-sheep limousin-cattle lincoln-sheep llama mangalitsa-pig meishan-pig merino-sheep mulefoot-pig myotonic-goat nigerian-dwarf-goat nubian-goat oberhasli-goat ouessant-sheep pot-bellied-pig pygmy-goat pygora-goat romney-sheep saanen-goat shetland-sheep shorthorn-cattle simmental-cattle southdown-sheep spotted-pig suffolk-sheep tamworth-pig texas-longhorn-cattle texel-sheep toggenburg-goat valais-blacknose-sheep wagyu-cattle water-buffalo yorkshire-pig zebu",
} as const;

export type CrossRole = keyof typeof ROLE_SLUGS;

/**
 * Where each role comes from:
 * - dog, cat: the domestic Canidae and Felidae breeds; fox: the foxes, jackals, the coyote and the raccoon dog
 *   (Canidae); hunter: the big Canidae, the hyenas (Hyaenidae) and the big cats; bigCat: Panthera, Acinonyx, Puma,
 *   Neofelis (Felidae);
 * - treeSquirrel: the tree squirrels of Sciuridae (Sciurini, Callosciurini, Ratufa);
 * - corvid: Corvidae; songbird: the small passerines that mob (Paridae, Fringillidae, Turdidae, Muscicapidae,
 *   Passeridae, Tyrannidae, Mimidae, Icteridae, Troglodytidae, Hirundinidae, Sittidae, Passerellidae, Cardinalidae,
 *   Parulidae, Sylviidae, Phylloscopidae, Meliphagidae, Pycnonotidae, Motacillidae) and three Trochilidae;
 * - raptor: Accipitridae (not the vultures), Falconidae (not the caracaras), Pandionidae, Strigidae, Tytonidae;
 * - waterfowl: the geese and swans of Anatidae; primate: the diurnal Primates (not Lorisidae, Galagidae, Tarsiidae,
 *   Daubentoniidae, Cheirogaleidae); snake: Boidae, Colubridae, Elapidae, Viperidae, Pythonidae, Homalopsidae,
 *   Pseudoxyrhophiidae, Atractaspididae, Xenopeltidae;
 * - equid: Equidae; elephant: Elephantidae; herd: Bovidae, Cervidae, Equidae, Camelidae, Giraffidae, Antilocapridae
 *   and the farm breeds (not pigs); livestock: the farm breeds of Bovidae, Suidae, Equidae and Camelidae;
 * - klepto: the gulls of Laridae, Stercorariidae, Fregatidae; carrion: Cathartidae, the vultures of Accipitridae, the
 *   ravens and crows of Corvidae, the marabou (Ciconiidae), the caracaras (Falconidae);
 * - territorial: robins (Muscicapidae, Turdidae), wagtails (Motacillidae), Trochilidae, Alcedinidae (not the
 *   kookaburra), and the kinds whose own text says they chase rivals off (`behaviour-recipes.json`: loggerhead shrike,
 *   chaser and skimmer dragonflies, bluetail, red admiral, carpenter bees);
 * - courtChase: the kinds whose own text names a courtship chase (barn swallow, the rollers, northern lapwing, the
 *   tropicbirds).
 */
const ROLE_SETS = new Map<CrossRole, ReadonlySet<string>>();
export function hasRole(slug: string, role: CrossRole): boolean {
    let set = ROLE_SETS.get(role);
    if (!set) {
        set = new Set(ROLE_SLUGS[role].split(" "));
        ROLE_SETS.set(role, set);
    }
    return set.has(slug);
}
export function roleSlugs(role: CrossRole): readonly string[] {
    return ROLE_SLUGS[role].split(" ");
}
export const CROSS_ROLES = Object.keys(ROLE_SLUGS) as CrossRole[];

// MARK: Rules

export type CrossRuleId =
    | "dog_bark"
    | "dog_chase"
    | "dog_meet"
    | "dog_birds"
    | "cat_arch"
    | "cat_flee"
    | "mob"
    | "klepto"
    | "waterfowl_guard"
    | "primate_snake"
    | "primate_cat_alarm"
    | "herd_bunch"
    | "elephant_charge"
    | "equid_kick"
    | "flush"
    | "wary_watch"
    | "head_up"
    | "allogroom"
    | "carrion_gather"
    | "squirrel_scold"
    | "livestock_follow"
    | "territorial_chase"
    | "court_chase"
    | "play_chase"
    | "squirrel_spiral";

export type CrossRule = {
    what: string;
    cite: string;
    /** The call it makes (its own bank), or none. */
    voice: ArkCallType | null;
    /** The closest clip it plays now. */
    clip: string;
    /** The pose asked of ANIMATIONS, where no clip fits. */
    wants?: string;
};

export const CROSS_RULES: Record<CrossRuleId, CrossRule> = {
    dog_bark: {what: "a dog barks at a cat, a tree squirrel, a fox, an unfamiliar dog or a person passing, facing it", cite: "Yin 2002 (disturbance barks); Pongrácz et al. 2005", voice: "warning", clip: "idle, head on it", wants: "dog bark lunge (front down, head thrust on each bark)"},
    dog_chase: {what: "a dog runs at a cat, a squirrel or a fox to the end of its envelope, barking", cite: "Coppinger & Coppinger 2001 (the chase motor pattern)", voice: "warning", clip: "run"},
    dog_meet: {what: "two dogs circle nose to tail; familiar ones play-bow and chase, unfamiliar ones stiffen and bark", cite: "Bekoff 1995 (play bows); Bradshaw & Nott 1995 (anogenital sniffing)", voice: "warning", clip: "walk, then the play crouch", wants: "dog play bow (front down, rump up, tail wagging)"},
    dog_birds: {what: "a dog dashes at birds on the ground (they flush)", cite: "Banks & Bryant 2007 (dogs flush ground birds)", voice: null, clip: "run"},
    cat_arch: {what: "a cat side-on to a dog, back arched, fur up, hissing", cite: "Leyhausen 1979 (the defensive arch)", voice: "warning", clip: "idle, side-on, head on the dog", wants: "cat arch-and-hiss (back arched, fur puffed, ears flat, mouth open)"},
    cat_flee: {what: "a cat runs from a dog coming at it, to a tree or cover where there is one", cite: "Leyhausen 1979", voice: null, clip: "run"},
    mob: {what: "corvids and small songbirds mob a perched hawk or owl: closer, hopping about it, scolding, dive passes", cite: "Curio 1978; Hurd 1996 (mobbing calls recruit)", voice: "warning", clip: "hop or walk; the dive passes flap", wants: "small bird mob dive (wings half open, tail fanned, a stoop past the raptor's head)"},
    klepto: {what: "gulls, the skua and frigatebirds (and crows at a raptor) harry a bird at a real meal with dive passes", cite: "Brockmann & Barnard 1979 (kleptoparasitism in birds)", voice: "warning", clip: "flap"},
    waterfowl_guard: {what: "a goose or swan with young (or a farm goose) hisses neck-out at a dog, fox or person and charges a few metres", cite: "Owen 1980 (geese guarding broods); Birkhead & Perrins 1986 (swans)", voice: "warning", clip: "walk or run, low", wants: "goose neck-out hiss (neck stretched low, wings half open, bill open)"},
    primate_snake: {what: "a monkey or ape sees a snake: up, staring, closer to a safe gap, alarm calls", cite: "Seyfarth, Cheney & Marler 1980 (vervet snake alarm); Crockford et al. 2012", voice: "alarm", clip: "idle, head on the snake", wants: "primate bipedal stand-and-stare"},
    primate_cat_alarm: {what: "a primate gives its alarm at a big cat (its kin take it up)", cite: "Seyfarth, Cheney & Marler 1980 (leopard alarm)", voice: "alarm", clip: "the flight or the alert"},
    herd_bunch: {what: "a herd animal watching a predator draws in to its group and faces it", cite: "Hamilton 1971 (the selfish herd); Mech 1970 (musk-oxen face wolves)", voice: null, clip: "walk, then idle facing it"},
    elephant_charge: {what: "an elephant trumpets and mock-charges a predator or person near its young, stopping short", cite: "Poole 1987; McComb et al. 2011 (elephants mob lions)", voice: "warning", clip: "run, then idle", wants: "elephant ears-out mock charge (ears spread, trunk up, head high)"},
    equid_kick: {what: "a zebra or ass turns its rump to a predator close behind and kicks", cite: "Kruuk 1972 (hyenas and zebras); Estes 1991", voice: null, clip: "idle, rump to it", wants: "equid double-barrel kick (hind legs out)"},
    flush: {what: "a small bird on the ground flushes from a big animal or a person walking at it: a short flight off, it lands a few metres on", cite: "Ydenberg & Dill 1986; Blumstein 2006 (flight initiation distance)", voice: null, clip: "flap"},
    wary_watch: {what: "prey watches a resting predator, head up, and lets it be closer than a hunting one before it moves off", cite: "FitzGibbon 1994 (gazelles and resting cheetahs); Caro 2005", voice: null, clip: "idle, head on it"},
    head_up: {what: "a grazer lifts its head at another kind's call and looks a few seconds", cite: "Elgar 1989 (vigilance)", voice: null, clip: "idle, head up"},
    allogroom: {what: "two monkeys of a troop, both resting: one sits by the other and grooms it", cite: "Dunbar 1991; Schino 2001", voice: null, clip: "idle beside it, head working", wants: "primate allogroom (hands parting the fur, sitting)"},
    carrion_gather: {what: "vultures, crows, ravens, the marabou and caracaras drift toward a fresh kill and wait on it", cite: "Kruuk 1967; Houston 1979 (vultures at kills)", voice: null, clip: "walk"},
    squirrel_scold: {what: "a tree squirrel off the ground scolds a predator below: it stays, tail flicking, kuk calls", cite: "Lishak 1984 (grey squirrel alarm calls)", voice: "alarm", clip: "idle, head on it", wants: "squirrel tail flick (tail jerked over the back)"},
    livestock_follow: {what: "farm animals walk toward a carer and follow, calling", cite: "Rushen et al. 1999 (stockperson recognition)", voice: "contact", clip: "walk"},
    territorial_chase: {what: "a robin, wagtail, hummingbird or kingfisher chases a same-kind intruder in a twisting flight burst", cite: "Lack 1943; Davies 1976; Stiles & Wolf 1970", voice: "territorial", clip: "flap"},
    court_chase: {what: "in season, a male chases a female where its own text says so (a swallow, a roller, a lapwing, a tropicbird)", cite: "their own text (behaviour-recipes.json)", voice: "courtship", clip: "flap"},
    play_chase: {what: "two young mammals of a kind chase each other round, turn about", cite: "Bekoff & Byers 1998", voice: null, clip: "run"},
    squirrel_spiral: {what: "two tree squirrels chase round and round a trunk", cite: "Thompson 1977; Koprowski 1993 (grey squirrel chases)", voice: null, clip: "run", wants: "squirrel trunk climb (spiral up and down a trunk)"}
};

// MARK: Paths

/** A pair's chase: the leader's line, the pursuer on it a moment behind (the lag), both from and back to their places. */
export type ChasePath = {
    /** The leader's place when it began (world), its line's heading, its reach (m) and how high it flies (0 on foot). */
    ox: number;
    oz: number;
    heading: number;
    reach: number;
    lift: number;
    /** Seconds it lasts, the pursuer's lag (s), how fast the curve turns (rad/s), and its seed (0–1). */
    seconds: number;
    lag: number;
    turn: number;
    seed: number;
};

/** 0 at both ends, 1 through the middle (the bursts start and end at the animals' own places). */
function envelopeAt(t: number, seconds: number, edge: number): number {
    if (t <= 0 || t >= seconds) return 0;
    const a = Math.min(t / edge, 1);
    const b = Math.min((seconds - t) / edge, 1);
    const s = (v: number) => v * v * (3 - 2 * v);
    return s(a) * s(b);
}

/**
 * The leader's place at `t` seconds (world x, z and the height above its ground): one loop out from its place and back
 * (a circle through its place, to the side its seed picks), eased in and out, with a twist laid over it (a weave across
 * the line, `turn` setting how many), inside its reach. A loop, not out and back: a body turns along it as it goes (an
 * out-and-back line reversed faster than any animal turns: it ran backwards).
 */
export function chaseLeaderAt(p: ChasePath, t: number): {x: number; z: number; y: number} {
    const u = Math.min(Math.max(t / p.seconds, 0), 1);
    const e = u * u * (3 - 2 * u);
    const theta = 2 * Math.PI * e;
    const side = p.seed < 0.5 ? 1 : -1;
    const r = p.reach * 0.45;
    // The weave: across the loop, zero at both ends.
    const weave = 0.18 * r * Math.sin(theta * Math.max(Math.round(p.turn), 1) + p.seed * 6.283) * Math.sin(theta / 2);
    const lx = r * Math.sin(theta) + weave * Math.sin(theta);
    const lz = side * (r * (1 - Math.cos(theta)) + weave * Math.cos(theta));
    const c = Math.cos(p.heading);
    const n = Math.sin(p.heading);
    const y = p.lift > 0 ? p.lift * Math.sin(Math.PI * u) ** 0.6 * (0.85 + 0.15 * Math.sin(theta * 2 + p.seed * 6.283)) : 0;
    return {x: p.ox + n * lx + c * lz, z: p.oz + c * lx - n * lz, y};
}

/** The pursuer's place at `t`: from its own place onto the leader's line `lag` seconds behind, and back at the end. */
export function chasePursuerAt(p: ChasePath, t: number, home: {x: number; z: number}): {x: number; z: number; y: number} {
    const on = chaseLeaderAt(p, Math.max(t - p.lag, 0));
    const k = envelopeAt(t, p.seconds, Math.min(0.5, p.seconds * 0.25));
    return {x: home.x + (on.x - home.x) * k, z: home.z + (on.z - home.z) * k, y: on.y * k};
}

/** Round a centre (a trunk, two dogs' middle): the angle at `t`, from a start, at a turn rate (rad/s). */
export function roundAt(cx: number, cz: number, radius: number, angle: number): {x: number; z: number} {
    return {x: cx + Math.sin(angle) * radius, z: cz + Math.cos(angle) * radius};
}

/** A dive pass (a mobber's, a kleptoparasite's): out toward a point and back over `seconds`, lifted through the middle. */
export function divePassAt(from: {x: number; z: number}, to: {x: number; z: number}, t: number, seconds: number, lift: number): {x: number; z: number; y: number} {
    const u = Math.min(Math.max(t / seconds, 0), 1);
    const out = Math.sin(Math.PI * u);
    return {x: from.x + (to.x - from.x) * out, z: from.z + (to.z - from.z) * out, y: lift * Math.sin(Math.PI * u) ** 0.7};
}

/** A flush: off to a point over `seconds`, lifted through the flight, landing there. */
export function flushAt(from: {x: number; z: number}, to: {x: number; z: number}, t: number, seconds: number, lift: number): {x: number; z: number; y: number} {
    const u = Math.min(Math.max(t / seconds, 0), 1);
    const e = u * u * (3 - 2 * u);
    return {x: from.x + (to.x - from.x) * e, z: from.z + (to.z - from.z) * e, y: lift * Math.sin(Math.PI * u) ** 0.6};
}

/** A seeded unit number (FNV-1a), stable across devices. */
export function crossUnit(...parts: Array<string | number>): number {
    const key = parts.join("|");
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
    return ((h >>> 0) % 100000) / 100000;
}

/** Two dogs that know each other (a seeded share of pairs, the same both ways): they play; strangers stiffen. */
export function familiarDogs(a: string, b: string): boolean {
    return crossUnit(a < b ? a : b, a < b ? b : a, "familiar") < 0.6;
}
