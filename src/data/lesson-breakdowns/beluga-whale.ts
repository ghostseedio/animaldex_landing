import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const noaa = {name: "NOAA Fisheries, beluga whale", url: "https://www.fisheries.noaa.gov/species/beluga-whale"};
const ridgway = {name: "Ridgway and others 2012, Current Biology", url: "https://pubmed.ncbi.nlm.nih.gov/23098588/"};
const panova = {name: "Panova and Agafonov 2017, Animal Cognition", url: "https://pubmed.ncbi.nlm.nih.gov/28956181/"};
const mishima = {name: "Mishima and others 2015, Zoological Letters", url: "https://pubmed.ncbi.nlm.nih.gov/26605072/"};
const richard = {name: "Richard and others 2024, Animal Cognition", url: "https://pubmed.ncbi.nlm.nih.gov/38429515/"};
const zahn = {name: "Zahn and others 2021, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/34499678/"};
const mymrin = {name: "Mymrin and Huntington 1999, Arctic", url: "https://journalhosting.ucalgary.ca/index.php/arctic/article/download/63966/47901"};
const kin = {name: "O'Corry-Crowe and others 2020, Scientific Reports", url: "https://pubmed.ncbi.nlm.nih.gov/32651398/"};
const cabrol = {name: "Cabrol and others 2025, Scientific Reports", url: "https://pubmed.ncbi.nlm.nih.gov/39979473/"};
const nelson = {name: "E. W. Nelson, The Eskimo About Bering Strait, 1899", url: "https://archive.org/details/eskimoaboutberin00nelsrich"};
const quebec = {name: "Whales Online (GREMM), the St. Lawrence beluga's history", url: "https://baleinesendirect.org/en/il-etait-une-fois-le-beluga-du-saint-laurent/"};
const npr = {name: "NPR, 2023 (New Hampshire Public Radio)", url: "https://www.nhpr.org/2023-05-30/a-beluga-whale-a-suspected-russian-spy-has-reappeared-after-four-years"};

