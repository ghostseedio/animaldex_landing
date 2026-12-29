import type {BlogPost} from "@/data/blog/types";
import type {MapPlace, PlacePhoto} from "@/lib/article-blocks";
import type {SourceLink, SourcedTable} from "@/lib/sourced-content";

const imageBase = "/images/blog/fossil-sites";

const source = (name: string, url: string): SourceLink => ({name, url});

const dinoHall = source("National Park Service: Quarry Exhibit Hall", "https://www.nps.gov/dino/planyourvisit/quarry-exhibit-hall.htm");
const dinoBurial = source("National Park Service: the Morrison Formation", "https://www.nps.gov/dino/learn/nature/morrison-formation.htm");
const dinoRules = source("National Park Service: research and collecting", "https://www.nps.gov/dino/planyourvisit/research-and-collecting.htm");
const ashfall = source("University of Nebraska State Museum: about Ashfall", "https://museum.unl.edu/ashfall/about-ashfall/");
const ashfallVisit = source("University of Nebraska State Museum: visiting Ashfall", "https://museum.unl.edu/ashfall/ashfall-fossil-beds/visit/");
const charmouthRocks = source("Charmouth Heritage Coast Centre: rocks", "https://charmouth.org/chcc/rocks/");
const charmouthVisit = source("Charmouth Heritage Coast Centre: questions", "https://charmouth.org/chcc/frequently-asked-questions/");
const ammonites = source("British Geological Survey: ammonites", "https://www.bgs.ac.uk/discovering-geology/fossils-and-geological-time/ammonites/");
const jogginsCliffs = source("Joggins Fossil Cliffs: the cliffs", "https://jogginsfossilcliffs.net/cliffs/");
const jogginsCentre = source("Joggins Fossil Cliffs: the fossil centre", "https://jogginsfossilcliffs.net/centre/");
const jogginsSafety = source("Joggins Fossil Cliffs: safety", "https://jogginsfossilcliffs.net/tours/safety/");
const jogginsCode = source("Joggins Fossil Cliffs: code of conduct", "https://jogginsfossilcliffs.net/centre/codeofconduct");
const burgess = source("Parks Canada: Burgess Shale fossils", "https://parks.canada.ca/pn-np/bc/yoho/activ/burgess");
const burgessStory = source("Parks Canada on Google Arts & Culture: the Burgess Shale", "https://artsandculture.google.com/story/_AXB0pUHLSXaEQ");
const messelMuseum = source("Senckenberg Museum: the Messel Pit", "https://museumfrankfurt.senckenberg.de/en/exhibition/permanent-exhibitions/messel-pit/");
const messelVisit = source("Messel Pit: visiting", "https://grube-messel.de/en/visit/");
const whalesAge = source("IUCN World Heritage Outlook: Wadi Al-Hitan", "https://worldheritageoutlook.iucn.org/node/1140");
const whalesBurial = source("University of Wisconsin: the rocks of Wadi Al-Hitan (2009 study)", "https://strata.geology.wisc.edu/reprints/Peters_etal2009.pdf");
const whalesStory = source("Live Science: Egypt’s Whale Valley", "https://www.livescience.com/planet-earth/whale-valley-the-whale-graveyard-in-the-sahara-desert-that-shows-they-once-had-feet-and-toes");
const pefoWood = source("National Park Service: petrified wood", "https://www.nps.gov/pefo/learn/nature/petrified-wood.htm");
const pefoRules = source("National Park Service: Petrified Forest questions", "https://www.nps.gov/pefo/faqs.htm");
const laBrea = source("La Brea Tar Pits: the pits and Hancock Park", "https://tarpits.org/experience-tar-pits/la-brea-tar-pits-and-hancock-park");
const laBreaClosure = source("La Brea Tar Pits: about Rancho La Brea", "https://tarpits.org/research-collections/about-rancho-la-brea");
const laBreaBone = source("Carleton University Hooper Museum: La Brea bones", "https://hoopermuseum.carleton.ca/labrea/12.htm");
const howFossils = source("Natural History Museum, London: how fossils are formed", "https://www.nhm.ac.uk/discover/how-are-fossils-formed.html");
const permineral = source("Australian Museum: how fossils form", "https://australian.museum/learn/australia-over-time/fossils/how-do-fossils-form/");

