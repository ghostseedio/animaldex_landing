import {humanDeathsTable} from "@/data/list-extras/human-deaths";
import type {ListBlock} from "@/data/list-extras/types";
import {getExpandedRankingEntries, getRankingPage} from "@/data/rankings";
import {dangerShare, type DangerRank} from "@/data/sourced-rankings";
import {originalAnimalSlug} from "@/lib/same-animal-pages";
import type {ShortAnswer, SourcedTable, SourceLink} from "@/lib/sourced-content";

/**
 * The hundred most dangerous animals in Brazilian Portuguese (/pt/tier-list/animais-mais-perigosos-do-mundo).
 *
 * Only words are written here, and the figures for Brazil. The order, the counts and their sources are read from the
 * English list (rankings.ts, sourced-rankings.ts, list-extras/human-deaths.ts), so the two pages always say the same;
 * a text that changes there and has no translation here fails the test.
 */
export const DANGEROUS_PT_LIST = "most-dangerous-animals";

export const dangerousPtCopy = {
    htmlLang: "pt-BR",
    openGraphLocale: "pt_BR",
    metaTitle: "100 animais mais perigosos do mundo: ranking com números",
    metaDescription: "O mosquito mata cerca de 760 mil pessoas por ano. Cara a cara, crocodilo, hipopótamo e elefante lideram. 100 animais com número, fonte e dados do Brasil.",
    category: "Ranking do AnimalDex",
    title: "Os 100 animais mais perigosos do mundo",
    answer: "Os mosquitos são os que mais matam: cerca de 760 mil pessoas por ano, pelas doenças que transmitem. No cara a cara, animais grandes como crocodilos, hipopótamos e elefantes estão entre os mais letais.",
    topTen: "Os dez primeiros no cara a cara",
    onThisPage: "Nesta página",
    updated: "Atualizado em",
    hub: "Tier lists",
    english: "Read this list in English",
    allLists: "Todas as tier lists do AnimalDex",
    labels: {rank: "Posição", source: "Fonte"}
} as const;