export const belugaWhale: LessonBreakdown = {
    slug: "beluga-whale",
    name: "beluga whale",
    oneThing: "flexibility",
    about: "The beluga is about flexibility: changing its sound, its shape or its habits to fit where it is and who it is with. It bends a lot, though not without limit.",
    species: "Everything here is about one species, Delphinapterus leucas. Several studies of its voice and imitation were of a few whales in human care, and a row says so.",
    features: [
        {
            feature: "Many kinds of sound",
            does: "It whistles, squeals, moos, chirps and clicks, so much that it is called the “canary of the sea”.",
            suggests: "More than one way to say a thing.",
            sources: [noaa]
        },
        {
            feature: "Copying a human voice",
            does: "A white whale in human care began on its own to make sounds like human speech, which the researchers took to be vocal learning.",
            suggests: "A voice can learn a shape it was not born with.",
            sources: [ridgway]
        },
        {
            feature: "Taking up the neighbours' whistles",
            does: "A beluga moved in with bottlenose dolphins began copying their whistles within two months, and one of its own call types seemed to drop away.",
            suggests: "Join a new crowd and you start to speak its way.",
            sources: [panova]
        },
        {
            feature: "A call of its own",
            does: "In five belugas in human care, the call they made most when alone differed from whale to whale, enough to match it to the right animal about four times out of five.",
            suggests: "Adapting does not mean losing your own voice.",
            sources: [mishima]
        },
        {
            feature: "A head that changes shape",
            does: "Belugas reshape the soft bulge on the forehead, mostly while they are with others and in their line of sight. It seems to work as a signal.",
            suggests: "The message is shaped for whoever is watching.",
            sources: [richard]
        },
        {
            feature: "A neck that turns",
            does: "Its neck bones are not fused, so it can nod and move its head from side to side.",
            suggests: "Look around instead of turning the whole body.",
            sources: [noaa]
        },
        {
            feature: "No fin on its back",
            does: "It has a low ridge instead of a back fin, which lets it swim easily under floating ice.",
            suggests: "Drop what would snag.",
            sources: [noaa]
        },
        {
            feature: "Pushing up through thin ice",
            does: "Hunters in Chukotka report that belugas can break ice up to 10 to 15 cm (4 to 6 in) thick by pushing it up with their foreheads.",
            suggests: "When there is no opening, make one.",
            sources: [mymrin]
        },
        {
            feature: "A narrow sonar beam",
            does: "Wild belugas in Greenland pack ice sent loud, narrow clicks. The researchers think this cuts echoes from the ice and helps them find their way through cracks.",
            suggests: "Tune the question to the place you are in.",
            sources: [zahn]
        },
        {
            feature: "Shallows and depths",
            does: "In summer it is usually in shallow coastal water. At other times it can dive to 1,000 m (3,300 ft) for up to 25 minutes.",
            suggests: "One animal, two very different ways of working.",
            sources: [noaa]
        },
        {
            feature: "Scrubbing off old skin",
            does: "Some groups shed their yellowed outer skin each summer, rubbing against coarse gravel in shallow water.",
            suggests: "Change sometimes needs something rough to push against.",
            sources: [noaa]
        },
        {
            feature: "Groups that change",
            does: "Individuals move between groups, and many groups mix relatives with whales that are not close kin.",
            suggests: "Working with new company is normal for it.",
            sources: [noaa, kin]
        },
        {
            feature: "A changing menu",
            does: "In the St. Lawrence estuary of Canada, what individual belugas ate was more varied in 2015 to 2020 than in 1997 to 2003, after conditions changed.",
            suggests: "When the usual supply shifts, so can you.",
            sources: [cabrol]
        },
        {
            feature: "Where bending stops",
            does: "Noise can disturb or deafen them. The Cook Inlet belugas of Alaska fell from about 1,300 to an estimated 279 between 1979 and 2018.",
            suggests: "Flexibility cannot absorb everything.",
            sources: [noaa]
        }
    ],
    beliefs: [
        {
            people: "Unalit (Yup'ik) villagers, as recorded by the naturalist E. W. Nelson",
            place: "Near St. Michael, western Alaska",
            period: "1870s and 1880s (published 1899)",
            belief: "A killed white whale's spirit stays with the body for four days. No sharp tool or loud noise may wound or frighten it.",
            sources: [nelson]
        },
        {
            people: "Iñupiat villagers, as recorded by E. W. Nelson",
            place: "Point Hope, northern Alaska",
            period: "Summer 1881",
            belief: "As a killed beluga was drawn ashore, people on the beach sang it a song of welcome.",
            sources: [nelson]
        },
        {
            people: "Fishers and the government of Quebec",
            place: "St. Lawrence estuary, Canada",
            period: "About 1928 to 1938",
            belief: "Belugas were eating so much cod that they were to blame for its decline. A reward was paid for killing them.",
            sources: [quebec]
        },
        {
            people: "Locals and the public",
            place: "Norway and beyond",
            period: "From 2019",
            belief: "A tame beluga that arrived wearing a harness was a spy trained by the Russian military. Russia neither confirmed nor denied it.",
            sources: [npr]
        }
    ],
    notFound: "We found no ancient text or religious scripture about the beluga that we could check, so none is listed here.",
    agreement: [
        {
            text: "The Unalit rule against loud noise meets science at one point: belugas are very sensitive to sound. Hunters in Chukotka say the same. Whether a dead whale's spirit can be frightened is not something science can test.",
            sources: [nelson, mymrin, noaa]
        },
        {
            text: "The Quebec belief was wrong. A study of 165 belugas' stomachs in 1938 found that they were not behind the collapse of the cod, and ate far less fish than claimed. By then many had been shot.",
            sources: [quebec]
        },
        {
            text: "For the Norwegian whale, one researcher who followed it said it had clearly been trained. That is not the same as proof that it spied.",
            sources: [npr]
        },
        {
            text: "None of these beliefs is about flexibility. That reading is our own, from the voice, the neck and the changing habits."
        }
    ],
    life: {
        tooLittle: "You say it the same way to everyone, then wonder why it does not land.",
        balanced: "You change your words and methods to fit the people and the place, and your voice is still yours.",
        tooMuch: "You copy whoever you are with until your own call drops away.",
        question: "Where could you say the same truth in a different way?"
    },
    article: {
        slug: "beluga-whale-symbolism",
        summary: "Yup'ik villagers in Alaska kept sharp tools and loud noise away from a dead beluga's spirit, while Quebec once paid people to kill belugas for eating too much cod. Science supports the care over noise and not the charge about cod.",
        linkText: "What people have believed about the beluga, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