const sitesTable: SourcedTable = {
    id: "fossil-sites",
    title: "Nine fossil sites you can visit",
    columns: ["Site", "Country", "What is there", "About how old"],
    rows: [
        {cells: ["Dinosaur National Monument", "USA (Utah and Colorado)", "A wall of about 1,500 dinosaur bones", "150 million years"], sources: [dinoHall]},
        {cells: ["Ashfall Fossil Beds", "USA (Nebraska)", "Whole skeletons of rhinos, horses and camels in volcanic ash", "12 million years"], sources: [ashfall]},
        {cells: ["Charmouth, Jurassic Coast", "England", "Ammonites and other sea fossils on the beach", "195 million years"], sources: [charmouthRocks]},
        {cells: ["Joggins Fossil Cliffs", "Canada (Nova Scotia)", "Trees standing where they grew and early reptiles", "300 million years"], sources: [jogginsCliffs, jogginsCentre]},
        {cells: ["Burgess Shale", "Canada (British Columbia)", "Soft-bodied sea animals", "Over 500 million years"], sources: [burgess]},
        {cells: ["Messel Pit", "Germany", "Animals with skin, hair or stomach contents", "47 to 48 million years"], sources: [messelMuseum, messelVisit]},
        {cells: ["Wadi Al-Hitan", "Egypt", "Skeletons of early whales with legs", "40 to 41 million years"], sources: [whalesAge, whalesStory]},
        {cells: ["Petrified Forest", "USA (Arizona)", "Logs turned to quartz", "Over 200 million years"], sources: [pefoWood]},
        {cells: ["La Brea Tar Pits", "USA (California)", "Ice Age bones kept in asphalt", "11,000 to 50,000 years"], sources: [laBrea]}
    ]
};

const map: MapPlace[] = [
    {id: "dinosaur", name: "Dinosaur National Monument", lat: 40.44, lng: -109.3},
    {id: "ashfall", name: "Ashfall Fossil Beds", lat: 42.43, lng: -98.16},
    {id: "charmouth", name: "Charmouth", lat: 50.74, lng: -2.9},
    {id: "joggins", name: "Joggins Fossil Cliffs", lat: 45.69, lng: -64.44},
    {id: "burgess", name: "Burgess Shale", lat: 51.44, lng: -116.46},
    {id: "messel", name: "Messel Pit", lat: 49.92, lng: 8.76},
    {id: "wadi", name: "Wadi Al-Hitan", lat: 29.33, lng: 30.18},
    {id: "petrified-forest", name: "Petrified Forest", lat: 35.09, lng: -109.81},
    {id: "la-brea", name: "La Brea Tar Pits", lat: 34.06, lng: -118.36}
];

type File = PlacePhoto["photo"];

const commons = (title: string) => `https://commons.wikimedia.org/wiki/File:${title}`;
const licence = (name: string, path: string) => ({licence: name, licenceUrl: `https://creativecommons.org/licenses/${path}`});

const photo = (id: string, name: string, file: File): PlacePhoto => ({id, name, photo: file});

const dinoPhoto = photo("dinosaur", "Dinosaur National Monument", {
    src: `${imageBase}/dinosaur-quarry-wall.webp`,
    alt: "Dinosaur bones standing out of a rock face inside the Quarry Exhibit Hall",
    width: 1600,
    height: 658,
    caption: "Bones on the quarry face. Taken 15 November 2018.",
    author: "Kenneth Carpenter",
    ...licence("CC BY-SA 4.0", "by-sa/4.0"),
    sourceUrl: commons("Bones_on_Quarry.jpg"),
    changes: "Resized."
});

const ashfallPhoto = photo("ashfall", "Ashfall Fossil Beds", {
    src: `${imageBase}/ashfall-rhino-skeletons.webp`,
    alt: "The skeletons of a rhino with its ribs in place and a small horse behind it, lying in grey volcanic ash at Ashfall",
    width: 1400,
    height: 1116,
    caption: "A rhino (1) and a horse (2), lying as they were found in the ash. Taken 9 September 2012.",
    author: "Ammodramus",
    licence: "CC0",
    licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    sourceUrl: commons("Ashfall_Fossil_Beds_-_Teleoceras_and_Cormohipparion.jpg"),
    changes: "Resized."
});

