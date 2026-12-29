import {legendaryEarthBeastEntries} from "@/data/legendary-earth-beasts";
import type {BlogPost, BlogSectionCard} from "@/data/blog/types";
import {petrifiedGiantPlaces} from "@/data/blog/petrified-giants-places";
import type {PlacePhoto} from "@/lib/article-blocks";
import type {SourceLink, SourcedTable} from "@/lib/sourced-content";

const imageBase = "/images/blog/petrified-giants";

const legendaryCards: BlogSectionCard[] = legendaryEarthBeastEntries.map((beast) => ({
    label: `${beast.legendaryFormName} · ${beast.legendaryType}`,
    body: `${beast.captureSite}. The landform is paired with the real ${beast.displayName} (${beast.scientificName}) as an AnimalDex S-tier field-guide anchor.`,
    links: [
        {
            text: beast.legendaryFormName,
            slug: beast.slug
        },
        {
            text: beast.displayName,
            slug: beast.slug
        }
    ]
}));

const sourceOf = (name: string, url: string): SourceLink => ({name, url});

const petrifiedWood = sourceOf("National Park Service: petrified wood", "https://www.nps.gov/pefo/learn/nature/petrified-wood.htm");
const fossilMuseum = sourceOf("Natural History Museum: how fossils are formed", "https://www.nhm.ac.uk/discover/how-are-fossils-formed.html");
const mesas = sourceOf("Science Feedback: mesas and buttes are not ancient trees", "https://science.feedback.org/review/mesas-buttes-and-similar-landforms-are-created-by-deposition-and-erosion-they-are-not-the-remains-of-ancient-trees/");
const armadillo = sourceOf("Lead Stories: the Causeway is not armadillo skin", "https://leadstories.com/hoax-alert/2024/05/fact-check-northern-irelands-giants-causeway-is-not-petrified-giant-armadillo-skin-its-volcanic-rock.html");
const heimaeyCheck = sourceOf("Lead Stories: elephant-shaped rocks are not proof of giants", "https://leadstories.com/hoax-alert/2022/10/fact-check-elephant-shaped-rock-formations-are-not-proof-of-giants-they-had-volcanic-origins.html");
const sinaiCheck = sourceOf("Lead Stories: the dragon head photo", "https://leadstories.com/hoax-alert/2024/03/fact-check-photo-does-not-show-dragon-head-mud-fossil-remains.html");
const cardiffMuseum = sourceOf("Onondaga Historical Association: the Cardiff Giant", "https://www.cnyhistory.org/2014/10/cardiff-giant/");
const cardiffGypsum = sourceOf("JSTOR Daily: the Cardiff Giant", "https://daily.jstor.org/cardiff-giant-biggest-hoax-19th-century");

const placeSource = (id: string, match: string): SourceLink => petrifiedGiantPlaces.find((place) => place.id === id)!.sources.find((source) => source.name.includes(match))!;

const small = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Every photo says where it was taken and what people see in the rock, so the pictures can be read on their own. */
const photos: PlacePhoto[] = petrifiedGiantPlaces.flatMap(({id, name, href, country, looksLike, photo}) => (photo
    ? [{id, name, href, photo: {...photo, caption: `${country}: ${small(looksLike)}. ${photo.caption ?? ""}`.trim()}}]
    : []));

const placesTitle = "Petrified Giants, Place by Place";

const placesTable: SourcedTable = {
    id: "petrified-giant-places",
    title: "Animal-shaped rocks: where they are and what they are made of",
    columns: ["Place", "Country", "Looks like", "Kind of rock", "How it formed", "Can you visit?"],
    rows: petrifiedGiantPlaces.map((place) => ({
        cells: [
            place.href ? {text: place.name, href: place.href} : place.name,
            place.country,
            place.looksLike,
            place.rock,
            place.formed,
            place.visit
        ],
        sources: place.sources
    })),
    note: "Rules change. Check the park or the land’s owner before you go."
};