/** The name people in Brazil use; where none is settled, a plain one with the scientific name. */
const NAMES: Record<string, string> = {
    "crocodile": "Crocodilo",
    "hippopotamus": "Hipopótamo",
    "elephant": "Elefante-africano",
    "lion": "Leão",
    "tiger": "Tigre",
    "polar-bear": "Urso-polar",
    "indian-rhinoceros": "Rinoceronte-indiano",
    "leopard": "Leopardo",
    "great-white-shark": "Tubarão-branco",
    "king-cobra": "Cobra-real",
    "nile-crocodile": "Crocodilo-do-nilo",
    "asian-elephant": "Elefante-asiático",
    "saltwater-crocodile": "Crocodilo-de-água-salgada",
    "mugger-crocodile": "Crocodilo-persa",
    "false-gharial": "Falso-gavial",
    "gaur": "Gauro",
    "jaguar": "Onça-pintada",
    "black-caiman": "Jacaré-açu",
    "tiger-shark": "Tubarão-tigre",
    "spotted-hyena": "Hiena-malhada",
    "geography-cone-snail": "Caracol-cone (Conus geographus)",
    "reticulated-python": "Píton-reticulada",
    "bull-shark": "Tubarão-cabeça-chata",
    "komodo-dragon": "Dragão-de-komodo",
    "oceanic-whitetip-shark": "Tubarão-galha-branca-oceânico",
    "blue-ringed-octopus": "Polvo-de-anéis-azuis",
    "brown-bear": "Urso-pardo",
    "american-black-bear": "Urso-negro-americano",
    "american-crocodile": "Crocodilo-americano",
    "cougar": "Onça-parda (suçuarana)",
    "belize-crocodile": "Crocodilo-de-morelet",
    "wild-boar": "Javali",
    "wolf": "Lobo-cinzento",
    "shortfin-mako": "Tubarão-mako (anequim)",
    "american-alligator": "Jacaré-americano",
    "asiatic-black-bear": "Urso-negro-asiático",
    "australian-funnel-web-spider": "Aranha-teia-de-funil-de-sydney",
    "sloth-bear": "Urso-beiçudo",
    "chilean-recluse-spider": "Aranha-marrom (Loxosceles laeta)",
    "coyote": "Coiote",
    "monocled-cobra": "Cobra-de-monóculo",
    "crown-of-thorns-starfish": "Estrela-do-mar-coroa-de-espinhos",
    "domestic-cattle": "Boi",
    "bushmaster": "Surucucu-pico-de-jaca",
    "dromedary-camel": "Dromedário",
    "southern-cassowary": "Casuar-do-sul",
    "australian-box-jellyfish": "Vespa-do-mar (Chironex fleckeri)",
    "desert-horned-viper": "Víbora-de-chifres",
    "western-honey-bee": "Abelha (Apis mellifera)",
    "chinese-cobra": "Naja-chinesa (Naja atra)",
    "asian-hornet": "Vespa-asiática",
    "european-hornet": "Vespão-europeu",
    "brazilian-wandering-spider": "Aranha-armadeira",
    "domestic-horse": "Cavalo",
    "pigmy-rattlesnake": "Cascavel-pigmeia (Sistrurus miliarius)",
    "sidewinder": "Cascavel-chifruda",
    "western-diamondback-rattlesnake": "Cascavel-diamante-ocidental",
    "european-wasp-german-wasp": "Vespa-germânica",
    "sundas-pit-viper": "Víbora-verde (Trimeresurus insularis)",
    "bald-faced-hornet": "Vespa Dolichovespula maculata",
    "bumblebee": "Mamangaba (Bombus)",
    "paper-wasp": "Vespa-do-papel (Polistes)",
    "yellowjacket-hornet": "Vespas do gênero Vespula",
    "brown-recluse": "Aranha-marrom (Loxosceles reclusa)",
    "red-imported-fire-ant": "Formiga-de-fogo (Solenopsis invicta)",
    "common-stingray": "Raia Dasyatis pastinaca",
    "domestic-dog": "Cachorro",
    "domestic-cat": "Gato",
    "milk-snake": "Cobra-do-leite (Lampropeltis triangulum)",
    "blacktip-reef-shark": "Tubarão-de-pontas-negras-do-recife",
    "brown-widow-spider": "Viúva-marrom",
    "platypus": "Ornitorrinco",
    "scalloped-hammerhead": "Tubarão-martelo-recortado",
    "trapdoor-spider": "Aranha-de-alçapão",
    "lionfish": "Peixe-leão",
    "false-widow-spider": "Falsa-viúva-negra (Steatoda grossa)",
    "american-bison": "Bisão-americano",
    "corn-snake": "Cobra-do-milho",
    "ball-python": "Píton-real",
    "tasselled-wobbegong": "Tubarão-tapete (Eucrossorhinus dasypogon)",
    "boa-constrictor": "Jiboia",
    "yellow-sac-spider": "Aranha Cheiracanthium punctorium",
    "gila-monster": "Monstro-de-gila",
    "reef-stonefish": "Peixe-pedra",
    "giant-huntsman-spider": "Aranha-caçadora-gigante",
    "striped-skunk": "Cangambá (Mephitis mephitis)",
    "golden-jackal": "Chacal-dourado",
    "amazonian-giant-centipede": "Centopeia-gigante-da-amazônia",
    "red-fox": "Raposa-vermelha",
    "ocellate-river-stingray": "Arraia-de-fogo (Potamotrygon motoro)",
    "goliath-birdeater": "Tarântula-golias",
    "red-kneed-tarantula": "Caranguejeira-de-joelho-vermelho",
    "wolf-spider": "Aranha-lobo",
    "red-bellied-piranha": "Piranha-vermelha",
    "portuguese-man-o-war": "Caravela-portuguesa",
    "north-american-raccoon": "Guaxinim",
    "jellyfish": "Água-viva",
    "tick": "Carrapato",
    "brown-rat": "Ratazana",
    "southern-black-widow": "Viúva-negra"
};

/** The sentence on each of the first ten, as rankings.ts has it in English. */
const FIRST_TEN: Record<string, string> = {
    "crocodile": "Espera escondido na beira da água, e mais da metade dos ataques registrados matou.",
    "hippopotamus": "Não caça, mas defende a água e os filhotes. Nos registros de um país, mais da metade das pessoas atacadas morreu.",
    "elephant": "Costuma ser calmo. Quando ataca, o tamanho já basta para matar.",
    "lion": "Pode tratar uma pessoa como presa; a maioria dos ataques registrados matou.",
    "tiger": "Caça sozinho, de emboscada, e a maioria dos ataques registrados terminou em morte.",
    "polar-bear": "Caça mamíferos grandes. Ataques a pessoas são raros, mas metade dos registrados matou.",
    "indian-rhinoceros": "Investe de perto, muitas vezes no meio do capim alto.",
    "leopard": "Caçador silencioso, forte o bastante para matar um adulto.",
    "great-white-shark": "É o tubarão com mais mordidas não provocadas registradas; a maioria das pessoas sobrevive.",
    "king-cobra": "Uma picada pode ter veneno suficiente para matar, mas com atendimento no hospital a maioria sobrevive."
};

