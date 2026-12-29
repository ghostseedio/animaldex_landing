import type {LessonBreakdown} from "@/data/lesson-breakdowns/types";

const barnOwlTrust = {name: "The Barn Owl Trust, barn owl hearing", url: "https://www.barnowltrust.org.uk/barn-owl-facts/barn-owl-hearing/"};
const athens = {name: "Cleveland Museum of Art, Athenian tetradrachm", url: "https://clevelandart.org/art/1916.992"};
const pliny = {name: "Pliny the Elder, Natural History, book 10, chapter 16", url: "https://www.perseus.tufts.edu/hopper/text?doc=Perseus%3Atext%3A1999.02.0137%3Abook%3D10%3Achapter%3D16"};
const nizami = {name: "Cleveland Museum of Art, Nushirwan Listens to the Owls", url: "https://clevelandart.org/art/1944.487"};
const ainu = {name: "Chiri Yukie, Ainu Shin'yōshū, 1923 (in Japanese and Ainu), Aozora Bunko", url: "https://www.aozora.gr.jp/cards/001529/files/44909_29558.html"};
const traffic = {name: "TRAFFIC advisory on owls in India, 2018", url: "https://raptors.cms.int/sites/default/files/document/cms_raptors-tag3_inf2_traffic-owls-illegal-take.pdf"};
const natal = {name: "Buthelezi and others 2025, Journal of Ethnobiology and Ethnomedicine", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12584211/"};

export const owl: LessonBreakdown = {
    slug: "owl",
    name: "owl",
    oneThing: "listening",
    about: "The owl is about listening: keeping quiet enough to catch what cannot yet be seen. Its face, ears and feathers in many kinds are built around picking up a small sound and finding where it came from.",
    species: "There are more than 200 kinds of owl and they differ a lot, so each row says which owls it is about. The barn owl, Tyto alba, has been studied far more closely for hearing than most.",
    features: [
        {
            feature: "Hunting by ear",
            does: "Many owls can find prey in complete darkness by hearing alone. A barn owl can do this for voles and mice hidden under long grass.",
            suggests: "Listening can find what looking cannot.",
            sources: [{name: "Krings and others 2018, Zoology", url: "https://pubmed.ncbi.nlm.nih.gov/29279251/"}, barnOwlTrust]
        },
        {
            feature: "Lopsided ears",
            does: "In the barn owl one ear opening sits higher than the other, which helps it work out whether a sound comes from above or below.",
            suggests: "Hear a thing from two sides before deciding where it is.",
            sources: [barnOwlTrust]
        },
        {
            feature: "A face that gathers sound",
            does: "The ruff of feathers round a barn owl's face improves how well it places a sound, both left to right and up and down.",
            suggests: "Set yourself up to hear well.",
            sources: [{name: "Hausmann and others 2009, PLOS ONE", url: "https://pubmed.ncbi.nlm.nih.gov/19890389/"}]
        },
        {
            feature: "A map made of sound",
            does: "In the barn owl's midbrain, nerve cells answer to sounds from particular places and are laid out as a map of the space around it.",
            suggests: "What you hear is sorted into where and what.",
            sources: [{name: "Knudsen and Konishi 1978, Science", url: "https://pubmed.ncbi.nlm.nih.gov/644324/"}]
        },
        {
            feature: "Ears that keep working",
            does: "Barn owls over 13 years old heard about as well as ones under 2, in a small study of seven birds and one followed to the age of 23.",
            suggests: "The skill can last.",
            sources: [{name: "Krumm and others 2017, Proceedings of the Royal Society B", url: "https://pubmed.ncbi.nlm.nih.gov/28931742/"}]
        },
        {
            feature: "Quiet wings",
            does: "Large wings let owls fly slowly, and comb-like front edges, velvety surfaces and soft fringes cut the noise of the feathers.",
            suggests: "Make less noise yourself.",
            sources: [{name: "Wagner and others 2017, Interface Focus", url: "https://pubmed.ncbi.nlm.nih.gov/28163870/"}]
        },
        {
            feature: "Quiet for whose ears?",
            does: "Silent flight may hide the owl from its prey, or it may stop the owl drowning out what it is listening for. One review leans slightly to the second and calls the question open.",
            suggests: "Your own noise can be what stops you hearing.",
            sources: [{name: "Clark and others 2020, Integrative Organismal Biology", url: "https://pubmed.ncbi.nlm.nih.gov/33791545/"}]
        },
        {
            feature: "Hovering over snow",
            does: "Snow bends the sound of a vole beneath it. The great grey owl hovers straight above before plunging, where the sound misleads it least.",
            suggests: "Move until you are sure where it is coming from.",
            sources: [{name: "Clark and others 2022, Proceedings of the Royal Society B", url: "https://pubmed.ncbi.nlm.nih.gov/36416044/"}]
        },
        {
            feature: "Tube-shaped eyes",
            does: "Owls' eyes are long tubes rather than balls. In the tawny owl each eye sees a narrower sweep than in any other backboned animal measured by then.",
            suggests: "A sharp view can be a narrow one.",
            sources: [
                {name: "Franz-Odendaal and Krings 2019, Developmental Dynamics", url: "https://pubmed.ncbi.nlm.nih.gov/31141246/"},
                {name: "Martin 1984, Vision Research", url: "https://pubmed.ncbi.nlm.nih.gov/6533997/"}
            ]
        },
        {
            feature: "A head that turns far",
            does: "Owls can turn the head as much as 270 degrees each way, so not quite all the way round. Their neck blood vessels are arranged to take it.",
            suggests: "Turn towards what you want to take in.",
            sources: [{name: "Johns Hopkins Medicine, reported by ScienceDaily, 2013", url: "https://www.sciencedaily.com/releases/2013/01/130131144102.htm"}]
        },
        {
            feature: "Not all night birds",
            does: "Some owls are active at dusk or by day. The little owl, for one, has evenly placed ears as an adult.",
            suggests: "One name covers more than one way of living.",
            sources: [{name: "Krings and others 2019, Zoology", url: "https://pubmed.ncbi.nlm.nih.gov/30736925/"}]
        }
    ],
    beliefs: [
        {
            people: "Citizens of ancient Athens",
            place: "Greece",
            period: "449 to 407 BCE",
            belief: "The owl belonged to Athena, the city's patron goddess. Her head was on one side of the silver coin and her owl on the other.",
            sources: [athens]
        },
        {
            people: "Romans, as described by Pliny the Elder",
            place: "Rome",
            period: "77 CE",
            belief: "The horned owl was a funeral bird and a very bad omen in public affairs, a monster of the night with a shriek for a voice.",
            sources: [pliny]
        },
        {
            people: "Readers of the Persian poet Nizami",
            place: "Persia (Iran)",
            period: "A poem of the 1100s, painted about 1555 to 1565",
            belief: "Two owls on a ruin bargain over ruined cities, and a wise minister uses their talk to rebuke his king for war.",
            sources: [nizami]
        },
        {
            people: "Ainu people, in songs written down by Chiri Yukie, an Ainu woman",
            place: "Hokkaido, Japan",
            period: "Published 1923",
            belief: "The owl is a god who sings of his own deeds. In one song he watches over the land and will not return to heaven while people are starving.",
            sources: [ainu]
        },
        {
            people: "Hindu worshippers, and some occult practitioners",
            place: "India",
            period: "Today (reported 2018)",
            belief: "The owl carries Lakshmi, goddess of wealth. Yet some practitioners trap and sacrifice owls in rituals, mostly around the Diwali festival, though trade in them is banned.",
            sources: [traffic]
        },
        {
            people: "Many people in KwaZulu-Natal",
            place: "South Africa",
            period: "Today (published 2025)",
            belief: "Owls are linked with witchcraft, and many of those who make the link call them bad omens and messengers of death and sickness.",
            sources: [natal]
        }
    ],
    agreement: [
        {
            text: "Owls that speak and owls that are listened to turn up in Persian verse and Ainu song. What science finds is the other half: a bird that is exceptionally good at listening.",
            sources: [nizami, ainu, barnOwlTrust]
        },
        {
            text: "Athens tied the owl to a goddess, and many people since have read wisdom in its face. None of the studies here is about cleverness, so we make no claim that owls are wiser than other birds.",
            sources: [athens]
        },
        {
            text: "We found nothing to support the idea that an owl brings death or sickness. The belief still costs owls their lives, while what many owls really do is eat rats and mice, which farmers in several countries have put to use. TRAFFIC also calls the claims made for owl parts unproven.",
            sources: [natal, traffic]
        }
    ],
    life: {
        tooLittle: "You talk over people, answer before they finish, and miss what was quietly said.",
        balanced: "You go quiet, check what you heard from more than one side, and then act on it.",
        tooMuch: "You listen and listen, and never say what you think or do anything about it.",
        question: "Whose quiet signal have you been too loud to hear?"
    },
    article: {
        slug: "owl-symbolism",
        summary: "Athens put Athena's owl on its coins, Pliny called the horned owl a funeral bird, an Ainu song makes the owl a god who watches over people, and many people today still fear it as an omen. The science shows a remarkable listener, not a messenger of death.",
        linkText: "What people have believed about the owl, and how much holds up"
    },
    updatedAt: "2026-12-29"
};