const legendTable: SourcedTable = {
    id: "petrified-giant-legends",
    title: "What people tell about these rocks",
    columns: ["Place", "Who tells it", "What is told", "Since when"],
    rows: [
        {cells: ["Naka Cave", "People of Bueng Kan", "A naga king, Pu Sri Lue (also Pu Ue Lue), is bound to guard the cave after a sad love story. In one telling he was cursed to stone", "No date given"], sources: [placeSource("naka-cave", "Thai government"), sourceOf("Thairath: legends of the naga (in Thai)", "https://www.thairath.co.th/news/society/2237538")]},
        {cells: ["Yongduam", "People of Jeju", "A dragon fled with the jade bead of Hallasan’s mountain god and was shot down. Another telling speaks of a serpent that longed to be a dragon", "No date given"], sources: [placeSource("yongduam", "Encyclopedia"), placeSource("yongduam", "Visit Jeju")]},
        {cells: ["Saruiwa", "The birth story of Iki Island", "A god tied the new island down with eight pillars so it would not drift away. Saruiwa is one of them", "No date given"], sources: [placeSource("saruiwa", "Iki City"), sourceOf("Iki tourism federation: Saruiwa (in Japanese)", "https://www.ikikankou.com/spot/10093")]},
        {cells: ["Hvítserkur", "Icelandic folk tale", "A troll set out to smash the church bells of Þingeyrar. The sun rose and turned it to stone", "No date given"], sources: [placeSource("hvitserkur", "North Iceland")]},
        {cells: ["Terelj Turtle Rock", "A tour company’s account of local belief", "King Galdan hid treasure here, and people honour the rock as a treasure rock", "The time of the war with the Manchu"], sources: [sourceOf("Escape to Mongolia (a tour company): Turtle Rock", "https://www.escapetomongolia.com/blog/turtle-rock")]},
        {cells: ["Bear Lodge (Devils Tower)", "Kiowa", "Seven girls run from bears. The rock grows and lifts them, the bears claw its sides, and the girls become the stars we call the Pleiades", "Written down in 1897"], sources: [sourceOf("National Park Service: first stories", "https://www.nps.gov/deto/learn/historyculture/first-stories.htm")]},
        {cells: ["Bear Lodge (Devils Tower)", "Arapaho, Cheyenne, Crow and Lakota", "Each nation has its own account, many with a great bear whose claws mark the rock. The place is sacred today", "Written down in 1932 from spoken history"], sources: [sourceOf("National Park Service: first stories", "https://www.nps.gov/deto/learn/historyculture/first-stories.htm"), sourceOf("National Park Service: a sacred site", "https://www.nps.gov/deto/learn/historyculture/reverence.htm")]},
        {cells: ["Den of Nargun", "Gunaikurnai", "The Nargun, half human and half stone, lives in the cave. The stories kept children close to camp and people away from a sacred place", "No date given. The place is culturally important today"], sources: [placeSource("den-of-nargun", "Mitchell"), sourceOf("Parks Victoria: cultural heritage", "https://www.parks.vic.gov.au/places-to-see/parks/mitchell-river-national-park/things-to-do/cultural-heritage")]},
        {cells: ["Tiger’s Nest", "Buddhists of Bhutan", "Guru Rinpoche flew here on a tigress, a woman follower who took her shape, to tame harmful spirits", "Tradition places it in the 8th century. The temple was finished in 1694"], sources: [placeSource("tigers-nest", "Paro"), placeSource("tigers-nest", "Rubin")]},
        {cells: ["Sigiriya", "Sinhalese tradition", "The lion is the forefather of kings. A great lion of brick and plaster once stood at the way up, and its paws remain", "The story of the lion ancestor is in the Mahavamsa, a chronicle"], sources: [placeSource("sigiriya", "National Geographic")]},
        {cells: ["Giant’s Causeway", "Irish legend", "The giant Finn McCool built a road across the sea to meet a Scottish rival", "No date given"], sources: [placeSource("causeway", "British"), sourceOf("Tourism Ireland: Giant’s Causeway", "https://www.ireland.com/en-au/things-to-do/attractions/giants-causeway/")]}
    ],
    note: "For the other places we found no old story, only a name. We have not made one up."
};