type HarmWord = {one: string; many: string; of: "dos" | "das"};
const ATTACK: HarmWord = {one: "ataque", many: "ataques", of: "dos"};
const INJURY: HarmWord = {one: "ferimento", many: "ferimentos", of: "dos"};
const ACCIDENT: HarmWord = {one: "acidente", many: "acidentes", of: "dos"};
/** Venomous snakes, spiders, bees, wasps, ants, ticks and centipedes. */
const PRICK: HarmWord = {one: "picada", many: "picadas", of: "das"};
const BITE: HarmWord = {one: "mordida", many: "mordidas", of: "das"};
/** Fish, rays, cone snails and the platypus. */
const STING: HarmWord = {one: "ferroada", many: "ferroadas", of: "das"};
const BURN: HarmWord = {one: "queimadura", many: "queimaduras", of: "das"};

const HARM: Record<DangerRank["harm"], HarmWord> = {attack: ATTACK, bite: PRICK, sting: PRICK, injury: INJURY};
/** Portuguese has a word each for what English calls a bite or a sting. */
const HARM_OF: Record<string, HarmWord> = {
    ...Object.fromEntries([
        "spotted-hyena", "blue-ringed-octopus", "domestic-dog", "domestic-cat", "milk-snake", "corn-snake", "ball-python",
        "boa-constrictor", "gila-monster", "striped-skunk", "red-fox", "red-bellied-piranha", "north-american-raccoon", "brown-rat"
    ].map((slug) => [slug, BITE])),
    ...Object.fromEntries(["geography-cone-snail", "common-stingray", "platypus", "lionfish", "reef-stonefish"].map((slug) => [slug, STING])),
    ...Object.fromEntries(["australian-box-jellyfish", "portuguese-man-o-war", "jellyfish"].map((slug) => [slug, BURN])),
    "crown-of-thorns-starfish": INJURY,
    "domestic-horse": ACCIDENT
};

const POISON_CENTRES_US = "Ligações para centros de intoxicação dos Estados Unidos, de 2012 a 2024";