const charmouthPhoto = photo("charmouth", "Charmouth", {
    src: `${imageBase}/charmouth-black-ven.webp`,
    alt: "Grey layered cliffs of Black Ven above the beach at Charmouth at low tide",
    width: 1200,
    height: 800,
    caption: "Black Ven cliffs. Taken 22 August 2025.",
    author: "Des Blenkinsopp",
    ...licence("CC BY-SA 2.0", "by-sa/2.0"),
    sourceUrl: commons("Black_Ven_Cliffs,_Charmouth_-_geograph.org.uk_-_8139344.jpg"),
    changes: "Resized."
});

const jogginsPhoto = photo("joggins", "Joggins Fossil Cliffs", {
    src: `${imageBase}/joggins-cliffs.webp`,
    alt: "Tilted layers of rock in the sea cliffs at Joggins above a seaweed shore",
    width: 1600,
    height: 1200,
    caption: "The cliffs below the fossil centre. Taken 27 August 2010.",
    author: "Gorob",
    ...licence("CC BY-SA 3.0", "by-sa/3.0"),
    sourceUrl: commons("Joggins_Fossil_Cliffs,_Joggins,_Nova_Scotia_01.jpg"),
    changes: "Resized."
});

const burgessPhoto = photo("burgess", "Burgess Shale", {
    src: `${imageBase}/walcott-quarry-talus.webp`,
    alt: "A slope of broken grey shale below the Walcott Quarry with forest and mountains behind",
    width: 1000,
    height: 753,
    caption: "Loose shale below the Walcott Quarry.",
    author: "Smith609",
    ...licence("CC BY-SA 3.0", "by-sa/3.0"),
    sourceUrl: commons("Walcott_talus.jpg"),
    changes: "Resized."
});

const messelPhoto = photo("messel", "Messel Pit", {
    src: `${imageBase}/messel-oil-shale.webp`,
    alt: "A person splitting a slab of dark oil shale beside a barrow full of slabs",
    width: 1400,
    height: 1052,
    caption: "Splitting oil shale to look for fossils. Taken 13 August 2010.",
    author: "Wilson44691",
    licence: "Public domain",
    sourceUrl: commons("MesselShaleSplitting.JPG"),
    changes: "Resized."
});

const wadiPhoto = photo("wadi", "Wadi Al-Hitan", {
    src: `${imageBase}/wadi-al-hitan-whale.webp`,
    alt: "A long whale skeleton lying in the desert sand at Wadi Al-Hitan at sunset",
    width: 1200,
    height: 800,
    caption: "A whale skeleton left where it was found. Taken 10 November 2017.",
    author: "AhmedMosaad",
    ...licence("CC BY-SA 4.0", "by-sa/4.0"),
    sourceUrl: commons("The_whales_fossils_at_Wadi_El-Hitan,_Egypt_2017.jpg"),
    changes: "Resized."
});

const pefoPhoto = photo("petrified-forest", "Petrified Forest", {
    src: `${imageBase}/petrified-forest-log.webp`,
    alt: "A broken petrified log, red and white inside, lying in dry grass with a little snow",
    width: 1200,
    height: 799,
    caption: "A petrified log. Taken 20 December 2012.",
    author: "Kumar Appaiah",
    ...licence("CC BY-SA 2.0", "by-sa/2.0"),
    sourceUrl: commons("Fossilized_wood_at_Petrified_Forest.jpg"),
    changes: "Resized."
});

const laBreaPhoto = photo("la-brea", "La Brea Tar Pits", {
    src: `${imageBase}/la-brea-mammoth.webp`,
    alt: "The skeleton of a Columbian mammoth with long curved tusks on display at La Brea",
    width: 1600,
    height: 1067,
    caption: "Columbian mammoth skeleton in the museum. Taken 1 August 2022.",
    author: "Jonathan Chen",
    ...licence("CC BY-SA 4.0", "by-sa/4.0"),
    sourceUrl: commons("Mammuthus_columbi_Page.jpg"),
    changes: "Resized."
});

