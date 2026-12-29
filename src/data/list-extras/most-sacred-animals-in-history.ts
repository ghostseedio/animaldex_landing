import type {ListExtras} from "@/data/list-extras/types";
import type {SourceLink} from "@/lib/sourced-content";

const source = (name: string, url: string): SourceLink => ({name, url});

const ganesha = source("Michael C. Carlos Museum: Ganesha", "https://carlos.emory.edu/htdocs/south-asia/ganesha.html");
const cow = source("Himalayan Academy: the sacred cow", "https://himalayanacademy.com/media/books/what-is-hinduism/web/ch12d.html");
const nagaPanchami = source("Hindu American Foundation: Naga Panchami", "https://www.hinduamerican.org/blog/5-things-to-know-about-naga-panchami");
const muchalinda = source("Los Angeles County Museum of Art: the Buddha sheltered by Muchalinda", "https://collections.lacma.org/object/82762");
const bastet = source("American Research Center in Egypt: cats and Bastet", "https://arce.org/resource/cats-bastet-and-worship-feline-gods/");
const scarab = source("Fitzwilliam Museum: the scarab beetle", "https://fitzmuseum.cam.ac.uk/learn-with-us/look-think-do/the-scarab-beetle");
const komOmbo = source("Egypt’s Ministry of Tourism and Antiquities: Kom Ombo temple", "https://egymonuments.gov.eg/monuments/kom-ombo-temple/");
const ashoka = source("University of California, Berkeley: the lion capital of Ashoka", "https://orias.berkeley.edu/lion-capital-ashoka");
const eagle = source("Citizen Potawatomi Nation Cultural Heritage Center: the eagle aviary", "https://www.potawatomiheritage.com/aviary/");
const peacock = source("National Heritage Board of Singapore: Murugan on his peacock", "https://www.roots.gov.sg/Collection-Landing/listing/1082031");
const sheWolf = source("Capitoline Museums: the she-wolf", "https://www.museicapitolini.org/en/node/2538");
const apollo = source("J. Paul Getty Museum: a lead weight with Apollo’s dolphins", "https://www.getty.edu/art/collection/object/104083");
const tiger = source("National Library of Singapore: the tiger within", "https://biblioasia.nlb.gov.sg/all-sections/vol-12-issue-3-oct-dec-2016-the-tiger-within/");
const bison = source("National Park Service: bison and the Lakota", "https://www.nps.gov/articles/bison_badl.htm");
const bear = source("Japan Tourism Agency: the Ainu and the bear", "https://www.mlit.go.jp/tagengo-db/en/R6-00275.html");
const deer = source("Japan Tourism Agency: the deer of Nara", "https://www.mlit.go.jp/tagengo-db/en/H30-00900.html");
const dove = source("Catechism of the Catholic Church: symbols of the Holy Spirit", "https://www.vatican.va/content/catechism/en/part_one/section_two/chapter_three/article_8/ii_the_name,_titles,_and_symbols_of_the_holy_spirit.html");
const egyptAnimals = source("Pitt Rivers Museum, Oxford: animals in ancient Egypt", "https://prm.web.ox.ac.uk/files/animalpdf-1");

export const mostSacredAnimalsExtras: ListExtras = {
    after: [
        {
            kind: "table",
            table: {
                id: "holy-religious-animals",
                title: "Holy Animals and Religious Animals: Who Holds What Sacred",
                intro: "Each row is one tradition’s own meaning, from one source. Other communities may understand the same animal differently.",
                columns: ["Animal", "Religion or people", "Place", "Period", "What it stands or stood for"],
                rows: [
                    {cells: ["Elephant", "Hindus", "India and beyond", "Living today", "Ganesha, the elephant-headed remover of obstacles"], sources: [ganesha]},
                    {cells: ["Cow", "Hindus", "India and beyond", "Living today", "Revered as standing for all living creatures"], sources: [cow]},
                    {cells: ["Snake (naga)", "Hindus", "South Asia and beyond", "Living today", "Snakes and nagas are honoured, as at the festival of Naga Panchami"], sources: [nagaPanchami]},
                    {cells: ["Snake (naga)", "Buddhists", "Cambodia, Thailand and Laos above all", "This carving: late 13th century", "The serpent king Muchalinda, who sheltered the Buddha from the rain"], sources: [muchalinda]},
                    {cells: ["Cat", "Ancient Egyptians", "Egypt", "From the 2nd millennium BCE", "Bastet, a motherly, protective goddess shown as a cat"], sources: [bastet]},
                    {cells: ["Scarab (dung beetle)", "Ancient Egyptians", "Egypt", "Ancient", "The god Khepri and the sun rising each morning"], sources: [scarab]},
                    {cells: ["Crocodile", "Ancient Egyptians", "Kom Ombo", "Temple of 332 BCE to 395 CE", "Sobek, a god of water, the flood and fertility"], sources: [komOmbo]},
                    {cells: ["Lion", "Buddhists", "Sarnath, India", "About 250 BCE", "Four lions that carry the Buddha’s message in every direction"], sources: [ashoka]},
                    {cells: ["Eagle", "Citizen Potawatomi Nation", "USA (Oklahoma)", "Living today", "One of the most sacred animals: it flies high enough to carry prayers to the Creator"], sources: [eagle]},
                    {cells: ["Peacock", "Hindus", "South India and beyond", "Living today", "The mount of the god Murugan"], sources: [peacock]},
                    {cells: ["Wolf", "Ancient Romans and their heirs", "Rome", "An old story, a later emblem", "A symbol of the city, not a god: the she-wolf of Romulus and Remus"], sources: [sheWolf]},
                    {cells: ["Dolphin", "Greeks", "The Seleucid kingdom, on this market weight", "151 to 150 BCE", "The sacred animal of Apollo"], sources: [apollo]},
                    {cells: ["Tiger", "Chinese tradition", "China", "Ancient times onward", "The white tiger of the west, painted in tombs to protect the dead"], sources: [tiger]},
                    {cells: ["Bison (buffalo)", "Lakota", "Great Plains, North America", "Living today", "An important place in spiritual life and its stories"], sources: [bison]},
                    {cells: ["Bear", "Ainu", "Hokkaido, Japan", "Living culture", "A spirit of the mountains, treated with thanks"], sources: [bear]},
                    {cells: ["Deer", "Followers of Kasuga Taisha shrine", "Nara, Japan", "Living today", "Messengers of a god of the shrine"], sources: [deer]},
                    {cells: ["Dove", "Catholic Christians", "Worldwide", "Living today", "A sign of the Holy Spirit; the bird is not worshipped"], sources: [dove]}
                ]
            }
        },
        {
            kind: "answers",
            id: "animal-worship",
            title: "Animal Worship and Divine Animals: What the Words Mean",
            items: [
                {
                    question: "Is holding an animal sacred the same as animal worship?",
                    answer: "No. Hindus, for example, revere the cow without worshipping her as God. An animal can be honoured, carry a message or stand for a god without being the god.",
                    sources: [cow]
                },
                {
                    question: "Did the ancient Egyptians worship animals?",
                    answer: "Mostly not, and that includes cats. They used animals to picture what their gods were like, so Bastet was shown as a cat. A few cults did centre on a living animal, above all the Apis bull.",
                    sources: [egyptAnimals, bastet]
                },
                {
                    question: "Which divine animals are a god’s companion or sign?",
                    answer: "The peacock carries Murugan, the dolphin belonged to Apollo, and Christians see the dove as a sign of the Holy Spirit.",
                    sources: [peacock, apollo, dove]
                }
            ]
        }
    ]
};