/** Where a record is narrower than it sounds, by its English text. */
const SCOPES: Record<string, string> = {
    "2015 to 2024, added up from the figures by country.": "De 2015 a 2024, somando os números por país.",
    "Mozambique, 2006 to 2008.": "Moçambique, de 2006 a 2008.",
    "Recorded attacks worldwide, 1950 to 2019.": "Ataques registrados no mundo todo, de 1950 a 2019.",
    "Two national parks in Nepal, 2013 to 2022.": "Dois parques nacionais do Nepal, de 2013 a 2022.",
    "Unprovoked bites on record.": "Só mordidas não provocadas.",
    "Malaysia, 2015 to 2020, with hospital care; four in ten needed a breathing machine.": "Malásia, de 2015 a 2020, com atendimento no hospital; quatro em cada dez pacientes precisaram de aparelho para respirar.",
    "Southern Zambia and southern Malawi, 2015 to 2024.": "Sul da Zâmbia e sul do Malaui, de 2015 a 2024.",
    "Nepal, 2010 to 2014.": "Nepal, de 2010 a 2014.",
    "Ten regions of Asia and the Pacific where it is the crocodile that attacks, 2015 to 2024.": "Dez regiões da Ásia e do Pacífico onde é este o crocodilo que ataca, de 2015 a 2024.",
    "Four states of India, 2015 to 2024.": "Quatro estados da Índia, de 2015 a 2024.",
    "Attacks since 2014.": "Ataques desde 2014.",
    "Severe cases in one hospital.": "Casos graves de um único hospital.",
    "Remembered by one forest people in the Philippines, 1934 to 1973.": "Relatos de um povo da floresta nas Filipinas, de 1934 a 1973.",
    "Only written-up cases, which are mostly severe.": "Só casos publicados, que costumam ser graves.",
    "Mexico, over the past ten years of the record.": "México, nos últimos dez anos do registro.",
    "Worldwide, 2000 to 2019.": "Mundo todo, de 2000 a 2019.",
    "Attacks without rabies, 2002 to 2020. In older records back to 1950, many from places with few guns, 268 of 409 attacks killed, mostly children.": "Ataques sem raiva, de 2002 a 2020. Em registros mais antigos, desde 1950, muitos deles de lugares com poucas armas, 268 de 409 ataques mataram, na maioria crianças.",
    "Florida, 2015 to 2024.": "Flórida, de 2015 a 2024.",
    "All before the antivenom of 1981.": "Todas antes do soro antiveneno, de 1981.",
    "Santiago, Chile, 1955 to 1988.": "Santiago do Chile, de 1955 a 1988.",
    "Hospital patients gored by bulls, over 40 years.": "Pacientes de hospital feridos por chifres de touro, ao longo de 40 anos.",
    "Hospital patients in Qatar.": "Pacientes de hospital no Catar.",
    "One region, 1991 to 2004; about 70 deaths are known in all of Australia.": "Uma região, de 1991 a 2004; na Austrália inteira se conhecem cerca de 70 mortes.",
    "Reported cases in Brazil.": "Casos notificados no Brasil.",
    "A year in Sweden, falls while riding included.": "Um ano na Suécia, contando quedas durante a montaria.",
    "Calls to United States poison centres, 2012 to 2024.": `${POISON_CENTRES_US}.`,
    "A year in the United States, hospital visits only.": "Um ano nos Estados Unidos, só atendimentos em hospital.",
    "Calls to French poison centres.": "Ligações para centros de intoxicação da França.",
    "South Africa, 1987 to 1992; the bites were mild.": "África do Sul, de 1987 a 1992; as picadas foram leves.",
    "Stings at home aquariums.": "Acidentes em aquários domésticos.",
    "Yellowstone National Park, 2000 to 2015.": "Parque Nacional de Yellowstone, de 2000 a 2015.",
    "Amazonas state, 2007 to 2014.": "Estado do Amazonas, de 2007 a 2014.",
    "One person was found dead with piranha bites; the study does not show that the bites killed them.": "Uma pessoa foi achada morta com mordidas de piranha; o estudo não mostra que as mordidas a mataram.",
    "Atlantic coast of France, 2008 to 2011.": "Costa atlântica da França, de 2008 a 2011.",
    "Calls to United States poison centres, 2012 to 2024. Some box jellyfish elsewhere do kill.": `${POISON_CENTRES_US}. Em outros lugares, algumas cubomedusas matam.`,
    "Calls to United States poison centres, 2012 to 2024. Deaths from diseases ticks carry are not counted.": `${POISON_CENTRES_US}. Mortes por doenças que o carrapato transmite não entram na conta.`,
    "All black widows; calls to United States poison centres, 2012 to 2024.": "Todas as viúvas-negras; ligações para centros de intoxicação dos Estados Unidos, de 2012 a 2024."
};

/** Whose record it is, when it is not the animal's own, by its English text. */
const COUNTED_IN: Record<string, string> = {
    "crocodiles and their kin in Africa, Asia and Oceania": "crocodilos e parentes na África, na Ásia e na Oceania",
    "African elephants": "elefantes africanos",
    "cone snails, more than half of them this one": "caracóis-cone, mais da metade deles desta espécie",
    "snakes around Riyadh, mostly horned vipers": "cobras da região de Riad, na maioria víboras-de-chifres",
    "the Chinese cobra and the many-banded krait": "a naja-chinesa e a krait Bungarus multicinctus",
    "hornets in France": "vespões na França",
    "pit vipers of the United States": "cascavéis e parentes nos Estados Unidos",
    "wasps in France": "vespas na França",
    "green pit vipers of Asia": "víboras-verdes da Ásia",
    "bees, wasps and hornets in the United States": "abelhas, vespas e vespões nos Estados Unidos",
    "stinging fish of all kinds, stingrays among them": "todos os peixes que ferroam, entre eles as raias",
    "kingsnakes and milk snakes": "cobras do gênero Lampropeltis",
    "hammerhead sharks": "tubarões-martelo",
    "wobbegong sharks": "tubarões-tapete",
    "huntsman spiders of Australia": "aranhas-caçadoras da Austrália",
    "skunks": "cangambás",
    "centipedes, in a Bangkok hospital": "centopeias, em um hospital de Bangcoc",
    "foxes": "raposas",
    "freshwater stingrays of the Brazilian Amazon": "arraias de água doce da Amazônia brasileira",
    "tarantulas": "tarântulas e caranguejeiras",
    "piranhas in Brazil": "piranhas no Brasil",
    "jellyfish, anemones and their relatives": "águas-vivas, anêmonas e parentes",
    "ticks": "carrapatos",
    "rats, mice, rabbits and their kin": "ratos, camundongos, coelhos e parentes"
};