export const fossilSitesPost: BlogPost = {
    slug: "real-petrified-animals-fossil-sites-to-visit",
    canonicalUrl: "https://animaldex.app/blog/real-petrified-animals-fossil-sites-to-visit",
    title: "Real Petrified Animals: Fossil Sites You Can Visit",
    description: "Nine places where you can see real fossils, from dinosaur bones in a rock wall to whales in the desert: how old they are, how they were kept and how to visit.",
    publishedAt: "2026-12-29",
    updatedAt: "2026-12-29",
    featuredImage: {
        src: `${imageBase}/wadi-al-hitan-whale.webp`,
        alt: "A long whale skeleton lying in the desert sand at Wadi Al-Hitan at sunset",
        width: 1200,
        height: 800,
        caption: "Wadi Al-Hitan, Egypt. Photo: AhmedMosaad, CC BY-SA 4.0, from Wikimedia Commons. Resized."
    },
    readingMinutes: 8,
    author: "AnimalDex Field Guide",
    tags: ["Fossils", "Petrified Animals", "Dinosaurs", "Travel", "Geology"],
    searchIntents: ["real petrified animals", "petrified animals", "fossil sites you can visit", "where to see real fossils", "petrified dinosaur bones", "how do animals turn to stone"],
    speciesSlugs: [],
    relatedSlugs: ["petrified-giants-animals-stone", "was-all-rock-once-alive-red-soil-blood"],
    tableOfContents: [
        "Can an Animal Turn to Stone?",
        "Nine Fossil Sites on One Map",
        "Dinosaurs and Ancient Mammals in Place",
        "Sea Cliffs and Forests",
        "Where Soft Parts Survived",
        "Whales, Logs and Tar",
        "Before You Go"
    ],
    sections: [
        {
            kicker: "answer",
            title: "Can an Animal Turn to Stone?",
            paragraphs: [
                "Yes, but slowly and not all of it. When an animal is buried quickly, water seeping through the ground can carry minerals into its bones and shells and leave them behind. Over a very long time the bone becomes heavy and stony. Soft parts usually rot first, so a “petrified animal” is mostly bone, shell or teeth, not a statue of the living creature.",
                "Not every fossil works this way. Some are impressions in mud, and the bones at La Brea were kept in asphalt without turning to stone. The nine places below show the different ways."
            ],
            blocks: [
                {
                    kind: "answers",
                    items: [
                        {question: "Where can I see real petrified animals?", answer: "Dinosaur National Monument shows bones still in the rock, and Ashfall Fossil Beds in Nebraska shows whole skeletons lying where the animals died.", sources: [dinoHall, ashfallVisit]},
                        {question: "Does petrified mean turned to stone?", answer: "In everyday use, yes. Scientists also use words such as permineralised, where minerals fill the tiny spaces inside bone or wood.", sources: [howFossils, permineral]}
                    ]
                }
            ]
        },
        {
            title: "Nine Fossil Sites on One Map",
            paragraphs: ["Every place here has an official page or a museum page that tells you what you can see. Check it before you travel."],
            blocks: [
                {kind: "map", label: "Map of the nine fossil sites", places: map},
                {kind: "table", table: sitesTable}
            ]
        },
        {
            title: "Dinosaurs and Ancient Mammals in Place",
            paragraphs: [
                "At Dinosaur National Monument, on the border of Utah and Colorado, you walk along a gallery and look at about 1,500 bones still in the rock. The rock was once the sandy bed of a river. The Park Service thinks the wall was a bend or sandbar where bones collected. Dinosaurs probably died beside the river in droughts, and floods carried their bones downstream. Water then filled the bones with minerals. Taking any fossil there needs a permit.",
                "Ashfall Fossil Beds in Nebraska tells a sharper story. About 12 million years ago a huge eruption in what is now Idaho sent ash east. At a waterhole, horses, camels and at last the big rhinos died slowly as ash filled their lungs. More than two hundred complete or nearly complete skeletons have been uncovered, still rounded, because ash took the place of soft tissue as the bodies rotted. Visitors can watch digging, and collecting is strictly forbidden."
            ],
            blocks: [{kind: "photos", photos: [dinoPhoto, ashfallPhoto]}]
        },
        {
            title: "Sea Cliffs and Forests",
            paragraphs: [
                "Charmouth, on England’s Jurassic Coast, sits under layers laid down in a sea about 195 million years ago. Its best known fossils are ammonites, shelled relatives of squid that were buried by sediment which later became rock. The place to look is loose shingle on a falling tide. Stay away from the cliffs, which can fall, and do not dig: it is illegal to dig for fossils in the cliffs and ledges here.",
                "Joggins, on the Bay of Fundy in Nova Scotia, holds a forest from the Coal Age, about 300 million years ago. Some trees still stand where they grew, and early reptiles have been found inside hollow ones, among them Hylonomus lyelli, which the site calls the first true reptile. The tides are among the highest in the world, so leave the beach about two hours before high tide. Collecting needs a permit from the Nova Scotia Museum."
            ],
            blocks: [{kind: "photos", photos: [charmouthPhoto, jogginsPhoto]}]
        },
        {
            title: "Where Soft Parts Survived",
            paragraphs: [
                "Most fossils are hard parts. A few places kept much more.",
                "In the Burgess Shale, high in the Canadian Rockies, more than 500 million years ago animals of a shallow sea were buried by sudden flows of mud. Fine mud and a lack of oxygen held back decay, so eyes, gills and even internal organs can still be seen. The main fossil beds can only be visited on an authorised guided hike.",
                "The Messel Pit near Darmstadt in Germany was a lake 47 to 48 million years ago. Its oil shale is hardened sludge from a bottom with little oxygen. Everything that sank there was covered by the finest mud, so some fossils keep stomach contents or soft tissue. You can only enter the pit on a guided tour, and you may not take anything out of it. The site also lets visitors split shale under supervision to search for fossils."
            ],
            blocks: [{kind: "photos", photos: [burgessPhoto, messelPhoto]}]
        },
        {
            title: "Whales, Logs and Tar",
            paragraphs: [
                "Wadi Al-Hitan, the Valley of the Whales, is desert in Egypt that was once sea. More than 400 whale skeletons about 40 million years old have been found, some with small hind feet and toes from the time whales were leaving the land behind. A 2009 study found that many of these skeletons had come apart on the sea floor before they were buried, so a sudden burial was not needed. The site is an open-air museum and is strictly protected.",
                "Petrified Forest in Arizona is about trees, not animals, but it shows petrifaction at its clearest. Over 200 million years ago logs washed into a river system and were buried fast. Silica from volcanic ash soaked into the wood and formed quartz. It is against the law to take any of it.",
                "La Brea, in the middle of Los Angeles, is the odd one out. Animals were trapped in sticky asphalt between about 11,000 and 50,000 years ago. A university museum notes that the bones did not turn to mineral: the asphalt preserved them. You can see active dig sites in Hancock Park. The museum has been closed for a renovation planned to last two years, so check its page."
            ],
            blocks: [{kind: "photos", photos: [wadiPhoto, pefoPhoto, laBreaPhoto]}]
        },
        {
            title: "Before You Go",
            paragraphs: [
                "Look, photograph and leave things in place. Rules differ from site to site, and at several of these it is an offence to remove even a chip. Tides and falling rock are real dangers on the coast.",
                "If you came here after seeing rocks shaped like sleeping animals, those are mostly landforms rather than fossils. Our article on petrified giants shows the real places and their legends, and the article on rock and blood explains which rock really was once alive."
            ],
            inlineLinks: [
                {text: "Our article on petrified giants", slug: "petrified-giants-animals-stone", href: "/blog/petrified-giants-animals-stone"},
                {text: "the article on rock and blood", slug: "was-all-rock-once-alive-red-soil-blood", href: "/blog/was-all-rock-once-alive-red-soil-blood"}
            ]
        }
    ],
    faq: [
        {question: "Are petrified animals real?", answer: "Yes, as fossils: bones, teeth and shells that have taken in minerals. Whole living-looking animals turned to stone are not something these sites show."},
        {question: "Can I keep a fossil I find?", answer: "It depends on the place. Many parks forbid it. At Charmouth, loose finds on the beach may be kept, but digging the cliffs and ledges is illegal."},
        {question: "Which site has soft parts preserved?", answer: "The Burgess Shale in Canada and the Messel Pit in Germany are known for them."}
    ],
    sources: [dinoHall, dinoBurial, dinoRules, ashfall, ashfallVisit, charmouthRocks, charmouthVisit, ammonites, jogginsCliffs, jogginsCentre, jogginsSafety, jogginsCode, burgess, burgessStory, messelMuseum, messelVisit, whalesAge, whalesBurial, whalesStory, pefoWood, pefoRules, laBrea, laBreaClosure, laBreaBone, howFossils, permineral].map((s) => ({label: s.name, href: s.url}))
};