const claimTable: SourcedTable = {
    id: "petrified-giant-claims",
    title: "Claims you will meet online",
    columns: ["The claim", "What is true"],
    rows: [
        {cells: ["The Giant’s Causeway is the skin of a huge petrified armadillo", "It is basalt that cracked into columns as lava cooled. The person who posted the claim said it was entertainment"], sources: [armadillo, placeSource("causeway", "British")]},
        {cells: ["The elephant at Heimaey was a real animal turned to stone", "It is basalt carved by the sea and wind"], sources: [heimaeyCheck, placeSource("heimaey", "Perlan")]},
        {cells: ["Flat-topped hills are the stumps of giant trees", "There is no evidence for it. A hard layer on top protects the softer rock under it, and the sides wear back. Mars has such hills too"], sources: [mesas]},
        {cells: ["A dragon’s head with a glowing eye lies in the Sinai", "The mountain is real. The eye in the shared video appears to have been added, and nothing shows the rock was ever an animal"], sources: [sinaiCheck]},
        {cells: ["A petrified giant man was dug up in New York in 1869", "It was made. George Hull had a figure carved from gypsum and had it buried on a farm in Cardiff. A scientist saw chisel marks on it"], sources: [cardiffMuseum, cardiffGypsum]}
    ]
};

export const petrifiedGiantsPost: BlogPost = {
    slug: "petrified-giants-animals-stone",
    canonicalUrl: "https://animaldex.app/blog/petrified-giants-animals-stone",
    title: "Petrified Giants: 20 Animal-Shaped Rocks, Legends & Real Geology",
    description: "A world field guide to petrified animals and so-called petrified giants—where to find 20 animal-shaped rock formations, the myths attached to them, and what geology actually says.",
    publishedAt: "2026-07-29",
    updatedAt: "2026-12-29",
    featuredImage: {
        src: `${imageBase}/hvitserkur-reflection.webp`,
        alt: "Hvítserkur, a basalt rock in Iceland shaped like a drinking animal, mirrored in still water",
        width: 1600,
        height: 902,
        caption: "Hvítserkur, Iceland. Photo: Tetiana Syrova, CC0, from Wikimedia Commons. Resized."
    },
    readingMinutes: 20,
    author: "AnimalDex Field Guide",
    tags: [
        "Petrified Giants",
        "Petrified Animals",
        "Animal-Shaped Rocks",
        "Legendary Earth Beasts",
        "Geology",
        "Mythology"
    ],
    searchIntents: [
        "petrified giants",
        "petrified animals",
        "giant petrified animals",
        "animals turned to stone",
        "animal shaped rock formations",
        "rocks that look like animals",
        "petrified giant snake",
        "petrified elephant rock",
        "petrified dragon",
        "shark fin cove rock",
        "legendary animals in stone",
        "are petrified giants real"
    ],
    speciesSlugs: legendaryEarthBeastEntries.map((beast) => beast.slug),
    relatedSlugs: ["was-all-rock-once-alive-red-soil-blood", "real-petrified-animals-fossil-sites-to-visit"],
    tableOfContents: [
        "Quick Answer: Are Petrified Giants Real?",
        "Petrified Animal or Animal-Shaped Rock?",
        "Where Are the Petrified Giants? A Map",
        "Petrified Giant Pictures: The Real Places",
        placesTitle,
        "Rocks That Look Like Animals, and Why We See Them",
        "What the Legends Say, Place by Place",
        "Naka Cave: Thailand’s Petrified Snake",
        "The 20 S-Tier Legendary Earth Beasts",
        "Serpents, Dragons and Scale-Like Stone",
        "Ocean Giants and Coastal Sentinels",
        "Elephants, Rhinos and Desert Beasts",
        "Sacred Guardians and Mythic Places",
        "Claims You Will Meet Online",
        "Videos: How the Rocks Formed",
        "How to Visit Responsibly",
        "Is This a Real Photo, or AI?",
        "How to Evaluate a Petrified Giant Claim",
        "Final Verdict"
    ],
    sections: [
        {
            kicker: "Evidence first",
            title: "Quick Answer: Are Petrified Giants Real?",
            paragraphs: [
                "There is no accepted scientific evidence that mountain-sized animals or mythic giants were turned into the enormous rock formations shared online as “petrified giants.” Those formations are real and often spectacular, but their animal resemblance is normally explained by ordinary geology—erosion, weathering, fractures, uplift, volcanic activity and differences in how hard and soft rock wear away.",
                "Real petrified animals do exist as fossils. Fossilisation can preserve bone, shell and occasionally fine anatomical detail when minerals fill spaces or replace original material. A fossil is supported by anatomy, geological context and expert study; a cliff that resembles a sleeping dragon from one viewpoint is not, by resemblance alone, a fossil.",
                "That does not make animal-shaped rocks less meaningful. Around the world, communities have connected striking landforms with bears, serpents, lions, tigers, trolls and guardians. This guide treats those stories with respect while keeping folklore, AnimalDex world-building and geological evidence clearly labelled."
            ],
            pullQuote: "The rocks are real. The resemblance is real. The claim that they are giant fossilised bodies is not supported by current evidence.",
            blocks: [
                {
                    kind: "answers",
                    items: [
                        {question: "Are petrified animals real?", answer: "Yes. Animal remains can turn to stone as fossils: water carries minerals into bone or shell and leaves them there.", sources: [fossilMuseum]},
                        {question: "Are petrified trees real?", answer: "Yes. Logs buried fast can fill with silica and keep the shape of the wood.", sources: [petrifiedWood]},
                        {question: "Are petrified giant mountains real?", answer: "No. The places below are rock that formed in ordinary ways. None has been shown to be an animal’s body.", sources: [mesas]}
                    ]
                }
            ]
        },
        {
            title: "Petrified Animal or Animal-Shaped Rock?",
            paragraphs: [],
            table: {
                columns: ["What you are looking at", "What it means", "What would support it"],
                rows: [
                    {
                        cells: [
                            "A genuine fossil",
                            "Preserved remains or traces of past life, sometimes mineralised or replaced by stone.",
                            "Diagnostic anatomy, consistent scale, geological context, laboratory or museum study and peer-reviewed description."
                        ]
                    },
                    {
                        cells: [
                            "An animal-shaped landform",
                            "A natural outcrop, arch, sea stack, ridge or cave whose outline resembles an animal.",
                            "Mapped rock units and known processes such as erosion, jointing, uplift, volcanism, wind, rain or waves."
                        ]
                    },
                    {
                        cells: [
                            "A sacred or legendary place",
                            "A landscape understood through living tradition, oral history, religion or local folklore.",
                            "Community knowledge and cultural sources—not a claim that the story must be literal geology."
                        ]
                    },
                    {
                        cells: [
                            "An AnimalDex Legendary Earth Beast",
                            "A creative S-tier animal guide that links a real place to a real species and a clearly labelled legendary form.",
                            "A real capture location, the real animal behind it, respectful travel guidance and a clear line between myth and geology."
                        ]
                    }
                ]
            }
        },
        {
            kicker: "Real places",
            title: "Where Are the Petrified Giants? A Map",
            paragraphs: [
                "Here are 25 real places. Most belong to the beasts in our field guide below; six more are rocks that people often share as petrified giants. Each name in the list under the map jumps to the photo of that place, or to the table if we have no photo."
            ],
            blocks: [
                {kind: "map", label: "Map of animal-shaped rocks around the world", places: petrifiedGiantPlaces.map(({id, name, lat, lng, photo}) => ({id, name, lat, lng, to: photo ? undefined : "petrified-giants-place-by-place"}))}
            ]
        },
        {
            title: "Petrified Giant Pictures: The Real Places",
            paragraphs: [
                "These are photographs of the places themselves, not paintings or computer pictures. Each one names its maker and licence. We found no photo we may use for Naka Cave or Frog Rock, so they have none."
            ],
            blocks: [{kind: "photos", photos}]
        },
        {
            title: placesTitle,
            paragraphs: [
                "The same 25 places, with the kind of rock at each one, how it formed, and whether you can go."
            ],
            blocks: [{kind: "table", table: placesTable}]
        },
        {
            title: "Rocks That Look Like Animals, and Why We See Them",
            paragraphs: [
                "Humans are exceptionally good at finding familiar forms in ambiguous scenes. Seeing an animal in a cloud, face in a cliff or creature in a rock is called pareidolia. NASA uses the same term for Martian hills and rocks that appear bear-like, snake-like or face-like even though their shapes have geological causes.",
                "Animal-shaped rocks are also helped by differential erosion. Wind, water, waves, freeze-thaw cycles and gravity attack weaknesses in rock. Harder layers may remain while softer material disappears, leaving an arch that reads as legs, a ridge that reads as a spine or a sea stack that reads as a fin.",
                "The effect changes with viewpoint, weather and light. A formation can look unmistakably like an elephant at sunset and like ordinary sandstone from behind. That tension—between what the land is and what the mind sees—is exactly why these places generate stories."
            ]
        },
        {
            title: "What the Legends Say, Place by Place",
            paragraphs: [
                "These stories belong to people. Many are still told, and some places are sacred today. A story is not a claim about geology, and geology does not make the story worth less."
            ],
            blocks: [{kind: "table", table: legendTable}]
        },
        {
            title: "Naka Cave: Thailand’s Petrified Snake",
            paragraphs: [
                "Naka Cave is in Phu Langka National Park in Bueng Kan province. Rock there is cracked into a pattern like the scales of a huge snake.",
                "A geologist at Thailand’s Department of Mineral Resources told Thai PBS that the rock is sandstone about 70 to 80 million years old, from a time when the area was a desert. The scale pattern came much later, probably within the last 100,000 years, as the surface cracked. The government tourism page calls these sun cracks and links them to daily heating and cooling.",
                "People of the region tell of a naga king bound to guard the cave. You can read about our own field guide form of it at Naga Snake. We have no photo of the cave that we may use, so none is shown here. Visitors are asked not to touch or mark the rock."
            ],
            inlineLinks: [{text: "Naga Snake", slug: "naga-snake", href: "/legendary-earth-beasts/naga-snake"}]
        },
        {
            kicker: "Complete AnimalDex field guide",
            title: "The 20 S-Tier Legendary Earth Beasts",
            paragraphs: [
                "AnimalDex currently recognises 20 S-tier Legendary Earth Beasts. Each is tied to a real location or landform family and anchored to a real animal species. “Legendary” describes the collection tier and story layer—not a scientific claim that the rock was once that animal."
            ],
            cards: legendaryCards
        },
        {
            title: "Serpents, Dragons and Scale-Like Stone",
            paragraphs: [
                "Naka Cave in Bueng Kan, Thailand, is the collection’s strongest “petrified serpent” candidate. Its rounded rock pattern resembles overlapping scales, while regional Naga traditions give the resemblance a deeper cultural frame. Thailand’s government tourism portal describes the site as a legendary Naga realm and notes the scale-like pattern. In AnimalDex it becomes Naga Snake, anchored to the King Cobra.",
                "Jeju Dragon Head at Yongduam Rock layers coastal volcanic erosion with a story of a dragon struck down while seeking a sacred stone. Sinai Dragon uses a dragon-head silhouette in South Sinai, while Dragon’s Back Ridge Serpent in Hong Kong draws its identity from the winding ridge. Stone Dragon is the broader Geo-Legendary template for formations that look reptilian but have no well-documented local dragon tradition.",
                "The important distinction is source quality. A named local tradition belongs in the mythology section; a formation that merely looks dragon-like belongs in visual interpretation. Both can be fascinating without being presented as fossil proof."
            ],
            speciesSlugs: [
                "naga-snake",
                "jeju-dragon-head",
                "sinai-dragon",
                "dragons-back-ridge-serpent",
                "stone-dragon"
            ]
        },
        {
            title: "Ocean Giants and Coastal Sentinels",
            paragraphs: [
                "Stone Shark Fin is found at Shark Fin Cove near Davenport, California, where the offshore sea stack has a dorsal-fin silhouette. Waves and coastal erosion explain the rock; the Great White Shark gives AnimalDex its biological anchor. The route to the beach is steep and can be hazardous, so the overlook and current local access guidance matter more than recreating a risky photograph.",
                "Stone Whale Pod comes from Hin Sam Wan, or Three Whale Rock, in Thailand: three long sandstone masses that appear to swim through the forest canopy. Sleeping Sea Lion belongs to Kicker Rock, also called León Dormido, in the Galápagos. Coastal Seal Stone covers seal-like rocks, among them the salt-pitted sandstone of the Jialeshui coast in Taiwan.",
                "These are ideal examples of silhouette doing the storytelling. A fin, arched back or resting profile needs only a few geological lines before the brain completes the animal."
            ],
            speciesSlugs: [
                "stone-shark-fin",
                "stone-whale-pod",
                "sleeping-sea-lion",
                "coastal-seal-stone"
            ]
        },
        {
            title: "Elephants, Rhinos and Desert Beasts",
            paragraphs: [
                "Jabal AlFil—Elephant Rock—in AlUla, Saudi Arabia rises 52 metres from the sand. Its body-and-trunk arch was carved from sandstone by weather over immense time. It becomes AlUla Sand Elephant, anchored to the African Bush Elephant.",
                "Sardinia’s Fairy-Tomb Elephant adds archaeology to the silhouette: Roccia dell’Elefante contains ancient rock-cut tombs known as domus de janas, often translated as fairy houses. Hvítserkur in Iceland is variously read as a rhino, elephant, dragon or drinking beast and carries a famous troll-turned-to-stone story; AnimalDex calls it Troll Rhino Beast.",
                "Steppe Turtle in Mongolia, Desert Camel Sentinel in Cappadocia and New Mexico, and Rain Frog Stone near Mudgee show how simple body plans become durable visual symbols: a domed shell, two humps or the compact crouch of a frog."
            ],
            speciesSlugs: [
                "alula-sand-elephant",
                "fairy-tomb-elephant",
                "troll-rhino-beast",
                "steppe-turtle",
                "desert-camel-sentinel",
                "rain-frog-stone"
            ]
        },
        {
            title: "Sacred Guardians and Mythic Places",
            paragraphs: [
                "Some formations matter for more than resemblance. Bear Lodge, widely known as Devils Tower, is sacred to many Northern Plains tribes. The National Park Service records multiple distinct oral traditions involving bears and explains that many Indigenous names for the formation reference a bear. AnimalDex’s Great Bear Claw Guardian should be read through that living cultural significance, not reduced to internet “giant claw marks.”",
                "The Den of Nargun in Victoria is a culturally important Gunaikurnai place. The Nargun is described in tradition as a fierce stone being. Visitors should stay out of the cave and follow Parks Victoria and Traditional Owner guidance. Royal Lion Rock at Sigiriya connects an ancient fortress identity with the lion, while Sky Tigress at Bhutan’s Tiger’s Nest centres the tradition of Guru Rinpoche arriving on a tigress.",
                "Monkey Pillar at Saruiwa on Iki Island is linked with a divine island-anchor legend. These places demonstrate why myth should not be treated as failed science: it can carry identity, ethics, memory and relationship to Country in a completely different register."
            ],
            speciesSlugs: [
                "great-bear-claw-guardian",
                "nargun-stone-beast",
                "royal-lion-rock",
                "sky-tigress",
                "monkey-pillar"
            ]
        },
        {
            title: "Claims You Will Meet Online",
            paragraphs: [
                "Some pictures travel with a story that is not true. Here is each claim next to what the sources show."
            ],
            blocks: [
                {kind: "table", table: claimTable},
                {
                    kind: "photos",
                    photos: [
                        {
                            id: "cardiff-giant",
                            name: "The Cardiff Giant, a made “petrified man”",
                            photo: {
                                src: `${imageBase}/cardiff.webp`,
                                alt: "An old black and white photograph of the Cardiff Giant, a carved stone figure of a man lying down",
                                width: 1400,
                                height: 1036,
                                caption: "The picture itself is marked “Copyright secured 1869 by C. O. Gott”, the year the figure was dug up. The figure is now shown at The Farmers’ Museum in Cooperstown, New York.",
                                author: "C. O. Gott, copied by Bain News Service, Library of Congress",
                                licence: "Public domain",
                                sourceUrl: "https://commons.wikimedia.org/wiki/File:Cardiff_Giant_LCCN2014693762.jpg",
                                changes: "Resized."
                            }
                        }
                    ]
                }
            ]
        },
        {
            title: "Videos: How the Rocks Formed",
            paragraphs: [
                "Three films, played from their makers’ own YouTube channels."
            ],
            blocks: [
                {
                    kind: "videos",
                    videos: [
                        {youtubeId: "Gwy7GqE-G9o", title: "The Story Behind This Giant Rock in the Middle of a Field", channel: "PBS Terra", channelUrl: "https://www.youtube.com/@pbsterra", about: "About Devils Tower."},
                        {youtubeId: "2Yj9pQprm8I", title: "Geology of Joshua Tree Animation", channel: "JoshuaTreeNPS", channelUrl: "https://www.youtube.com/@JoshuaTreeNPS", about: "How the granite boulders formed. It has no sound."},
                        {youtubeId: "N0o_D5Ay1vg", title: "Explore Numerous Layers of Petrified Trees: Yellowstone National Park", channel: "Myron Cook Geology", channelUrl: "https://www.youtube.com/@myroncook", about: "A geologist looks at real petrified trees."}
                    ]
                }
            ]
        },
        {
            title: "How to Visit Responsibly",
            cards: [
                {
                    label: "Check the official source",
                    body: "Opening hours, permits, closures, tide conditions and trail access can change. Use the park or destination authority before travelling."
                },
                {
                    label: "Keep sacred stories in context",
                    body: "Name the community connected to a tradition, avoid blending distinct stories together and follow requests about restricted places, photography and access."
                },
                {
                    label: "Know the rules of these places",
                    body: "Do not enter the Den of Nargun. Do not climb Jabal AlFil. At Devils Tower, leave prayer cloths alone and think about staying off the Tower in June. In Naka Cave, do not touch the rock."
                },
                {
                    label: "Use safe viewpoints",
                    body: "Do not climb unstable arches, sea stacks or cliff edges for a forced-perspective image. Respect barriers and stay clear of waves and rockfall zones."
                },
                {
                    label: "Leave the geology where it is",
                    body: "Do not chip, collect, carve or move rock, fossils or cultural material. Take photographs and field notes instead."
                }
            ],
            paragraphs: []
        },
        {
            title: "Is This a Real Photo, or AI?",
            paragraphs: [
                "A picture of a giant animal made of rock can be a real place, a real place with something added, or a picture that was never taken at all. Four checks help.",
                "First, find the place on a map. A real formation has a name and a spot. Second, look for other people’s photos of it from other sides and in other years. Third, search by the picture itself and try to find who posted it first. Fourth, read the park’s or survey’s own page about the place."
            ],
            blocks: [
                {
                    kind: "answers",
                    items: [
                        {question: "How do I search by a picture?", answer: "Google’s image search (Lens) lists pages that carry the same or a similar picture.", sources: [sourceOf("Google: search with an image", "https://support.google.com/websearch/answer/1325808")]},
                        {question: "What should I distrust?", answer: "A caption that changes from post to post. The one that spreads is often the most exciting one, not the true one.", sources: [sourceOf("Snopes: how to search by image", "https://www.snopes.com//articles/400681/how-to-perform-reverse-image-searches/")]}
                    ]
                }
            ]
        },
        {
            title: "How to Evaluate a Petrified Giant Claim",
            paragraphs: [
                "Start by reverse-searching the image and identifying the location. Viral compilations often mix several formations, rotate photographs or remove the scale and horizon. Then look for an official geological description from a park, survey, museum or university.",
                "Ask whether the proposed anatomy continues through the rock in a biologically coherent way. A fossil claim needs more than an outline: it should show diagnostic structures, consistent proportions and an appropriate geological setting. Search for published fossil work rather than relying on visual annotations drawn over a photograph.",
                "Finally, separate three questions: What is the rock? What does it resemble? What stories do people tell about it? A strong answer can honour all three without forcing them into one literal explanation."
            ],
            pullQuote: "Location first, geology second, cultural context third—and resemblance last."
        },
        {
            title: "Final Verdict",
            paragraphs: [
                "Petrified giants are compelling as a search idea, visual tradition and doorway into mythology, but they are not an established class of giant fossil animals. Real petrification happens at biological scales and leaves evidence that can be examined. Animal-shaped mountains and sea stacks are usually landforms interpreted through pareidolia and story.",
                "To see real petrified animals, read our guide to fossil sites you can visit. To know which rock was once alive, and why red soil is not blood, read the article on rock and blood.",
                "The better discovery is not that geology has hidden a dead menagerie in plain sight. It is that wind, water, heat, ice and time can create forms vivid enough to become guardians, monsters and animals in human memory. AnimalDex’s S-tier Legendary Earth Beasts turn that intersection into a global field guide—grounded in real species, real places and clearly labelled wonder."
            ],
            inlineLinks: [
                {text: "our guide to fossil sites you can visit", slug: "real-petrified-animals-fossil-sites-to-visit", href: "/blog/real-petrified-animals-fossil-sites-to-visit"},
                {text: "the article on rock and blood", slug: "was-all-rock-once-alive-red-soil-blood", href: "/blog/was-all-rock-once-alive-red-soil-blood"}
            ]
        }
    ],
    faq: [
        {
            question: "Are petrified giants real?",
            answer: "There is no accepted scientific evidence that mountain-sized people or animals became the giant rock formations circulated online. Genuine petrified fossils exist, but they are identified through anatomy, geological context and scientific study—not silhouette alone."
        },
        {
            question: "Can an entire animal turn to stone?",
            answer: "Parts of organisms can fossilise through mineralisation, replacement, moulds or casts under rare conditions. Fossilisation does not preserve a giant animal as an unchanged, mountain-sized exterior body."
        },
        {
            question: "Why do rocks look so much like animals?",
            answer: "Erosion and weathering create arches, ridges and isolated stacks, while pareidolia makes the brain recognise familiar animals in those ambiguous shapes."
        },
        {
            question: "Is Naka Cave a petrified giant snake?",
            answer: "Naka Cave has striking scale-like rock patterns and strong Naga associations, but official descriptions identify it as a natural rock formation. No accepted evidence shows that it is the fossilised body of a giant snake."
        },
        {
            question: "Where is Shark Fin Cove?",
            answer: "Shark Fin Cove is near Davenport on California’s central coast. Its offshore sea stack resembles a shark’s dorsal fin. Access terrain can be steep, so visitors should check current local guidance and use safe viewpoints."
        },
        {
            question: "Is this picture of a petrified giant real?",
            answer: "Check it: find the place on a map, look for other photos of it, search by the picture, and read the park’s own page. If nobody can name the place, do not trust the story."
        },
        {
            question: "What are AnimalDex Legendary Earth Beasts?",
            answer: "They are S-tier field-guide entries that pair dramatic animal-linked places with real species. The legendary form is a creative and cultural layer, not a claim that the landform is a literal fossil."
        }
    ],
    sources: [
        {label: "NASA — Pareidolia, seeing shapes in the cosmos", href: "https://www.nasa.gov/image-article/pareidolia-seeing-shapes-cosmos/"},
        {label: "National Park Service — Petrified wood", href: petrifiedWood.url},
        {
            label: "U.S. Geological Survey — Modes of fossil preservation",
            href: "https://www.usgs.gov/publications/modes-fossil-preservation"
        },
        {
            label: "U.S. Geological Survey — Find-A-Feature: Fossil",
            href: "https://www.usgs.gov/educational-resources/find-a-feature-fossil"
        },
        {
            label: "Natural History Museum — How fossils are formed",
            href: "https://www.nhm.ac.uk/discover/how-are-fossils-formed.html"
        },
        {
            label: "NASA Science — Pareidolia in animal-like rocks",
            href: "https://science.nasa.gov/blog/celebrating-halloween-and-investigating-ghoulish-rocks-from-the-red-planet/"
        },
        {
            label: "National Park Service — Devils Tower or Bear Lodge?",
            href: "https://www.nps.gov/articles/devilstower.htm"
        },
        {
            label: "National Park Service — How Devils Tower formed",
            href: "https://www.nps.gov/deto/learn/nature/tower-formation.htm"
        },
        {
            label: "Thailand Government — Naka Cave, legendary Naga realm",
            href: "https://thailand.go.th/event-detail/explore-naka-cave---the-legendary-naga-realm-of-bueng-kan-the-path-to-faith"
        },
        {
            label: "Experience AlUla — Elephant Rock",
            href: "https://www.experiencealula.com/en/places-to-go/elephant-rock"
        },
        {
            label: "Parks Victoria — Den of Nargun",
            href: "https://www.parks.vic.gov.au/places-to-see/sites/den-of-nargun"
        },
        {
            label: "Parks Victoria — Aboriginal culture in parks",
            href: "https://www.parks.vic.gov.au/managing-country-together/aboriginal-cultural-heritage/experience-aboriginal-culture-in-parks"
        }
    ]
};