/** The table of deaths a year, by the English name of its row: animal, people killed a year, how. */
const DEATHS_A_YEAR: Record<string, [string, string, string]> = {
    "Mosquitoes": ["Mosquitos", "Cerca de 760.000 (2023)", "Pelas doenças que transmitem, sobretudo a malária. A OMS calcula 634.000 mortes por malária em 2025."],
    "People, for comparison": ["Pessoas, para comparar", "Cerca de 600.000", "Só violência e guerra. Suicídios e acidentes de trânsito não entram."],
    "Snakes": ["Cobras", "Cerca de 100.000; a OMS fala em 81.000 a 138.000", "Picadas com veneno."],
    "Dogs": ["Cachorros", "Cerca de 40.000; as estimativas vão de 16.000 a 70.000", "Quase sempre pela raiva transmitida na mordida, e não pelo ferimento."],
    "Freshwater snails": ["Caramujos de água doce", "Cerca de 14.000", "Carregam o verme que causa a esquistossomose."],
    "Kissing bugs": ["Barbeiros", "Cerca de 8.000", "Transmitem a doença de Chagas."],
    "Sandflies": ["Mosquitos-palha", "Cerca de 5.000", "Transmitem as leishmanioses."],
    "Roundworms": ["Lombrigas", "Cerca de 4.000", "Infecção no intestino."],
    "Scorpions": ["Escorpiões", "Cerca de 3.000", "Picadas com veneno."],
    "Tapeworms": ["Tênias (solitárias)", "Cerca de 2.000", "Uma infecção chamada cisticercose."],
    "Tsetse flies": ["Moscas tsé-tsé", "Cerca de 1.500", "Transmitem a doença do sono."],
    "Elephants": ["Elefantes", "Cerca de 1.000; números mais antigos falam em 500", "Pisoteiam ou ferem com as presas."],
    "Bees, wasps and hornets": ["Abelhas e vespas", "Mais de 500", "Picadas, quase sempre com choque alérgico."],
    "Lions, tigers, leopards and other big cats": ["Leões, tigres, leopardos e outros grandes felinos", "Cerca de 300", "Ataques."],
    "Crocodiles and their kin": ["Crocodilos e parentes", "Cerca de 150 a 240", "Ataques. O número maior é uma média anual: somamos os dados por país de um levantamento sobre África, Ásia e Oceania, de 2015 a 2024."],
    "Jellyfish": ["Águas-vivas", "Cerca de 100", "Queimaduras, quase sempre de cubomedusas."],
    "Hippopotamuses": ["Hipopótamos", "Cerca de 50; muitos textos citam 500", "Ataques. Usamos o número menor, que se apoia em registros nacionais."],
    "Spiders": ["Aranhas", "Cerca de 50", "Picadas. Os registros são incompletos."],
    "Bears": ["Ursos", "Cerca de 20", "Ataques."],
    "Sharks": ["Tubarões", "Cerca de 6; foram 9 em 2025", "Mordidas. As 9 de 2025 são só as não provocadas."],
    "Wolves": ["Lobos", "Cerca de 2 a 5", "Quase sempre pela raiva transmitida na mordida."]
};

/** Names of sources that are plain English and not the name of a journal or a body. */
const SOURCE_NAMES: Record<string, string> = {
    "Our World in Data, how the figure was chosen": "Our World in Data, método",
    "WHO, malaria": "OMS, malária",
    "WHO, snakebite": "OMS, picadas de cobra",
    "WHO, rabies": "OMS, raiva",
    "International Shark Attack File, yearly summary": "International Shark Attack File, resumo anual",
    "CrocAttack database": "CrocAttack",
    "CrocAttack database, 2015-2024": "CrocAttack, 2015-2024",
    "Kerala Forest Department, in Onmanorama": "Departamento Florestal de Kerala, no Onmanorama",
    "Komodo National Park, in Merdeka, 2012": "Parque Nacional de Komodo, no Merdeka, 2012",
    "AgWeb report of the study": "AgWeb, sobre o estudo",
    "Norwegian Institute for Nature Research, report 1944, 2021": "Norwegian Institute for Nature Research, relatório 1944, 2021",
    "US National Poison Data System annual reports 2012-2024": "US National Poison Data System, relatórios de 2012 a 2024",
    "US National Park Service, 2016": "Serviço Nacional de Parques dos EUA, 2016",
    "Revista do Instituto de Medicina Tropical de Sao Paulo, 1989": "Revista do Instituto de Medicina Tropical de São Paulo, 1989",
    "Revista do Instituto de Medicina Tropical de Sao Paulo, 2000": "Revista do Instituto de Medicina Tropical de São Paulo, 2000",
    "Epidemiologia e Servicos de Saude, 2026": "Epidemiologia e Serviços de Saúde, 2026"
};

