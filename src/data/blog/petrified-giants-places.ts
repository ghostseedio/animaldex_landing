/**
 * The places in the petrified giants article: what each rock is, where, how it formed, whether you can go, the photo of
 * that very place and the pages that say so. The article's map, table and photos are all made from this one list.
 */
import type {CreditedPhoto, SourceLink} from "@/lib/sourced-content";

export type GiantPlace = {
    id: string;
    name: string;
    /** Our own page about the place. */
    href?: string;
    country: string;
    looksLike: string;
    rock: string;
    formed: string;
    visit: string;
    sources: SourceLink[];
    lat: number;
    lng: number;
    /** A photo of this exact place under an open licence. Without one there is none. */
    photo?: CreditedPhoto;
};

export const petrifiedGiantPlaces: GiantPlace[] = [
    {
        "id": "naka-cave",
        "name": "Naka Cave",
        "href": "/legendary-earth-beasts/naga-snake",
        "country": "Thailand",
        "looksLike": "Giant snake (its scales)",
        "rock": "Sandstone, about 70 to 80 million years old",
        "formed": "The rock surface cracked into a scale pattern (“sun cracks”), probably within the last 100,000 years",
        "visit": "Yes, in Phu Langka National Park. It has closed each May. Do not touch the rock",
        "sources": [
            {
                "name": "Thai PBS: a government geologist on Naka Cave (in Thai)",
                "url": "https://www.thaipbs.or.th/news/content/293071"
            },
            {
                "name": "Thai government: Naka Cave",
                "url": "https://thailand.go.th/event-detail/explore-naka-cave---the-legendary-naga-realm-of-bueng-kan-the-path-to-faith"
            },
            {
                "name": "Thairath: Naka Cave reopens (in Thai)",
                "url": "https://www.thairath.co.th/news/local/2862208"
            },
            {
                "name": "Thai PBS: cave rules (in Thai)",
                "url": "https://www.thaipbs.or.th/news/content/296271"
            }
        ],
        "lat": 17.9523,
        "lng": 104.1043
    },
    {
        "id": "yongduam",
        "name": "Yongduam, the Dragon Head Rock",
        "href": "/legendary-earth-beasts/jeju-dragon-head",
        "country": "South Korea",
        "looksLike": "Dragon’s head",
        "rock": "A thick aa lava flow, 10 metres (33 ft) high",
        "formed": "Waves took away the wall of an old lava channel",
        "visit": "Yes, from the marked path",
        "sources": [
            {
                "name": "Encyclopedia of Korean Culture: Yongduam (in Korean)",
                "url": "https://encykorea.aks.ac.kr/Article/E0074975"
            },
            {
                "name": "Visit Jeju: Yongduam",
                "url": "https://www.visitjeju.net/s/1000000000500469"
            }
        ],
        "lat": 33.51604,
        "lng": 126.51198,
        "photo": {
            "src": "/images/blog/petrified-giants/yongduam.webp",
            "alt": "Yongduam on Jeju, a dark lava rock rising from the sea like a dragon’s head",
            "width": 1250,
            "height": 833,
            "caption": "Taken 26 December 2015.",
            "author": "안범진",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:%EC%9A%A9%EB%91%90%EC%95%94.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "saruiwa",
        "name": "Saruiwa, the Monkey Rock",
        "href": "/legendary-earth-beasts/monkey-pillar",
        "country": "Japan",
        "looksLike": "Monkey looking away",
        "rock": "Basalt, 45 metres (148 ft) high",
        "formed": "A sea cliff worn by waves",
        "visit": "Yes, seen from land or sea",
        "sources": [
            {
                "name": "Iki City handbook: Saruiwa (PDF, in Japanese)",
                "url": "https://www.city.iki.nagasaki.jp/material/files/group/2/cityplanning_kaitei_05youran.pdf"
            },
            {
                "name": "Nagasaki visitors' guide: Saru Iwa",
                "url": "https://www.discover-nagasaki.com/en/sightseeing/100057"
            }
        ],
        "lat": 33.81258,
        "lng": 129.65542,
        "photo": {
            "src": "/images/blog/petrified-giants/saruiwa.webp",
            "alt": "Saruiwa on Iki Island, a sea cliff shaped like a monkey’s head seen from the side",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 3 November 2007.",
            "author": "Asanagi",
            "licence": "CC0",
            "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Saruiwa_of_Iki_island_2007.JPG",
            "changes": "Resized."
        }
    },
    {
        "id": "hin-sam-wan",
        "name": "Hin Sam Wan, Three Whale Rock",
        "href": "/legendary-earth-beasts/stone-whale-pod",
        "country": "Thailand",
        "looksLike": "Three whales",
        "rock": "Reddish brown sandstone, laid down about 75 million years ago",
        "formed": "Desert dunes and ponds turned to stone, later shaped by wind and rain along cracks",
        "visit": "Yes. Live Science reports that the smallest rock is closed",
        "sources": [
            {
                "name": "Thailand's Department of Mineral Resources: Phu Sing geology (PDF, in Thai)",
                "url": "https://data.dmr.go.th/dataset/606facac-99ab-4a81-94b2-e9630f68861e/resource/4a126aa1-3b5a-4175-9512-16c60397bd79/download/66_.pdf"
            },
            {
                "name": "Live Science: Three Whale Rock",
                "url": "https://www.livescience.com/planet-earth/geology/three-whale-rock-thailands-75-million-year-old-stone-leviathans-that-look-like-theyre-floating-in-a-sea-of-trees"
            }
        ],
        "lat": 18.25101,
        "lng": 103.81394,
        "photo": {
            "src": "/images/blog/petrified-giants/hin-sam-wan.webp",
            "alt": "The long sandstone ridges of Hin Sam Wan above the forest in Bueng Kan",
            "width": 1400,
            "height": 933,
            "caption": "Taken 13 July 2025.",
            "author": "Somsakwiki2569",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:%E0%B8%AB%E0%B8%B4%E0%B8%99%E0%B8%AA%E0%B8%B2%E0%B8%A1%E0%B8%A7%E0%B8%B2%E0%B8%AC_%E0%B8%88.%E0%B8%9A%E0%B8%B6%E0%B8%87%E0%B8%81%E0%B8%B2%E0%B8%AC.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "alula",
        "name": "Jabal AlFil, Elephant Rock",
        "href": "/legendary-earth-beasts/alula-sand-elephant",
        "country": "Saudi Arabia",
        "looksLike": "Elephant with its trunk down",
        "rock": "Sandstone, 52 metres (171 ft) high",
        "formed": "Wind, rain and winter ice broke down a great plateau and left this piece",
        "visit": "Yes. No climbing",
        "sources": [
            {
                "name": "Royal Commission for AlUla: geology booklet (PDF)",
                "url": "https://www.rcu.gov.sa/getmedia/2000c5da-065a-462e-b21f-ae02db505a53/AlUla-Geology-Booklet-V2-Final.pdf"
            },
            {
                "name": "Experience AlUla: Jabal AlFil",
                "url": "https://experiencealula.com/en/discover-alula/nature-outdoors/jabal-alfil"
            }
        ],
        "lat": 26.6892,
        "lng": 37.9816,
        "photo": {
            "src": "/images/blog/petrified-giants/alula.webp",
            "alt": "Jabal AlFil in AlUla, a sandstone arch shaped like an elephant and its trunk",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 2 May 2023.",
            "author": "Uhooep",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Elephant_rock,_Al-%27Ula.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "castelsardo",
        "name": "Roccia dell’Elefante",
        "href": "/legendary-earth-beasts/fairy-tomb-elephant",
        "country": "Sardinia, Italy",
        "looksLike": "Elephant",
        "rock": "Trachyte, a volcanic rock",
        "formed": "A block broke off Monte Castellazzu, rolled down and weathered",
        "visit": "Yes, it stands beside the road",
        "sources": [
            {
                "name": "Sardinia tourism: Elephant Rock",
                "url": "https://www.sardegnaturismo.it/en/node/15034"
            }
        ],
        "lat": 40.88968,
        "lng": 8.74622,
        "photo": {
            "src": "/images/blog/petrified-giants/castelsardo.webp",
            "alt": "The reddish Elephant Rock near Castelsardo, with a trunk-like arm of stone",
            "width": 1250,
            "height": 834,
            "caption": "Taken 30 April 2010.",
            "author": "Vid Pogacnik",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Roccia_dell%27Elefante_2010.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "hvitserkur",
        "name": "Hvítserkur",
        "href": "/legendary-earth-beasts/troll-rhino-beast",
        "country": "Iceland",
        "looksLike": "Rhino, elephant or dragon",
        "rock": "Basalt, 15 metres (49 ft) high",
        "formed": "A sea stack shaped by waves",
        "visit": "Yes, from a viewing platform or the beach",
        "sources": [
            {
                "name": "North Iceland tourism: Hvítserkur",
                "url": "https://www.northiceland.is/en/place/hvitserkur"
            },
            {
                "name": "Visit Iceland: the Vatnsnes peninsula",
                "url": "https://www.visiticeland.com/article/around-vatnsnes-peninsula/"
            }
        ],
        "lat": 65.60648,
        "lng": -20.63563,
        "photo": {
            "src": "/images/blog/petrified-giants/hvitserkur.webp",
            "alt": "Hvítserkur, a basalt sea stack that looks like an animal drinking",
            "width": 1100,
            "height": 825,
            "caption": "Taken 5 August 2016.",
            "author": "Unukorno",
            "licence": "CC BY 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Hvitserkur_2016_01.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "terelj",
        "name": "Turtle Rock, Terelj",
        "href": "/legendary-earth-beasts/steppe-turtle",
        "country": "Mongolia",
        "looksLike": "Turtle",
        "rock": "Granite, according to a tour company. We found no survey record",
        "formed": "Erosion of the granite",
        "visit": "Yes, on foot from the parking area",
        "sources": [
            {
                "name": "Mongolia Trips (a tour company): Turtle Rock",
                "url": "https://www.mongolia-trips.com/guide-mongolia/attraction/turtle-rock"
            }
        ],
        "lat": 47.90753,
        "lng": 107.42288,
        "photo": {
            "src": "/images/blog/petrified-giants/terelj.webp",
            "alt": "Turtle Rock in Gorkhi-Terelj National Park, a round granite mass like a turtle",
            "width": 1400,
            "height": 788,
            "caption": "Taken 28 September 2019.",
            "author": "Dan Nevill from Seattle, WA, United States",
            "licence": "CC BY 2.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/2.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Turtle_Rock,_Terelj_National_Park,_Mongolia_(48810749331).jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "devrent",
        "name": "Devrent Valley camel",
        "href": "/legendary-earth-beasts/desert-camel-sentinel",
        "country": "Turkey",
        "looksLike": "Camel",
        "rock": "Tuff, which is hardened volcanic ash",
        "formed": "Wind and water wore the ash rock into shapes",
        "visit": "Yes. Some rocks are fenced",
        "sources": [
            {
                "name": "NASA Earth Observatory: Cappadocia",
                "url": "https://science.nasa.gov/?p=1102256"
            },
            {
                "name": "Hürriyet Daily News: Devrent Valley",
                "url": "https://hurriyetdailynews.com/amp/valley-in-turkeys-cappadocia-opens-to-an-imaginary-world-116607"
            }
        ],
        "lat": 38.67232,
        "lng": 34.8857,
        "photo": {
            "src": "/images/blog/petrified-giants/devrent.webp",
            "alt": "A tuff pinnacle in Devrent Valley shaped like a standing camel",
            "width": 1400,
            "height": 933,
            "caption": "Taken 17 September 2011.",
            "author": "José Luiz",
            "licence": "CC BY-SA 3.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:%27Camel%27_in_Devrent_(1).JPG",
            "changes": "Resized."
        }
    },
    {
        "id": "camel-rock-nm",
        "name": "Camel Rock, Tesuque Pueblo",
        "href": "/legendary-earth-beasts/desert-camel-sentinel",
        "country": "New Mexico, USA",
        "looksLike": "Resting camel",
        "rock": "Sandstone",
        "formed": "Wind and rain",
        "visit": "Seen near the entrance to Tesuque Pueblo. Respect Pueblo land",
        "sources": [
            {
                "name": "New Mexico tourism: Tesuque Pueblo",
                "url": "https://www.newmexico.org/native-culture/native-communities/tesuque-pueblo/"
            }
        ],
        "lat": 35.82475,
        "lng": -105.97919,
        "photo": {
            "src": "/images/blog/petrified-giants/camel-rock-nm.webp",
            "alt": "Camel Rock at Tesuque Pueblo, a sandstone hump and head like a resting camel",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 20 April 2008.",
            "author": "Cathy (Cathy from USA)",
            "licence": "CC BY-SA 2.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/2.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Camel_Rock.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "frog-rock",
        "name": "Frog Rock, Mudgee",
        "href": "/legendary-earth-beasts/rain-frog-stone",
        "country": "Australia",
        "looksLike": "Crouching frog",
        "rock": "Granite",
        "formed": "We found no record of how it got its shape",
        "visit": "Yes, seen from the road",
        "sources": [
            {
                "name": "New South Wales government: Frog Rock",
                "url": "https://www.nsw.gov.au/visiting-and-exploring-nsw/locations-and-attractions/frog-rock"
            },
            {
                "name": "Mudgee Region tourism: Frog Rock",
                "url": "https://www.visitmudgeeregion.com.au/things-to-do/great-outdoors/frog-rock"
            }
        ],
        "lat": -32.465,
        "lng": 149.66778
    },
    {
        "id": "jialeshui",
        "name": "Jialeshui coast",
        "href": "/legendary-earth-beasts/coastal-seal-stone",
        "country": "Taiwan",
        "looksLike": "Seals, rabbits and toads",
        "rock": "Sandstone and shale from the deep sea, late Miocene",
        "formed": "Salt weathering pits and carves the sandstone",
        "visit": "Yes, a coastal scenic area",
        "sources": [
            {
                "name": "Taiwan Forestry agency: Jialeshui geoheritage (in Chinese)",
                "url": "https://landscape.forest.gov.tw/Front/land_search/Landscape.aspx?id=kVsq7hIIvoI%3D&Sn=31"
            }
        ],
        "lat": 22.00282,
        "lng": 120.87358,
        "photo": {
            "src": "/images/blog/petrified-giants/jialeshui.webp",
            "alt": "Pitted and rounded sandstone on the Jialeshui coast in southern Taiwan",
            "width": 1400,
            "height": 933,
            "caption": "The photo shows the weathered rock of this coast, not one named animal. Taken 7 December 2020.",
            "author": "Tslai",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Kenting_National_Park_(9286)_1.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "dragons-back",
        "name": "Dragon’s Back",
        "href": "/legendary-earth-beasts/dragons-back-ridge-serpent",
        "country": "Hong Kong",
        "looksLike": "Dragon’s spine",
        "rock": "Mostly volcanic ash rock (tuff), with granite toward the south",
        "formed": "We found no record of how the ridge got its shape",
        "visit": "Yes, stage 8 of the Hong Kong Trail",
        "sources": [
            {
                "name": "Hong Kong Geotechnical Engineering Office: Geological Report 355 (PDF)",
                "url": "https://www.cedd.gov.hk/filemanager/eng/content_1002/er355.pdf"
            },
            {
                "name": "Hong Kong Geotechnical Engineering Office: geology guidebook (PDF)",
                "url": "https://www.cedd.gov.hk/filemanager/eng/content_429/hkgeologyguidebook_e.pdf"
            },
            {
                "name": "Hong Kong's parks department: Shek O Country Park",
                "url": "https://www.afcd.gov.hk/english/country/cou_vis/cou_vis_cou/cou_vis_cou_so/cou_vis_cou_so.html"
            }
        ],
        "lat": 22.2357,
        "lng": 114.2437,
        "photo": {
            "src": "/images/blog/petrified-giants/dragons-back.webp",
            "alt": "The rolling ridge path of Dragon’s Back above the sea in Hong Kong",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 23 January 2015.",
            "author": "rheins",
            "licence": "CC BY 3.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/3.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:%E9%BE%99%E8%84%8A%E5%BE%84_-_Dragon%27s_Back_Trail_-_2015.01_-_panoramio.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "devils-tower",
        "name": "Bear Lodge, Devils Tower",
        "href": "/legendary-earth-beasts/great-bear-claw-guardian",
        "country": "Wyoming, USA",
        "looksLike": "A bear’s claw marks",
        "rock": "Phonolite porphyry, a rock that was once magma",
        "formed": "Magma cooled underground about 50 million years ago into columns. Erosion began to uncover it 5 to 10 million years ago",
        "visit": "Yes. It is sacred to many tribes. Climbers are asked to stay off in June",
        "sources": [
            {
                "name": "National Park Service: how Devils Tower formed",
                "url": "https://www.nps.gov/deto/learn/nature/tower-formation.htm"
            },
            {
                "name": "National Park Service: climbing at Devils Tower",
                "url": "https://www.nps.gov/deto/planyourvisit/climbing.htm"
            },
            {
                "name": "National Park Service: a sacred site",
                "url": "https://www.nps.gov/deto/learn/historyculture/reverence.htm"
            }
        ],
        "lat": 44.59056,
        "lng": -104.71528,
        "photo": {
            "src": "/images/blog/petrified-giants/devils-tower.webp",
            "alt": "Devils Tower, a great rock of tall columns that look scratched from top to bottom",
            "width": 1400,
            "height": 925,
            "caption": "Taken 16 August 2010.",
            "author": "James St. John",
            "licence": "CC BY 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Columnar-jointed_porphyritic_phonolite_(Eocene,_49_Ma;_Devils_Tower,_Wyoming,_USA)_48.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "den-of-nargun",
        "name": "Den of Nargun",
        "href": "/legendary-earth-beasts/nargun-stone-beast",
        "country": "Australia",
        "looksLike": "A being half human and half stone",
        "rock": "Mudstone under sandstone and pebbly sandstone",
        "formed": "Water wore out the soft mudstone beneath the harder rock",
        "visit": "A culturally important Gunaikurnai place. You are asked not to enter the cave. Check Parks Victoria for closures",
        "sources": [
            {
                "name": "Victorian government survey, archived copy: Den of Nargun",
                "url": "https://soilhealth.ccmaknowledgebase.vic.gov.au/vro_archive/egregn_clean/pages/eg_lf_sites_significance_8322_5.html"
            },
            {
                "name": "Parks Victoria: Mitchell River National Park",
                "url": "https://www.parks.vic.gov.au/places-to-see/parks/mitchell-river-national-park"
            }
        ],
        "lat": -37.70211,
        "lng": 147.35598,
        "photo": {
            "src": "/images/blog/petrified-giants/nargun.webp",
            "alt": "The rock overhang of the Den of Nargun, seen from outside the cave",
            "width": 1100,
            "height": 619,
            "caption": "Taken 1 May 2021.",
            "author": "Deeeeeeeejay",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Den_of_Nargun.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "sigiriya",
        "name": "Sigiriya, the Lion Rock",
        "href": "/legendary-earth-beasts/royal-lion-rock",
        "country": "Sri Lanka",
        "looksLike": "The name means lion rock. A built lion once guarded the way up",
        "rock": "Granite, or a rock like it",
        "formed": "NASA calls it likely the plug of an old volcano",
        "visit": "Yes",
        "sources": [
            {
                "name": "NASA Earth Observatory: Sigiriya",
                "url": "https://science.nasa.gov/earth/earth-observatory/sri-lankas-granite-fortress-149543"
            },
            {
                "name": "National Geographic: Sigiriya",
                "url": "https://www.nationalgeographic.com/history/history-magazine/article/sri-lanka-sigiriya-fortress"
            }
        ],
        "lat": 7.95694,
        "lng": 80.75972,
        "photo": {
            "src": "/images/blog/petrified-giants/sigiriya.webp",
            "alt": "The steep-sided rock of Sigiriya rising from the forest",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 19 June 2023.",
            "author": "Zarniwoop und Zarquon",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Sigiriya_from_Pidurangala_2023.jpg",
            "changes": "Cropped and resized."
        }
    },
    {
        "id": "tigers-nest",
        "name": "Tiger’s Nest, Paro Taktsang",
        "href": "/legendary-earth-beasts/sky-tigress",
        "country": "Bhutan",
        "looksLike": "A tigress in the story, not in the rock’s shape",
        "rock": "A cliff. We found no record of the kind of rock",
        "formed": "We found no record",
        "visit": "Yes. It is a living Buddhist temple",
        "sources": [
            {
                "name": "Paro district government: Tiger's Nest",
                "url": "https://paro.gov.bt/religious-site/taktshang-tiger-nest-monastery/"
            },
            {
                "name": "Rubin Museum: Taktsang",
                "url": "https://rubinmuseum.org/projecthimalayanart/essays/taktsang-monastery/"
            }
        ],
        "lat": 27.49191,
        "lng": 89.36349,
        "photo": {
            "src": "/images/blog/petrified-giants/tigers-nest.webp",
            "alt": "The Tiger’s Nest monastery built on a steep cliff above the Paro valley",
            "width": 1400,
            "height": 933,
            "caption": "Taken 23 May 2018.",
            "author": "Bernard Gagnon",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Taktsang_Monastery,_Bhutan_01.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "kicker-rock",
        "name": "Kicker Rock, León Dormido",
        "href": "/legendary-earth-beasts/sleeping-sea-lion",
        "country": "Galápagos, Ecuador",
        "looksLike": "Sleeping sea lion",
        "rock": "Tuff, hardened volcanic ash",
        "formed": "What is left of a volcanic cone, carved by the sea",
        "visit": "By boat, with a guide authorised by the national park",
        "sources": [
            {
                "name": "University of Oregon: Galápagos volcanoes course",
                "url": "https://pages.uoregon.edu/drt/Research/Volcanic%20Galapagos/presentation.view@_id=9889959127044&_page=3&_part=1&.html"
            },
            {
                "name": "Galápagos Conservancy: park rules",
                "url": "https://www.galapagos.org/travel/park-rules/"
            }
        ],
        "lat": -0.77709,
        "lng": -89.51995,
        "photo": {
            "src": "/images/blog/petrified-giants/kicker-rock.webp",
            "alt": "Kicker Rock, two tall tuff walls standing in the sea off San Cristóbal",
            "width": 1400,
            "height": 928,
            "caption": "Taken 26 January 2013.",
            "author": "Xxchangwoo0120xx",
            "licence": "CC BY-SA 3.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Le%C3%B3n_Dormido_(Kicker_Rock).JPG",
            "changes": "Resized."
        }
    },
    {
        "id": "shark-fin",
        "name": "Shark Fin Cove",
        "href": "/legendary-earth-beasts/stone-shark-fin",
        "country": "California, USA",
        "looksLike": "Shark’s fin",
        "rock": "Very likely mudstone, like the cliffs here",
        "formed": "Waves cut the cliff and left a piece standing",
        "visit": "Yes. The path down is narrow and steep",
        "sources": [
            {
                "name": "US Geological Survey: map of the sea floor off Davenport (PDF)",
                "url": "https://pubs.usgs.gov/of/2015/1191/ofr20151191_pamphlet.pdf"
            },
            {
                "name": "Santa Cruz Life: Shark Fin Cove",
                "url": "https://santacruzlife.com/shark-fin-cove/"
            }
        ],
        "lat": 37.00333,
        "lng": -122.18636,
        "photo": {
            "src": "/images/blog/petrified-giants/shark-fin.webp",
            "alt": "A sharp dark rock at Shark Fin Cove shaped like a shark’s fin",
            "width": 1400,
            "height": 933,
            "caption": "Taken 15 August 2019.",
            "author": "Thomson200",
            "licence": "CC0",
            "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Shark_Fin_at_Shark_Fin_Cove,_Aug_2019.jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "heimaey",
        "name": "Elephant Rock, Heimaey",
        "country": "Iceland",
        "looksLike": "Elephant drinking",
        "rock": "Basalt",
        "formed": "Lava cooled into cracked blocks, then the sea and wind carved them. The 1973 eruption did not make it",
        "visit": "Yes, best seen by boat, or from the golf course",
        "sources": [
            {
                "name": "Perlan museum, Reykjavík: Elephant Rock",
                "url": "https://perlan.is/articles/elephant-rock-iceland"
            },
            {
                "name": "Visit Westman Islands: Elephant Rock",
                "url": "https://visitwestmanislands.com/elephant-rock-in-iceland/"
            }
        ],
        "lat": 63.4394,
        "lng": -20.311,
        "photo": {
            "src": "/images/blog/petrified-giants/heimaey.webp",
            "alt": "Elephant Rock on Heimaey, a cliff with a trunk of cracked basalt reaching into the sea",
            "width": 950,
            "height": 670,
            "caption": "Taken 17 August 2014.",
            "author": "Diego Delso",
            "licence": "CC BY-SA 4.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Roca_del_elefante,_Heimaey,_Islas_Vestman,_Su%C3%B0urland,_Islandia,_2014-08-17,_DD_036.JPG",
            "changes": "Resized."
        }
    },
    {
        "id": "causeway",
        "name": "Giant’s Causeway",
        "country": "Northern Ireland",
        "looksLike": "A giant’s road, not an animal",
        "rock": "Basalt columns, about 60 million years old",
        "formed": "A deep pool of lava cooled slowly and cracked as it shrank",
        "visit": "Yes, a national nature reserve",
        "sources": [
            {
                "name": "British Geological Survey: Giant's Causeway",
                "url": "https://www.bgs.ac.uk/discovering-geology/maps-and-resources/office-geology/the-giants-causeway-and-causeway-coast/"
            },
            {
                "name": "Northern Ireland environment department: nature reserve",
                "url": "https://www.daera-ni.gov.uk/articles/giants-causeway-national-nature-reserve"
            }
        ],
        "lat": 55.24083,
        "lng": -6.51167,
        "photo": {
            "src": "/images/blog/petrified-giants/causeway.webp",
            "alt": "Tight rows of many-sided basalt columns at the Giant’s Causeway",
            "width": 1400,
            "height": 927,
            "caption": "Taken 23 January 2010.",
            "author": "Chmee2",
            "licence": "CC BY 3.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/3.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Giant%27s_Causeway_(14).JPG",
            "changes": "Resized."
        }
    },
    {
        "id": "turtle-rock-utah",
        "name": "Turtle Rock, Dinosaur National Monument",
        "country": "Utah, USA",
        "looksLike": "Turtle",
        "rock": "Entrada Sandstone",
        "formed": "Ancient desert dune sand turned to stone, then worn away",
        "visit": "Yes, seen from Cub Creek Road",
        "sources": [
            {
                "name": "National Park Service, archived copy: Turtle Rock",
                "url": "https://web.archive.org/web/2024id_/https://www.nps.gov/places/turtle-rock.htm"
            },
            {
                "name": "National Park Service: Entrada Sandstone",
                "url": "https://www.nps.gov/arch/learn/nature/geologicformations.htm"
            }
        ],
        "lat": 40.42326,
        "lng": -109.2104,
        "photo": {
            "src": "/images/blog/petrified-giants/turtle-rock-utah.webp",
            "alt": "Turtle Rock, a rounded mound of pale sandstone in Dinosaur National Monument",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 9 June 2012.",
            "author": "James St. John",
            "licence": "CC BY 2.0",
            "licenceUrl": "https://creativecommons.org/licenses/by/2.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Entrada_Sandstone_(Middle_Jurassic;_Turtle_Rock,_Dinosaur_National_Monument,_Utah,_USA)_1_(48794228708).jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "whale-rock",
        "name": "Whale Rock, Joshua Tree",
        "country": "California, USA",
        "looksLike": "Whale’s head",
        "rock": "Granite",
        "formed": "Magma cooled underground. Cracks and groundwater rounded the blocks, and floods uncovered them",
        "visit": "Yes, near the Arch Rock Trail",
        "sources": [
            {
                "name": "National Park Service: Whale Rock",
                "url": "https://www.nps.gov/places/whale-rock.htm"
            },
            {
                "name": "National Park Service: Joshua Tree geology",
                "url": "https://www.nps.gov/jotr/learn/nature/geologicformations.htm"
            }
        ],
        "lat": 33.98619,
        "lng": -116.01553,
        "photo": {
            "src": "/images/blog/petrified-giants/whale-rock.webp",
            "alt": "Whale Rock in Joshua Tree, a granite head with a mouth-like crack",
            "width": 1400,
            "height": 934,
            "caption": "Taken 10 December 2022.",
            "author": "Joshua Tree National Park",
            "licence": "Public domain",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:Whale_Rock_(52850512847).jpg",
            "changes": "Resized."
        }
    },
    {
        "id": "elephant-joshua",
        "name": "Elephant Rock, Joshua Tree",
        "country": "California, USA",
        "looksLike": "Elephant seen from the side",
        "rock": "Granite",
        "formed": "The same history as Whale Rock",
        "visit": "Yes, seen from Park Boulevard",
        "sources": [
            {
                "name": "National Park Service: Elephant Rock near Skull Rock",
                "url": "https://www.nps.gov/places/elephant-rock-near-skull-rock.htm"
            },
            {
                "name": "National Park Service: Joshua Tree geology",
                "url": "https://www.nps.gov/jotr/learn/nature/geologicformations.htm"
            }
        ],
        "lat": 33.99776,
        "lng": -116.05941,
        "photo": {
            "src": "/images/blog/petrified-giants/elephant-rock-joshua-tree.webp",
            "alt": "A large granite boulder shaped like an elephant’s head and trunk, with a person sitting below it",
            "width": 1400,
            "height": 788,
            "caption": "Seen from the side near Skull Rock. The National Park Service page gives no date for the photo.",
            "author": "Samantha Laarman, National Park Service",
            "licence": "Public domain",
            "sourceUrl": "https://www.nps.gov/places/elephant-rock-near-skull-rock.htm",
            "changes": "Resized."
        }
    },
    {
        "id": "elephant-rocks",
        "name": "Elephant Rocks State Park",
        "country": "Missouri, USA",
        "looksLike": "A line of elephants",
        "rock": "Pink granite, 1.5 billion years old",
        "formed": "Magma cooled slowly. Weathering along cracks rounded the blocks",
        "visit": "Yes, on the Braille Trail",
        "sources": [
            {
                "name": "Missouri Department of Conservation: Elephant Rocks",
                "url": "https://mdc.mo.gov/discover-nature/places/natural-areas/elephant-rocks"
            }
        ],
        "lat": 37.65179,
        "lng": -90.6898,
        "photo": {
            "src": "/images/blog/petrified-giants/elephant-rocks.webp",
            "alt": "Huge round pink granite boulders in a row at Elephant Rocks State Park",
            "width": 1400,
            "height": 1050,
            "caption": "Taken 4 July 2013.",
            "author": "Fredlyfish4",
            "licence": "CC BY-SA 3.0",
            "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0",
            "sourceUrl": "https://commons.wikimedia.org/wiki/File:The_Elephant_Rocks.JPG",
            "changes": "Resized."
        }
    }
];
