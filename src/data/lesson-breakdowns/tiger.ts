import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const sdzBehaviour = {name: "San Diego Zoo Wildlife Alliance, behaviour", url: "https://ielc.libguides.com/sdzg/factsheets/tiger/behavior"};
const sdzBody = {name: "San Diego Zoo Wildlife Alliance, body", url: "https://ielc.libguides.com/sdzg/factsheets/tiger/characteristics"};
const sdzDiet = {name: "San Diego Zoo Wildlife Alliance, diet", url: "https://ielc.libguides.com/sdzg/factsheets/tiger/diet"};
const sdzYoung = {name: "San Diego Zoo Wildlife Alliance, young", url: "https://ielc.libguides.com/sdzg/factsheets/tiger/reproduction"};
const sdzThreats = {name: "San Diego Zoo Wildlife Alliance, population and threats", url: "https://ielc.libguides.com/sdzg/factsheets/tiger/population"};
const fennell = {name: "Fennell and others 2019, Journal of the Royal Society Interface", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6544896/"};
const miller = {name: "Miller and others 2013, Journal of Mammalogy", url: "https://www.umt.edu/ungulate-ecology-lab/files/miller2013jm.pdf"};
const carter = {name: "Carter and others 2012, PNAS", url: "https://pubmed.ncbi.nlm.nih.gov/22949642/"};
const yingShao = {name: "Ying Shao, Fengsu Tongyi, chapter 8, Chinese text", url: "https://zh.wikisource.org/wiki/%E9%A2%A8%E4%BF%97%E9%80%9A%E7%BE%A9/8"};
const korea = {name: "National Museum of Korea, The Korean Tiger (Google Arts & Culture)", url: "https://artsandculture.google.com/story/yAUB_exZf_u-JA?hl=en"};
const nanai = {name: "Olga Beldiy 2000, The Northern Review", url: "https://thenorthernreview.ca/index.php/nr/article/download/454/458/1031"};
const mishmi = {name: "Ambika Aiyadurai 2016, Conservation and Society", url: "https://www.environmentandsociety.org/sites/default/files/key_docs/conservatsoc144305-2268288_061802.pdf"};
const kerinci = {name: "McKay and others 2018, PLOS ONE", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC6235252/"};

export const tiger: LessonBreakdown = {
    slug: "tiger",
    name: "tiger",
    oneThing: "focused force",
    about: "The tiger is about focused force: waiting, getting close, and then putting everything into one rush at something big. It usually does this alone, and most tries fail.",
    species: "Everything here is about one species, Panthera tigris. Tigers in Siberian forest and in mangrove swamp live very differently, so a row says where when the study was local.",
    features: [
        {
            feature: "Stripes and an orange coat",
            does: "The stripes hide it in forest and grass. In a computer test of two-colour vision like a deer's, the orange works very well as camouflage.",
            suggests: "Look loud to yourself and still be quiet to the one that matters.",
            sources: [sdzBody, fennell]
        },
        {
            feature: "Close before the rush",
            does: "A tiger typically has to get within about 9 to 24 m (30 to 80 ft) of its prey, unseen, before a rush can work.",
            suggests: "Nearly all of the work comes before the big moment.",
            sources: [sdzBehaviour]
        },
        {
            feature: "A long walk for one chance",
            does: "It walks a long way looking for prey. A night without a kill may cover about 16 to 32 km (10 to 20 miles).",
            suggests: "The chance has to be looked for.",
            sources: [sdzBehaviour]
        },
        {
            feature: "Most tries fail",
            does: "In one study at Kanha in India, Bengal tigers made one kill in 12 attempts. A study of Amur tigers found that fewer than 30% succeeded.",
            suggests: "Force that is aimed can still miss, many times over.",
            sources: [sdzDiet]
        },
        {
            feature: "Big prey, taken alone",
            does: "Tigers hunt alone and are built to catch and kill large animals. In Chitwan, Nepal, their prey averaged 97 kg (214 lb), against 28 kg (62 lb) for leopards.",
            suggests: "It goes for the large thing without a team.",
            sources: [sdzBody, sdzDiet]
        },
        {
            feature: "A bite that fits the job",
            does: "Small prey is usually bitten at the back of the neck. Large prey is held by the throat until it cannot breathe.",
            suggests: "The same strength is used differently for a different size of problem.",
            sources: [sdzDiet]
        },
        {
            feature: "Saving the kill",
            does: "It often drags a kill into cover, and may leave it for a while under leaves, grass, dirt or stones.",
            suggests: "What was hard to win is not wasted.",
            sources: [sdzDiet]
        },
        {
            feature: "One large meal, then days",
            does: "Amur tigers tracked by GPS in Russia made a kill about once every 6.5 days.",
            suggests: "A few big results can matter more than many small ones.",
            sources: [miller]
        },
        {
            feature: "Changing its hours near people",
            does: "In and around Chitwan National Park, tigers used the same places as people but were much less active in the daytime, when people were busiest.",
            suggests: "Sometimes the right move is to wait until the way is clear.",
            sources: [carter]
        },
        {
            feature: "Marking the borders",
            does: "Tigers of both sexes leave scent and scratches in their home areas, especially along the edges.",
            suggests: "A clear sign can do the work of a fight.",
            sources: [sdzBehaviour]
        },
        {
            feature: "A slow schooling",
            does: "Cubs stay with their mother for about 17 to 24 months. They learn to kill by copying and practice.",
            suggests: "Timing is learned, not born finished.",
            sources: [sdzYoung]
        },
        {
            feature: "Not safe from its own prey",
            does: "Water buffalo and gaur, a large wild ox, sometimes kill tigers, and wounds from porcupine quills can lead to death.",
            suggests: "Picking big targets carries a real risk.",
            sources: [sdzBehaviour, sdzYoung]
        }
    ],
    beliefs: [
        {
            people: "Chinese, as written down by the scholar Ying Shao",
            place: "China",
            period: "Eastern Han dynasty, about the 2nd century CE",
            belief: "The tiger is chief of the hundred beasts and can devour demons, so tigers were painted on gates at the year's end to keep harm away.",
            sources: [yingShao]
        },
        {
            people: "Koreans, as described by the National Museum of Korea",
            place: "Korea",
            period: "From ancient times to the Joseon dynasty (1392 to 1897)",
            belief: "The tiger was a guardian and stood for the spirit of the mountain god in Buddhist and folk art.",
            sources: [korea]
        },
        {
            people: "Nanai people",
            place: "The Amur River, Russian Far East",
            period: "Traditional belief, described in 2000",
            belief: "The tiger could be a kind spirit or a harmful one, called amba. The Upper Nanai held it to be the master of the taiga forest.",
            sources: [nanai]
        },
        {
            people: "Idu Mishmi people",
            place: "Dibang Valley, Arunachal Pradesh, India",
            period: "Today (published 2016)",
            belief: "Tigers are elder brothers, born to the same mother as people. Killing one is a grave wrong unless lives or property are threatened.",
            sources: [mishmi]
        },
        {
            people: "Minangkabau and Kerinci communities",
            place: "Around Kerinci Seblat National Park, Sumatra, Indonesia",
            period: "Today (published 2018)",
            belief: "Some hold that a tiger can carry the spirit of an ancestor or a person. Spirit tigers may guard a village and punish those who break its rules.",
            sources: [kerinci]
        },
        {
            people: "Users of traditional Chinese medicine",
            place: "China and other parts of Asia",
            period: "Old practice, still found today",
            belief: "Tiger bone eases arthritis and rheumatic pain. China banned the trade in tiger products in 1993, but demand has not gone.",
            sources: [sdzThreats]
        }
    ],
    agreement: [
        {
            text: "Guardian and master of the forest fit an animal that few others dare to face and that marks the edges of its home. Devouring demons does not come from anything a tiger does. It eats flesh, mostly deer and wild pigs.",
            sources: [sdzDiet, sdzBehaviour]
        },
        {
            text: "Science cannot test whether a tiger is a brother or an ancestor. But one thing fits: in Nepal, tigers and people share the same ground, and tigers stay quieter by day. Some people in Sumatra say the tiger does not want to meet people face to face.",
            sources: [carter, kerinci]
        },
        {
            text: "The belief about bone harms tigers today. We found no clinical trial showing that tiger bone heals anything. All tigers are on Appendix I of the CITES treaty, which carries a ban on commercial trade between countries, and demand for parts still threatens them.",
            sources: [sdzThreats, {name: "NOAA Fisheries, about CITES", url: "https://www.fisheries.noaa.gov/national/international-affairs/convention-international-trade-endangered-species-wild-fauna-and"}]
        },
        {
            text: "None of these beliefs is about focused force, though several are about great strength. That reading is our own, from how the animal hunts."
        }
    ],
    life: {
        tooLittle: "You poke at ten things from a distance and never put your whole weight behind one.",
        balanced: "You pick the thing worth it, get close by patient work, then give it everything, and accept that some tries will miss.",
        tooMuch: "You wait alone for the perfect strike, turn down help, and go after prey big enough to break you.",
        question: "What is the one thing worth your full force, and are you close enough yet?"
    },
    article: {
        slug: "tiger-symbolism",
        summary: "A Han dynasty scholar wrote that tigers devour demons, Mishmi people call the tiger their elder brother, and some in Sumatra say it can carry an ancestor. Another old belief, that tiger bone heals, still puts tigers in danger.",
        linkText: "What people have believed about the tiger, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