function inPortuguese(sources: readonly SourceLink[] = []): SourceLink[] {
    return sources.map((source) => ({...source, name: SOURCE_NAMES[source.name] ?? source.name}));
}

const BULLETINS = "https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/boletins/epidemiologicos/especiais/2025";
const NOTES = "https://www.gov.br/saude/pt-br/centrais-de-conteudo/publicacoes/estudos-e-notas-informativas";
const NEGLECTED: SourceLink = {name: "Ministério da Saúde, doenças tropicais negligenciadas, 2025", url: `${BULLETINS}/boletim-epidemiologico-de-doencas-tropicais-negligenciadas-numero-especial-jan-2025.pdf`};
const VENOMOUS: SourceLink = {name: "Ministério da Saúde, animais peçonhentos, 2025", url: `${BULLETINS}/boletim-epidemiologico-de-morbimortalidade-por-animais-peconhentos-no-brasil-2010-2024-numero-especial-dez-2025.pdf`};
const CHAGAS: SourceLink = {name: "Ministério da Saúde, doença de Chagas", url: "https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/d/doenca-de-chagas"};
const DENGUE_2025: SourceLink = {name: "Ministério da Saúde, Nota Informativa 12/2025", url: `${NOTES}/2025/nota-informativa-no-12-2025-cgarb-dedt-svsa-ms.pdf`};
const DENGUE_2026: SourceLink = {name: "Ministério da Saúde, Nota Informativa 15/2026", url: `${NOTES}/2026/nota-informativa-no-15-2026-cgarb-dedt-svsa-ms.pdf`};
const PLOS: SourceLink = {name: "PLOS Biology, 2023", url: "https://journals.plos.org/plosbiology/article?id=10.1371/journal.pbio.3001946"};

/** What the health ministry counted. `years` divides the total, so the average on the page is never typed by hand. */
export const BRAZIL_DEATHS: {animal: string; deaths: number; from: number; to: number; how: string; sources: SourceLink[]}[] = [
    {animal: "Barbeiro", deaths: 87449, from: 2010, to: 2023, how: "Transmite a doença de Chagas. A fase crônica pode aparecer anos depois da infecção.", sources: [NEGLECTED, CHAGAS]},
    {animal: "Mosquito da dengue (Aedes aegypti)", deaths: 11814, from: 2010, to: 2023, how: "Transmite a dengue. Varia muito de um ano para outro: em 2024, ano de epidemia, foram 6.321 mortes até novembro; em 2026, 384 confirmadas até o começo de dezembro.", sources: [NEGLECTED, DENGUE_2025, DENGUE_2026]},
    {animal: "Caramujo de água doce", deaths: 9597, from: 2010, to: 2023, how: "Carrega o verme que causa a esquistossomose.", sources: [NEGLECTED]},
    {animal: "Mosquito-palha", deaths: 5936, from: 2010, to: 2023, how: "Transmite as leishmanioses.", sources: [NEGLECTED]},
    {animal: "Cobras", deaths: 1765, from: 2010, to: 2024, how: "Picadas com veneno. São os animais peçonhentos que mais matam no país.", sources: [VENOMOUS]},
    {animal: "Abelhas, vespas, formigas e lagartas", deaths: 1613, from: 2010, to: 2024, how: "Picadas ou, no caso das lagartas, contato com a pele. O boletim conta todas juntas.", sources: [VENOMOUS]},
    {animal: "Escorpiões", deaths: 581, from: 2010, to: 2024, how: "Picadas. São os que mais causam acidentes: 1.868.191 casos no período.", sources: [VENOMOUS]},
    {animal: "Aranhas", deaths: 198, from: 2010, to: 2024, how: "Picadas.", sources: [VENOMOUS]}
];

const number = (value: number, digits = 0) => value.toLocaleString("pt-BR", {maximumFractionDigits: digits});

/** Two figures of a large average, whole numbers of a small one: a yearly mean is no more exact than that. */
export function yearlyAverage(row: {deaths: number; from: number; to: number}) {
    const mean = row.deaths / (row.to - row.from + 1);
    return mean >= 200 ? Number(mean.toPrecision(2)) : Math.round(mean);
}

