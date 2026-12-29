import type {BlogPost} from "@/data/blog/types";
import type {PlacePhoto} from "@/lib/article-blocks";
import type {SourceLink, SourcedTable} from "@/lib/sourced-content";

const imageBase = "/images/blog/rock-and-blood";

const source = (name: string, url: string): SourceLink => ({name, url});

const rocks = source("British Geological Survey: rocks and minerals", "https://www.bgs.ac.uk/discovering-geology/rocks-and-minerals/");
const living = source("Geological Society: rocks made by living things", "https://geolsoc.org.uk/ks3/gsl/education/resources/rockcycle/page3610.html");
const hematite = source("US Geological Survey: hematite in soils", "https://pubs.usgs.gov/sir/2017/5118/elements/Hematite/Hmtt_txt.html");
const hematiteName = source("University of Wisconsin virtual museum: hematite", "https://virtual-museum.soils.wisc.edu/?p=498");
const bloodRed = source("US National Institute of General Medical Sciences: why blood is red", "https://nigms.nih.gov/biobeat/2019/02/roses-are-red-and-so-is-blood");
const ironOxygen = source("NASA astrobiology: the iron record", "https://astrobiology.nasa.gov/news/iron-record-ancient-rocks-tell-the-story-of-oxygen-and-life/");
const fossil = source("National Park Service: what is a fossil?", "https://www.nps.gov/subjects/fossils/what-is-a-fossil.htm");
const mudFossils = source("Lead Stories: a dragon head photo and the mud fossil idea", "https://leadstories.com/hoax-alert/2024/03/fact-check-photo-does-not-show-dragon-head-mud-fossil-remains.html");

const claims: SourcedTable = {
    id: "rock-and-blood-claims",
    title: "Four sayings about rock and soil",
    columns: ["The saying", "Is it so?", "What the sources show"],
    rows: [
        {cells: ["All geology was once biology", "No. Only some rock was made by living things", "Limestone is mostly the remains of living things, and coal is the remains of plants. Granite and basalt cooled from molten rock"], sources: [living, rocks]},
        {cells: ["Red soil is blood", "No", "Its red mostly comes from hematite, an iron oxide that forms as iron-bearing minerals weather"], sources: [hematite]},
        {cells: ["Red soil and blood are linked", "Partly", "Both owe their red to iron, and the name hematite comes from the Greek word for blood-like"], sources: [hematiteName, bloodRed]},
        {cells: ["Life helped make some red rock", "Yes, for some", "Oxygen from tiny living things helped iron settle out of ancient seas into banded rock"], sources: [ironOxygen]}
    ]
};

const photo = (id: string, name: string, file: PlacePhoto["photo"]): PlacePhoto => ({id, name, photo: file});

const chalk = photo("seven-sisters", "Chalk at the Seven Sisters, England", {
    src: `${imageBase}/seven-sisters-chalk.webp`,
    alt: "White chalk cliffs above a shingle beach at the Seven Sisters in England",
    width: 1200,
    height: 764,
    caption: "Taken 27 February 2023.",
    author: "kallerna",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Seven_Sisters_4.jpg",
    changes: "Resized."
});

const limestone = photo("fossil-limestone", "Fossil beds at the Falls of the Ohio, USA", {
    src: `${imageBase}/fossil-limestone.webp`,
    alt: "Flat ledges of pale fossil-filled limestone beside the Ohio River",
    width: 1400,
    height: 830,
    caption: "Jeffersonville Limestone, full of fossils. Taken 2 August 2010.",
    author: "James St. John",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Fossiliferous_limestone_(Jeffersonville_Limestone,_Middle_Devonian;_Falls_of_the_Ohio,_southern_Indiana,_USA)_19_(33325053912).jpg",
    changes: "Resized."
});

const streak = photo("hematite-streak", "Hematite and its red streak", {
    src: `${imageBase}/hematite-streak.webp`,
    alt: "A shiny grey piece and a dull red piece of hematite beside a white tile marked with reddish brown streaks",
    width: 1280,
    height: 547,
    caption: "Shiny or dull, hematite leaves a reddish brown line. Taken 30 December 2015.",
    author: "KarlaPanchuk",
    licence: "CC BY-SA 4.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Hematite_streak_plate.jpg",
    changes: "Resized."
});

const road = photo("laterite-road", "A red earth road in Senegal", {
    src: `${imageBase}/laterite-road.webp`,
    alt: "A red dirt road through dry grass under a grey sky near Kounkane in Senegal",
    width: 1600,
    height: 1071,
    caption: "A laterite road near Kounkane. Taken 18 December 2008.",
    author: "Dorothy Voorhees",
    licence: "CC BY-SA 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by-sa/2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Laterite-Casamance.jpg",
    changes: "Resized."
});