function deathsTable(): SourcedTable {
    return {
        id: "mortes-por-ano",
        title: "Quais animais mais matam pessoas por ano?",
        intro: "Os mosquitos, com folga. A maioria dos que mais matam transmite doenças; não mata pela força. Todos os números são estimativas arredondadas, e alguns são bem incertos. Um número sem ano vale para um ano típico, segundo estimativa de 2026.",
        columns: ["Animal", "Mortes por ano no mundo", "Como mata"],
        rows: humanDeathsTable.rows.map((row) => {
            const english = typeof row.cells[0] === "string" ? row.cells[0] : row.cells[0].text;
            const cells = DEATHS_A_YEAR[english];
            if (!cells) throw new Error(`no Portuguese row for "${english}"`);
            return {cells, sources: inPortuguese(row.sources)};
        })
    };
}

function brazilTable(): SourcedTable {
    return {
        id: "brasil",
        title: "Quais animais mais matam no Brasil?",
        intro: "Aqui o primeiro lugar não é do mosquito, e sim do barbeiro, o inseto da doença de Chagas. Os números são do Ministério da Saúde e contam cada morte em que a doença ou o acidente aparece no atestado de óbito, como causa principal ou associada.",
        columns: ["Animal", "Mortes por ano, em média", "Como mata"],
        rows: BRAZIL_DEATHS.map((row) => ({
            cells: [row.animal, `Cerca de ${number(yearlyAverage(row))} (${number(row.deaths)} de ${row.from} a ${row.to})`, row.how],
            sources: row.sources
        })),
        note: "Por contar também a causa associada, estes números são maiores do que os de levantamentos que só contam a causa principal."
    };
}

function harmWord(rank: DangerRank): HarmWord {
    return HARM_OF[rank.speciesSlug] ?? HARM[rank.harm];
}

/** The number first, then what was counted: the Portuguese of sourcedRankCopy. */
export function dangerInPortuguese(rank: DangerRank) {
    const harm = harmWord(rank);
    const share = dangerShare(rank);
    const percent = `${number(share, share >= 10 ? 0 : share >= 0.1 ? 1 : 3)}%`;
    const deaths = rank.deaths === 0 ? "Nenhuma morte" : `${number(rank.deaths)} ${rank.deaths === 1 ? "morte" : "mortes"}`;
    const who = rank.countedIn ? COUNTED_IN[rank.countedIn.en] : undefined;
    const scope = rank.scope ? SCOPES[rank.scope.en] : undefined;
    if (rank.countedIn && !who) throw new Error(`no Portuguese for "${rank.countedIn.en}"`);
    if (rank.scope && !scope) throw new Error(`no Portuguese for "${rank.scope.en}"`);
    const notes = {count: "", group: `Contagem do grupo inteiro: ${who}.`, relative: `Contagem do parente mais próximo com registro: ${who}.`, few: "Pouquíssimos casos registrados."};

    return {
        percent,
        metric: `${percent} ${harm.of} ${harm.many} mataram`,
        reason: [`${deaths} em ${number(rank.cases)} ${rank.cases === 1 ? harm.one : harm.many}.`, notes[rank.dangerBasis], scope].filter(Boolean).join(" "),
        status: rank.dangerBasis === "count" ? "Medido" : "Estimativa",
        sources: inPortuguese([rank.dangerSource, rank.casesSource].filter((source): source is SourceLink => Boolean(source)))
    };
}

/** The hundred animals in the order of the English list. */
export function dangerousAnimalsInPortuguese() {
    const ranking = getRankingPage(DANGEROUS_PT_LIST);
    if (!ranking) throw new Error(`no list "${DANGEROUS_PT_LIST}"`);

    return getExpandedRankingEntries(ranking).map((entry) => {
        const rank = entry.sourced;
        const name = NAMES[entry.speciesSlug];
        if (!name) throw new Error(`no Portuguese name for "${entry.speciesSlug}"`);
        if (!rank || !("deaths" in rank)) throw new Error(`no count of attacks for "${entry.speciesSlug}"`);
        const words = dangerInPortuguese(rank);
        return {
            rank: entry.rank,
            speciesSlug: entry.speciesSlug,
            href: `/animals/${originalAnimalSlug(entry.speciesSlug)}`,
            name,
            ...words,
            reason: [FIRST_TEN[entry.speciesSlug], words.reason].filter(Boolean).join(" ")
        };
    });
}