const banded = photo("banded-iron", "Banded iron rock in Western Australia", {
    src: `${imageBase}/banded-iron.webp`,
    alt: "A ledge of rock in thin red, grey and purple stripes in Dales Gorge, Western Australia",
    width: 1000,
    height: 664,
    caption: "Banded iron formation at Fortescue Falls in Dales Gorge. Taken 15 August 2013.",
    author: "Graeme Churchard",
    licence: "CC BY 2.0",
    licenceUrl: "https://creativecommons.org/licenses/by/2.0",
    sourceUrl: "https://commons.wikimedia.org/wiki/File:Banded_iron_formation_Dales_Gorge.jpg",
    changes: "Resized."
});

export const rockAndBloodPost: BlogPost = {
    slug: "was-all-rock-once-alive-red-soil-blood",
    canonicalUrl: "https://animaldex.app/blog/was-all-rock-once-alive-red-soil-blood",
    title: "Was All Rock Once Alive? And Is Red Soil Blood?",
    description: "Some rock was made by living things and much was not. Why red soil is red, how blood and iron come into it, and what the mud fossil idea gets wrong.",
    publishedAt: "2026-12-29",
    updatedAt: "2026-12-29",
    featuredImage: {
        src: `${imageBase}/seven-sisters-chalk.webp`,
        alt: "White chalk cliffs above a shingle beach at the Seven Sisters in England",
        width: 1200,
        height: 764,
        caption: "The Seven Sisters, England. Photo: kallerna, CC BY-SA 4.0, from Wikimedia Commons. Resized."
    },
    readingMinutes: 7,
    author: "AnimalDex Field Guide",
    tags: ["Geology", "Red Soil", "Limestone", "Fossils", "Petrified Giants"],
    searchIntents: ["was all rock once alive", "all geology was once biology", "is red soil blood", "why is soil red", "mud fossil theory", "mud fossils real"],
    speciesSlugs: [],
    relatedSlugs: ["petrified-giants-animals-stone", "real-petrified-animals-fossil-sites-to-visit"],
    tableOfContents: [
        "The Short Answer",
        "Four Sayings, Checked",
        "Rock That Really Was Alive",
        "Rock That Was Never Alive",
        "Why Red Soil Is Red",
        "Why People Think of Blood",
        "Did Life Help Make Red Rock?",
        "The Mud Fossil Idea",
        "Try It Yourself"
    ],
    sections: [
        {
            kicker: "answer",
            title: "The Short Answer",
            paragraphs: [
                "No, not all rock was once alive, and red soil is not blood. But both ideas start from something true. Some rock really is built from the bodies of living things, and the red in soil and the red in blood both come from iron.",
                "Those two facts are good ones to know. The trouble starts when “some” becomes “all”, and when “both have iron” becomes “they are the same stuff”."
            ],
            blocks: [
                {
                    kind: "answers",
                    items: [
                        {question: "Was all rock once alive?", answer: "No. Some rock is made from living things, such as limestone and coal. Granite and basalt cooled from molten rock and were never alive.", sources: [living, rocks]},
                        {question: "Is red soil blood?", answer: "No. Its colour mostly comes from hematite, a mineral made of iron and oxygen.", sources: [hematite]}
                    ]
                }
            ]
        },
        {
            title: "Four Sayings, Checked",
            paragraphs: ["Here are the four sayings people pass around, side by side with what the sources show."],
            blocks: [{kind: "table", table: claims}]
        },
        {
            title: "Rock That Really Was Alive",
            paragraphs: [
                "The British Geological Survey explains that many sea creatures build shells from calcium carbonate. When they die, the shells and pieces of shell can pile up on the sea floor. Pressed hard over a very long time, that pile becomes limestone.",
                "Chalk is a kind of limestone. The Geological Society of London says limestone is mainly formed from the remains of living things, and that large areas of it in Britain formed in shallow tropical seas around 350 million years ago.",
                "Coal is another. It is a black rock formed from the remains of trees and other plants. So a cliff of chalk or a lump of coal really is, in a plain sense, old life. You can hold limestone and see shells in it."
            ],
            blocks: [{kind: "photos", photos: [chalk, limestone]}]
        },
        {
            title: "Rock That Was Never Alive",
            paragraphs: [
                "A great part of the rock you see had no living source at all. Igneous rocks form when molten rock cools. The Survey gives two ways this happens.",
                "Lava that reaches the surface cools quickly and makes rocks such as basalt. The columns of the Giant’s Causeway in Northern Ireland are basalt that cracked as it cooled. Magma that stays deep below cools very slowly and grows large crystals. Granite is such a rock. You see it at the surface today only because the land above has worn away.",
                "A third family, the metamorphic rocks, began as some other rock and was changed by heat or pressure. Limestone can become marble this way. So some marble started as shells, but a basalt column did not, and nor did a granite boulder."
            ],
            inlineLinks: [{text: "Giant’s Causeway", slug: "petrified-giants-animals-stone", href: "/blog/petrified-giants-animals-stone"}]
        },
        {
            title: "Why Red Soil Is Red",
            paragraphs: [
                "Soil comes from rock that has broken down, mixed with living and dead things. Many rocks hold minerals with iron in them. As these weather, the iron joins with oxygen and can form hematite.",
                "The US Geological Survey notes that hematite is common in deeply weathered soils in warm and humid places, that iron oxides colour soil strongly, and that the redness of soil goes with how much hematite it holds. Some soils also get their hematite from the rock or ground they formed on.",
                "Hematite can look silver grey in a lump and still give a red powder. Scratch it on an unglazed tile and it leaves a reddish brown line."
            ],
            blocks: [{kind: "photos", photos: [streak, road]}]
        },
        {
            title: "Why People Think of Blood",
            paragraphs: [
                "The link is old, and it is in the name. Hematite comes from a Greek word, haimatites, meaning blood-like, after the bright red of its powder.",
                "Your blood is red because of hemoglobin, a protein that carries oxygen and contains iron. The US National Institute of General Medical Sciences puts it simply: the iron gives blood its dark red colour.",
                "So the same metal sits behind both reds. That does not make soil into blood. Hemoglobin is a large protein built by a living body. Hematite is a mineral made of iron and oxygen. Rust on an old nail is red for a related reason, and nobody thinks the nail bled."
            ]
        },
        {
            title: "Did Life Help Make Red Rock?",
            paragraphs: [
                "Here the story gets more surprising. Billions of years ago, tiny living things called cyanobacteria filled the seas and gave off oxygen. NASA describes how, when they thrived, iron in the water turned into a form that sank, and rock with iron formed on the sea floor. When oxygen ran low, rock formed without the iron.",
                "The result is banded iron formation: rock in stripes, like the rings of a tree. Life did not become the rock, but it helped to decide what the rock is made of."
            ],
            blocks: [{kind: "photos", photos: [banded]}]
        },
        {
            title: "The Mud Fossil Idea",
            paragraphs: [
                "You may have met videos that say hills, mountains and boulders are the bodies of giants or huge animals, turned to stone. The idea is often called “mud fossils”. It was put forward by Roger Spurr, whose channel Mudfossil University argues that large creatures were preserved by mud and water during the Great Flood.",
                "It is easy to see why it appeals. Rock can have veins, layers and lumps that look like muscle, bone or skin. For people who hold to a great flood, it can also seem to show that story in the ground.",
                "Geologists do not accept it, and Lead Stories calls it a notion without legitimate evidence. A fossil is evidence of life found where the rocks around it make sense of it. A shape that merely looks alive is not enough: the National Park Service gives the fern-like mineral marks called manganese dendrites as an example of something that looks like a fossil and is not. And granite and basalt cooled from molten rock, so they cannot be preserved flesh.",
                "Real fossils are remarkable in their own right. You can walk up to many of them, and our guide to fossil sites says where."
            ],
            inlineLinks: [{text: "our guide to fossil sites", slug: "real-petrified-animals-fossil-sites-to-visit", href: "/blog/real-petrified-animals-fossil-sites-to-visit"}]
        },
        {
            title: "Try It Yourself",
            paragraphs: [
                "Look at a piece of limestone with a hand lens and search for shells or coral. Look at a granite kerb or worktop and find the separate crystals. Put a pinch of red soil on white paper and see how the colour clings to the finest grains.",
                "Leave rocks and fossils where they are in parks and reserves, and check the rules before you pick anything up elsewhere. For the rocks that look like animals, see our article on petrified giants."
            ],
            inlineLinks: [{text: "our article on petrified giants", slug: "petrified-giants-animals-stone", href: "/blog/petrified-giants-animals-stone"}]
        }
    ],
    faq: [
        {question: "Is all limestone made of shells?", answer: "Limestone is mainly formed from the remains of living things, but there are many kinds of it, so a given piece may not show any shell."},
        {question: "Is granite a fossil?", answer: "No. Granite cooled slowly from molten rock deep underground."},
        {question: "What makes soil red?", answer: "Mostly iron oxide, above all hematite, which forms as iron-bearing minerals weather."},
        {question: "Are mud fossils real?", answer: "Not in the sense the videos mean. Real fossils exist, including shapes of soft parts in rare cases, but there is no evidence that hills are the bodies of giants."}
    ],
    sources: [
        {label: rocks.name, href: rocks.url},
        {label: living.name, href: living.url},
        {label: hematite.name, href: hematite.url},
        {label: hematiteName.name, href: hematiteName.url},
        {label: bloodRed.name, href: bloodRed.url},
        {label: ironOxygen.name, href: ironOxygen.url},
        {label: fossil.name, href: fossil.url},
        {label: mudFossils.name, href: mudFossils.url}
    ]
};