function rankingTable(): SourcedTable {
    return {
        id: "ranking",
        title: "Ranking: os 100 animais mais perigosos no cara a cara",
        intro: "Os dez primeiros são uma escolha nossa. Do 11º em diante, a ordem é pela letalidade: a parte dos ataques, picadas ou mordidas registrados que matou. O nome abre a ficha do animal, em inglês.",
        columns: ["Animal", "Letalidade", "O que foi contado", "Certeza"],
        ranked: true,
        rows: dangerousAnimalsInPortuguese().map((animal) => ({
            cells: [animal.name, animal.percent, animal.reason, animal.status],
            sources: animal.sources,
            speciesSlug: animal.speciesSlug
        })),
        note: "\"Medido\" quer dizer que os casos do próprio animal foram contados. \"Estimativa\" quer dizer que a contagem é do grupo dele ou do parente mais próximo, ou tem menos de dez casos."
    };
}

export const dangerousPtAnswers: ShortAnswer[] = [
    {
        question: "Qual é o animal mais perigoso do mundo?",
        answer: "O mosquito. As doenças que ele transmite matam cerca de 760 mil pessoas por ano; nenhum outro animal mata tanta gente. No cara a cara, crocodilos, elefantes e tigres estão entre os mais letais: mais da metade dos ataques registrados matou.",
        sources: inPortuguese(humanDeathsTable.rows[0].sources)
    },
    {
        question: "Qual é o animal mais perigoso do Brasil?",
        answer: "Pelos registros do Ministério da Saúde, o barbeiro. A doença de Chagas, que ele transmite, aparece em 87.449 mortes de 2010 a 2023, cerca de 6.200 por ano. Em ano de epidemia, o mosquito da dengue chega ao mesmo nível: foram 6.321 mortes por dengue de janeiro a novembro de 2024.",
        sources: [NEGLECTED, DENGUE_2025]
    },
    {
        question: "Qual animal peçonhento mais mata no Brasil?",
        answer: "As cobras: 1.765 mortes de 2010 a 2024, cerca de 118 por ano. Os escorpiões causam muito mais acidentes, 1.868.191 no mesmo período, com 581 mortes.",
        sources: [VENOMOUS]
    },
    {
        question: "A onça-pintada ataca pessoas?",
        answer: "Raramente. Um levantamento mundial de 1950 a 2019 encontrou 23 ataques de onça-pintada, e 7 pessoas morreram.",
        sources: [PLOS]
    }
];

const howItIsMade: ShortAnswer[] = [
    {
        question: "O que o ranking mede?",
        answer: "Os dez primeiros são uma escolha nossa: animais capazes de matar um adulto, na nossa ordem. Do 11º em diante, um único número decide: dos ataques, picadas ou mordidas registrados, a parte que matou."
    },
    {
        question: "Por que um animal raro pode ficar acima de um comum?",
        answer: "A porcentagem mostra a gravidade de um ataque, não a frequência. Um crocodilo que quase ninguém encontra pode ficar muito acima do cachorro, que morde milhões de pessoas. Registros pequenos também oscilam muito: uma morte em dez picadas já dá 10%."
    },
    {
        question: "Por que o lobo tem um número menor aqui do que em outros textos?",
        answer: "Usamos a contagem recente, de 2002 a 2020, sem a raiva: 12 mortes em 109 ataques. Um registro mais amplo, desde 1950, tem 268 mortes em 409 ataques. A maioria dessas vítimas era criança, muitas em lugares com poucas armas, e por isso ele diz pouco sobre encontrar um lobo hoje.",
        sources: [{name: "Norwegian Institute for Nature Research, 2021", url: "https://wolf.org/wp-content/uploads/2021/11/WolfAttacksUpdate.pdf"}, PLOS]
    },
    {
        question: "As porcentagens de leões, tigres e ursos são exatas?",
        answer: "Não. Elas vêm de relatos reunidos no mundo todo, de 1950 a 2019. Ataques com morte são mais noticiados do que os leves, então essas porcentagens podem estar altas demais.",
        sources: [PLOS]
    },
    {
        question: "Por que a mamba-negra, o texugo-do-mel e o rinoceronte-branco não estão aqui?",
        answer: "Não encontramos nenhum estudo que conte os ataques e as mortes deles no mesmo lugar. É uma falha nos registros, não um sinal de que sejam inofensivos."
    }
];

/** Everything under the page's first answer, in reading order. */
export function dangerousPtBlocks(): ListBlock[] {
    return [
        {kind: "table", table: deathsTable()},
        {kind: "table", table: brazilTable()},
        {kind: "table", table: rankingTable()},
        {kind: "answers", id: "perguntas", title: "Perguntas frequentes", items: dangerousPtAnswers},
        {kind: "answers", id: "como-foi-feita", title: "Como esta lista foi feita", items: howItIsMade}
    ];
}
