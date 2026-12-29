import type {SourceLink} from "@/lib/sourced-content";

/**
 * Five abilities and, for each animal we checked, the study that looked. "yes" is shown in a study we opened, "no" is
 * looked for and not found in that animal, "unclear" is a hint or a disputed result and is not counted. An ability with
 * no entry here is one we found no study for, which is not the same as the animal lacking it.
 */
export const ABILITIES = ["tool", "solve", "memory", "self", "talk"] as const;
export type Ability = typeof ABILITIES[number];

export type Finding = {result: "yes" | "no" | "unclear"; en: string; id: string; source: SourceLink};
export type Findings = Partial<Record<Ability, Finding>>;

export const ABILITY_NAMES: Record<Ability, {en: string; id: string}> = {
    tool: {en: "Tool use", id: "Memakai alat"},
    solve: {en: "Problem solving", id: "Memecahkan masalah"},
    memory: {en: "Memory", id: "Ingatan"},
    self: {en: "Self-recognition", id: "Mengenali diri"},
    talk: {en: "Communication", id: "Komunikasi"}
};

const STUDIES = {
    sponge: {name: "PNAS, 2005", url: "https://doi.org/10.1073/pnas.0500232102"},
    dsolve: {name: "Proceedings of the Royal Society B, 2018", url: "https://doi.org/10.1098/rspb.2018.0948"},
    dmem: {name: "Proceedings of the Royal Society B, 2013", url: "https://doi.org/10.1098/rspb.2013.1726"},
    dself: {name: "PNAS, 2001", url: "https://doi.org/10.1073/pnas.101086398"},
    dtalk: {name: "PNAS, 2006", url: "https://doi.org/10.1073/pnas.0509918103"},
    otool: {name: "American Journal of Physical Anthropology, 2001", url: "https://doi.org/10.1002/ajpa.1045"},
    osolve: {name: "Biology Letters, 2007", url: "https://doi.org/10.1098/rsbl.2007.0198"},
    apemem: {name: "Current Biology, 2013", url: "https://doi.org/10.1016/j.cub.2013.06.017"},
    suarez: {name: "Journal of Human Evolution, 1981", url: "https://carta.anthropogeny.org/node/310954"},
    otalk: {name: "Biology Letters, 2010", url: "https://doi.org/10.1098/rsbl.2010.0564"},
    ctool: {name: "iScience, 2025", url: "https://doi.org/10.1016/j.isci.2025.112158"},
    peanut: {name: "PLOS ONE, 2011", url: "https://doi.org/10.1371/journal.pone.0019555"},
    cself: {name: "Animal Cognition, 2019", url: "https://doi.org/10.1007/s10071-019-01309-7"},
    ctalk: {name: "Current Biology, 2014", url: "https://doi.org/10.1016/j.cub.2014.05.066"},
    etool: {name: "Current Biology, 2024", url: "https://doi.org/10.1016/j.cub.2024.10.017"},
    esolve: {name: "PLOS ONE, 2011", url: "https://doi.org/10.1371/journal.pone.0023251"},
    emem: {name: "Science, 2001", url: "https://doi.org/10.1126/science.1057895"},
    eself: {name: "PNAS, 2006", url: "https://doi.org/10.1073/pnas.0608062103"},
    etalk: {name: "Nature Ecology & Evolution, 2024", url: "https://doi.org/10.1038/s41559-024-02420-w"},
    btool: {name: "iScience, 2026", url: "https://doi.org/10.1016/j.isci.2026.117443"},
    bmem: {name: "PNAS, 2023", url: "https://doi.org/10.1073/pnas.2304903120"},
    btalk: {name: "Science, 2025", url: "https://doi.org/10.1126/science.adv1170"},
    htool: {name: "Animals, 2022", url: "https://doi.org/10.3390/ani12151876"},
    hmem: {name: "Animal Cognition, 2013", url: "https://doi.org/10.1007/s10071-013-0648-5"},
    htalk: {name: "Applied Animal Behaviour Science, 2016", url: "https://doi.org/10.1016/j.applanim.2016.07.014"},
    rtool: {name: "Science, 2017", url: "https://doi.org/10.1126/science.aam8138"},
    rsolve: {name: "Ethology, 2005", url: "https://doi.org/10.1111/j.1439-0310.2005.01133.x"},
    rmem: {name: "Current Biology, 2012", url: "https://doi.org/10.1016/j.cub.2012.03.023"},
    rtalk: {name: "Nature Communications, 2011", url: "https://doi.org/10.1038/ncomms1567"},
    rattool: {name: "Animal Cognition, 2017", url: "https://doi.org/10.1007/s10071-016-1039-5"},
    ratsolve: {name: "Science, 2011", url: "https://doi.org/10.1126/science.1210789"},
    ratmem: {name: "Current Biology, 2018", url: "https://doi.org/10.1016/j.cub.2018.04.060"},
    rattalk: {name: "iScience, 2026", url: "https://doi.org/10.1016/j.isci.2026.118087"},
    gtool: {name: "PLOS Biology, 2005", url: "https://doi.org/10.1371/journal.pbio.0030380"},
    gmem: {name: "Animal Cognition, 2004", url: "https://doi.org/10.1007/s10071-003-0194-7"},
    gself: {name: "Animal Cognition, 2022", url: "https://doi.org/10.1007/s10071-021-01592-3"},
    gtalk: {name: "Animal Cognition, 2025", url: "https://doi.org/10.1007/s10071-025-01977-8"},
    asolve: {name: "Biology Letters, 2011", url: "https://doi.org/10.1098/rsbl.2011.0500"},
    amem: {name: "Scientific Reports, 2020", url: "https://doi.org/10.1038/s41598-020-64666-1"},
    atalk: {name: "Journal of Comparative Psychology, 2000", url: "https://doi.org/10.1037/0735-7036.114.4.371"},
    dogmem: {name: "Current Biology, 2016", url: "https://doi.org/10.1016/j.cub.2016.09.057"},
    dog1: {name: "Science, 2004", url: "https://doi.org/10.1126/science.1097859"},
    kelp: {name: "Current Biology, 2025", url: "https://doi.org/10.1016/j.cub.2025.04.021"},
    orself: {name: "Behavioural Processes, 2001", url: "https://doi.org/10.1016/s0376-6357(01)00134-6"},
    ortalk: {name: "Proceedings of the Royal Society B, 2018", url: "https://doi.org/10.1098/rspb.2017.2171"},
    psolve: {name: "Frontiers in Psychology, 2021", url: "https://doi.org/10.3389/fpsyg.2021.631755"},
    pmem: {name: "Animal Cognition, 2013", url: "https://doi.org/10.1007/s10071-013-0646-7"},
    ptalk: {name: "Scientific Reports, 2019", url: "https://doi.org/10.1038/s41598-019-38514-w"},
    shsolve: {name: "PLOS ONE, 2011", url: "https://doi.org/10.1371/journal.pone.0015752"},
    shmem: {name: "Nature, 2001", url: "https://doi.org/10.1038/35102669"},
    shtalk: {name: "Proceedings of the Royal Society B, 2003", url: "https://doi.org/10.1098/rspb.2003.2442"},
    goatbox: {name: "Frontiers in Zoology, 2014", url: "https://doi.org/10.1186/1742-9994-11-20"},
    goattalk: {name: "Royal Society Open Science, 2017", url: "https://doi.org/10.1098/rsos.160346"},
    crsolve: {name: "Science, 2024", url: "https://doi.org/10.1126/science.adl0984"},
    crmem: {name: "Journal of Experimental Biology, 2023", url: "https://doi.org/10.1242/jeb.245453"},
    crtalk: {name: "PLOS Biology, 2019", url: "https://doi.org/10.1371/journal.pbio.3000375"},
    hook: {name: "Science, 2002", url: "https://doi.org/10.1126/science.1073433"},
    meta: {name: "Current Biology, 2007", url: "https://doi.org/10.1016/j.cub.2007.07.057"},
    plan: {name: "Proceedings of the Royal Society B, 2020", url: "https://doi.org/10.1098/rspb.2020.1490"},
    coco: {name: "National Geographic, 2009, on a study in Current Biology", url: "https://www.nationalgeographic.com/animals/article/octopus-behavior-shelter-animals"},
    pull: {name: "PLOS ONE, 2016", url: "https://doi.org/10.1371/journal.pone.0152048"},
    watch: {name: "Science, 1992", url: "https://doi.org/10.1126/science.256.5056.545"},
    beesame: {name: "Nature, 2001", url: "https://doi.org/10.1038/35073582"},
    beemem: {name: "Journal of Experimental Biology, 2015", url: "https://doi.org/10.1242/jeb.124859"},
    dance: {name: "Science, 2023", url: "https://doi.org/10.1126/science.ade1702"},
    keatool: {name: "Biology Letters, 2011", url: "https://doi.org/10.1098/rsbl.2011.0388"},
    keasolve: {name: "PLOS ONE, 2011", url: "https://doi.org/10.1371/journal.pone.0020231"},
    rook: {name: "PNAS, 2009", url: "https://doi.org/10.1073/pnas.0901008106"},
    marm: {name: "PNAS Nexus, 2022", url: "https://doi.org/10.1093/pnasnexus/pgac168"},
    marmtalk: {name: "Science, 2024", url: "https://doi.org/10.1126/science.adp3757"},
    wsolve: {name: "Scientific Reports, 2019", url: "https://doi.org/10.1038/s41598-019-53632-1"},
    wmem: {name: "PLOS ONE, 2023", url: "https://doi.org/10.1371/journal.pone.0290547"},
    magmem: {name: "Animal Cognition, 2008", url: "https://doi.org/10.1007/s10071-008-0176-x"},
    pigsolve: {name: "Nature, 1984", url: "https://doi.org/10.1038/308061a0"},
    pigmem: {name: "PNAS, 2006", url: "https://doi.org/10.1073/pnas.0605184103"},
    pigself: {name: "Frontiers in Psychology, 2021", url: "https://doi.org/10.3389/fpsyg.2021.669039"},
    captube: {name: "Journal of Comparative Psychology, 1994", url: "https://doi.org/10.1037/0735-7036.108.1.15"},
    capmem: {name: "Journal of Experimental Psychology: Animal Behavior Processes, 2003", url: "https://doi.org/10.1037/0097-7403.29.3.184"},
    capself: {name: "American Journal of Primatology, 2007", url: "https://doi.org/10.1002/ajp.20404"},
    slsolve: {name: "Animal Behaviour, 1998", url: "https://doi.org/10.1006/anbe.1997.0654"},
    slmem: {name: "Animal Cognition, 2002", url: "https://doi.org/10.1007/s10071-002-0153-8"},
    mself: {name: "Neuron, 2023", url: "https://doi.org/10.1016/j.neuron.2023.10.022"},
    mtalk: {name: "PLOS Biology, 2005", url: "https://doi.org/10.1371/journal.pbio.0030386"},
    catmem: {name: "Behavioural Processes, 2017", url: "https://doi.org/10.1016/j.beproc.2016.12.014"},
    cattalk: {name: "Scientific Reports, 2022", url: "https://doi.org/10.1038/s41598-022-10261-5"},
    chsolve: {name: "Proceedings of the Royal Society B, 2011", url: "https://doi.org/10.1098/rspb.2010.2381"},
    chtalk: {name: "Animal Behaviour, 1999", url: "https://doi.org/10.1006/anbe.1999.1143"},
    cowtool: {name: "Current Biology, 2026", url: "https://doi.org/10.1016/j.cub.2025.11.059"},
    budgie: {name: "Science, 2019", url: "https://doi.org/10.1126/science.aau8181"},
    jaysolve: {name: "Animal Cognition, 2011", url: "https://doi.org/10.1007/s10071-011-0379-4"},
    scrub: {name: "Nature, 1998", url: "https://doi.org/10.1038/26216"},
    racc: {name: "Proceedings of the Royal Society B, 2024", url: "https://doi.org/10.1098/rspb.2024.0911"},
    hyena: {name: "Proceedings of the Royal Society B, 2012", url: "https://doi.org/10.1098/rspb.2012.1450"},
    panda: {name: "Journal of Comparative Psychology, 2009", url: "https://doi.org/10.1037/a0016220"},
    bear: {name: "Animal Cognition, 2012", url: "https://doi.org/10.1007/s10071-012-0475-0"},
    meerkat: {name: "Proceedings of the Royal Society B, 2001", url: "https://doi.org/10.1098/rspb.2001.1772"},
    mongoose: {name: "BMC Biology, 2012", url: "https://doi.org/10.1186/1741-7007-10-97"},
    gibbon: {name: "PeerJ, 2020", url: "https://doi.org/10.7717/peerj.9477"},
    macaque: {name: "American Journal of Primatology, 2009", url: "https://doi.org/10.1002/ajp.20694"},
    beluga: {name: "PLOS ONE, 2026", url: "https://doi.org/10.1371/journal.pone.0348287"},
    bself: {name: "PeerJ, 2020", url: "https://doi.org/10.7717/peerj.9685"},
    hsolve: {name: "Animals, 2019", url: "https://doi.org/10.3390/ani9050265"},
    hself: {name: "Animal Cognition, 2022", url: "https://doi.org/10.1007/s10071-021-01538-9"},
    rself: {name: "Journal of Comparative Psychology, 2022", url: "https://doi.org/10.1037/com0000319"},
    gsolve: {name: "Journal of Comparative Psychology, 2005", url: "https://doi.org/10.1037/0735-7036.119.1.23"},
    aself: {name: "Zoology, 2021", url: "https://doi.org/10.1016/j.zool.2021.125942"},
    dogself: {name: "Behavioural Processes, 2018", url: "https://doi.org/10.1016/j.beproc.2017.12.010"},
    orsolve: {name: "Marine Mammal Science, 2012", url: "https://doi.org/10.1111/j.1748-7692.2010.00453.x"},
    ormem: {name: "Current Biology, 2015", url: "https://doi.org/10.1016/j.cub.2015.01.037"},
    pself: {name: "Animal Behaviour, 2009", url: "https://doi.org/10.1016/j.anbehav.2009.07.027"},
    crself: {name: "Journal of Comparative Psychology, 2020", url: "https://doi.org/10.1037/com0000231"},
    ncself: {name: "Animal Behaviour, 2011", url: "https://doi.org/10.1016/j.anbehav.2011.07.033"},
    nctalk: {name: "Biological Journal of the Linnean Society, 2010", url: "https://doi.org/10.1111/j.1095-8312.2010.01527.x"},
    octself: {name: "Frontiers in Physiology, 2022", url: "https://doi.org/10.3389/fphys.2022.951808"},
    octtalk: {name: "Current Biology, 2016", url: "https://doi.org/10.1016/j.cub.2015.12.033"},
    keamem: {name: "Journal of Wildlife Management, 2022", url: "https://doi.org/10.1002/jwmg.22221"},
    keaself: {name: "Behaviour, 2018", url: "https://doi.org/10.1163/1568539X-00003514"},
    keatalk: {name: "Current Biology, 2017", url: "https://doi.org/10.1016/j.cub.2017.02.020"},
    rooktalk: {name: "Animal Cognition, 2025", url: "https://doi.org/10.1007/s10071-025-02002-8"},
    marmtool: {name: "Experimental Brain Research, 2011", url: "https://doi.org/10.1007/s00221-011-2778-9"},
    marmmem: {name: "Scientific Reports, 2021", url: "https://doi.org/10.1038/s41598-021-88357-7"},
    wtool: {name: "Ecology and Evolution, 2025", url: "https://doi.org/10.1002/ece3.72348"},
    wtalk: {name: "Current Biology, 2013", url: "https://doi.org/10.1016/j.cub.2013.06.066"},
    magsolve: {name: "Journal of Comparative Psychology, 2000", url: "https://doi.org/10.1037/0735-7036.114.2.148"},
    magself: {name: "Journal of Comparative Psychology, 2020", url: "https://doi.org/10.1037/com0000223"},
    pigtalk: {name: "Science, 1980", url: "https://doi.org/10.1126/science.207.4430.543"},
    capsolve: {name: "Journal of Comparative Psychology, 2005", url: "https://doi.org/10.1037/0735-7036.119.3.335"},
    captalk: {name: "Proceedings of the Royal Society B, 2009", url: "https://doi.org/10.1098/rspb.2009.0544"},
    sltalk: {name: "Journal of Comparative Psychology, 1986", url: "https://doi.org/10.1037/0735-7036.100.4.348"},
    mrule: {name: "Learning & Memory, 2023", url: "https://doi.org/10.1101/lm.053771.123"},
    catsolve: {name: "Animals, 2024", url: "https://doi.org/10.3390/ani14172604"},
    chmem: {name: "Current Biology, 1999", url: "https://doi.org/10.1016/S0960-9822(99)80089-X"},
    cowmem: {name: "Animal Science Journal, 2014", url: "https://doi.org/10.1111/asj.12210"},
    cowtalk: {name: "Animal Behaviour, 2016", url: "https://doi.org/10.1016/j.anbehav.2016.02.004"},
    budtalk: {name: "Behavioural Processes, 2025", url: "https://doi.org/10.1016/j.beproc.2025.105171"},
    jaymem: {name: "PLOS ONE, 2024", url: "https://doi.org/10.1371/journal.pone.0301298"},
    scrubsolve: {name: "Nature, 2007", url: "https://doi.org/10.1038/nature05575"},
    scrubtalk: {name: "Animal Behaviour, 2012", url: "https://doi.org/10.1016/j.anbehav.2012.08.007"},
    raccmem: {name: "Behavioral Ecology, 2024", url: "https://doi.org/10.1093/beheco/arae046"},
    hyenatalk: {name: "Animal Behaviour, 2015", url: "https://doi.org/10.1016/j.anbehav.2015.02.003"},
    pandaself: {name: "Animal Cognition, 2015", url: "https://doi.org/10.1007/s10071-015-0838-4"},
    pandatalk: {name: "Proceedings of the Royal Society B, 2010", url: "https://doi.org/10.1098/rspb.2009.1431"},
    bearsolve: {name: "Animal Behavior and Cognition, 2023", url: "https://doi.org/10.26451/abc.10.01.03.2023"},
    meersolve: {name: "Animal Behaviour, 2012", url: "https://doi.org/10.1016/j.anbehav.2012.03.018"},
    mongsolve: {name: "Current Biology, 2010", url: "https://doi.org/10.1016/j.cub.2010.04.037"},
    gibsolve: {name: "Primates, 2023", url: "https://doi.org/10.1007/s10329-023-01068-7"},
    macsolve: {name: "Philosophical Transactions of the Royal Society B, 2021", url: "https://doi.org/10.1098/rstb.2019.0677"},
    macmem: {name: "Behavioral Neuroscience, 2000", url: "https://doi.org/10.1037/0735-7044.114.6.1078"},
    macself: {name: "Developmental Psychobiology, 1977", url: "https://doi.org/10.1002/dev.420100312"},
    belugatalk: {name: "Zoological Letters, 2015", url: "https://doi.org/10.1186/s40851-015-0028-x"},
    bubble: {name: "Royal Society Open Science, 2024", url: "https://doi.org/10.1098/rsos.240328"},
    whalesong: {name: "Current Biology, 2011", url: "https://doi.org/10.1016/j.cub.2011.03.019"},
    coda: {name: "Nature Communications, 2024", url: "https://doi.org/10.1038/s41467-024-47221-8"},
    vervet: {name: "Science, 1980", url: "https://doi.org/10.1126/science.7433999"},
    drum: {name: "Science Advances, 2017", url: "https://doi.org/10.1126/sciadv.1602399"},
    hyacinth: {name: "Animal Cognition, 2005", url: "https://doi.org/10.1007/s10071-004-0221-3"},
    coiba: {name: "Royal Society Open Science, 2018", url: "https://doi.org/10.1098/rsos.181002"},
    trill: {name: "American Journal of Primatology, 1993", url: "https://doi.org/10.1002/ajp.1350300202"},
    odds: {name: "Scientific Reports, 2023", url: "https://doi.org/10.1038/s41598-023-32615-3"},
    gibself: {name: "American Journal of Primatology, 1998", url: "https://pubmed.ncbi.nlm.nih.gov/9651653/"}
} satisfies Record<string, SourceLink>;

const yes = (study: keyof typeof STUDIES, en: string, id: string): Finding => ({result: "yes", en, id, source: STUDIES[study]});
const no = (study: keyof typeof STUDIES, en: string, id: string): Finding => ({result: "no", en, id, source: STUDIES[study]});
const unclear = (study: keyof typeof STUDIES, en: string, id: string): Finding => ({result: "unclear", en, id, source: STUDIES[study]});

export const ANIMAL_ABILITIES: Record<string, Findings> = {
    "dolphin": {
        tool: yes("sponge", "carried sponges while hunting", "membawa spons saat mencari makan"),
        solve: yes("dsolve", "learned a partner's role in teamwork", "memahami peran mitra dalam kerja sama"),
        memory: yes("dmem", "knew old companions after 20 years", "mengenali teman lama setelah 20 tahun"),
        self: yes("dself", "checked body marks in a mirror", "memeriksa tanda di tubuhnya lewat cermin"),
        talk: yes("dtalk", "signature whistles work like names", "siulan khas berfungsi seperti nama")
    },
    "orangutan": {
        tool: yes("otool", "used sticks to open fruit", "memakai ranting untuk membuka buah"),
        solve: yes("osolve", "spat water to raise a peanut", "menyemburkan air agar kacang terapung"),
        memory: yes("apemem", "recalled where tools were, years later", "mengingat tempat alat bertahun-tahun kemudian"),
        self: yes("suarez", "recognised itself in mirrors", "mengenali dirinya di cermin"),
        talk: yes("otalk", "acted out requests in mime", "memperagakan permintaan dengan gerak")
    },
    "chimpanzee": {
        tool: yes("ctool", "made tools to fish for termites", "membuat alat pemancing rayap"),
        solve: yes("peanut", "some added water, floating a peanut", "sebagian menambah air agar kacang terapung"),
        memory: yes("apemem", "recalled where tools were, years later", "mengingat tempat alat bertahun-tahun kemudian"),
        self: yes("cself", "recognised itself in mirrors", "mengenali dirinya di cermin"),
        talk: yes("ctalk", "gestures with set meanings", "isyarat dengan arti tetap")
    },
    "elephant": {
        tool: yes("etool", "showered itself with a hose", "mandi dengan selang"),
        solve: yes("esolve", "moved a box to reach food", "menggeser kotak untuk meraih makanan"),
        memory: yes("emem", "older leaders knew more callers", "pemimpin tua mengenali lebih banyak suara"),
        self: yes("eself", "one found a mark by mirror", "seekor menemukan tanda lewat cermin"),
        talk: yes("etalk", "calls that work like names", "panggilan yang berfungsi seperti nama")
    },
    "bonobo": {
        tool: yes("btool", "used tools to get hidden food", "memakai alat untuk mengambil makanan"),
        solve: yes("btool", "worked out a new feeding task", "memecahkan tugas makan yang baru"),
        memory: yes("bmem", "knew groupmates after decades apart", "mengenali teman kelompok setelah puluhan tahun"),
        self: yes("bself", "checked its teeth in a mirror", "memeriksa giginya di cermin"),
        talk: yes("btalk", "combined calls into new meanings", "menggabungkan panggilan jadi arti baru")
    },
    "domestic-horse": {
        tool: yes("htool", "a few used objects as tools", "beberapa memakai benda sebagai alat"),
        solve: yes("hsolve", "a quarter mastered a new feeder", "seperempatnya menguasai kotak pakan baru"),
        memory: yes("hmem", "remembered tasks after 22 months", "mengingat tugas setelah 22 bulan"),
        self: unclear("hself", "a mirror result is disputed", "hasil uji cermin diperdebatkan"),
        talk: yes("htalk", "touched symbols to ask for rugs", "menyentuh simbol untuk meminta selimut")
    },
    "raven": {
        tool: yes("rtool", "kept a tool for later", "menyimpan alat untuk dipakai nanti"),
        solve: yes("rsolve", "pulled up string to reach meat", "menarik tali untuk meraih daging"),
        memory: yes("rmem", "remembered old friends and rivals", "mengingat kawan dan lawan lama"),
        self: no("rself", "no sign in three mirror tests", "tidak terlihat dalam tiga uji cermin"),
        talk: yes("rtalk", "showed objects to get attention", "menunjukkan benda untuk menarik perhatian")
    },
    "brown-rat": {
        tool: yes("rattool", "chose the right hook after training", "memilih kait yang tepat setelah dilatih"),
        solve: yes("ratsolve", "opened a door to free cagemates", "membuka pintu untuk membebaskan temannya"),
        memory: yes("ratmem", "recalled smells in reverse order", "mengingat urutan bau secara terbalik"),
        talk: yes("rattalk", "laughter-like calls spread a mood", "suara mirip tawa menularkan suasana")
    },
    "gorilla": {
        tool: yes("gtool", "tested water depth with a stick", "mengukur kedalaman air dengan tongkat"),
        solve: yes("gsolve", "used tools in the right order", "memakai alat dengan urutan yang tepat"),
        memory: yes("gmem", "picked out something it saw earlier", "mengenali hal yang dilihat sebelumnya"),
        self: unclear("gself", "no clear mirror evidence", "bukti cermin belum jelas"),
        talk: yes("gtalk", "uses a large set of gestures", "memakai banyak macam isyarat")
    },
    "african-grey-parrot": {
        solve: yes("asolve", "found food by ruling out cups", "menemukan makanan dengan menyisihkan wadah"),
        memory: yes("amem", "tracked hidden items in its head", "melacak benda tersembunyi dalam ingatan"),
        self: no("aself", "failed the mirror mark test", "gagal dalam uji tanda di cermin"),
        talk: yes("atalk", "learned English words for objects", "belajar kata Inggris untuk benda")
    },
    "domestic-dog": {
        solve: yes("dog1", "named new toys by elimination", "menebak nama mainan baru lewat eliminasi"),
        memory: yes("dogmem", "recalled an action it had watched", "mengingat tindakan yang pernah dilihat"),
        self: unclear("dogself", "passed a disputed smell test", "lulus uji bau yang diperdebatkan"),
        talk: yes("dog1", "one dog learned about 200 words", "seekor anjing belajar sekitar 200 kata")
    },
    "orca": {
        tool: yes("kelp", "made grooming tools from kelp", "membuat alat gosok dari rumput laut"),
        solve: yes("orsolve", "washed seals off ice with waves", "menjatuhkan anjing laut dari es dengan ombak"),
        memory: unclear("ormem", "older females lead in hard years", "betina tua memimpin di tahun sulit"),
        self: unclear("orself", "mirror test only suggestive", "uji cermin hanya memberi petunjuk"),
        talk: yes("ortalk", "copied new sounds, even words", "meniru bunyi baru, termasuk kata")
    },
    "pig": {
        solve: yes("psolve", "moved a joystick to hit targets", "menggerakkan tuas untuk mengenai sasaran"),
        memory: yes("pmem", "learned where food was hidden", "mengingat letak makanan tersembunyi"),
        self: unclear("pself", "learned to use a mirror", "belajar memakai cermin"),
        talk: yes("ptalk", "calls differ with the situation", "suara berbeda menurut keadaan")
    },
    "domestic-sheep": {
        solve: yes("shsolve", "switched rules in a choice task", "berganti aturan dalam tugas memilih"),
        memory: yes("shmem", "knew 50 faces for two years", "mengenali 50 wajah selama dua tahun"),
        talk: yes("shtalk", "ewes and lambs recognise calls", "induk dan anak mengenali suara")
    },
    "domestic-goat": {
        solve: yes("goatbox", "worked a two-step food box", "membuka kotak makanan dua langkah"),
        memory: yes("goatbox", "still knew it months later", "masih ingat berbulan-bulan kemudian"),
        talk: yes("goattalk", "matched a call to its owner", "mencocokkan suara dengan pemiliknya")
    },
    "carrion-crow": {
        solve: yes("crsolve", "counted out one to four calls", "bersuara satu sampai empat kali sesuai angka"),
        memory: yes("crmem", "held a picture despite distractions", "mengingat gambar meski diganggu"),
        self: no("crself", "failed the mirror mark test", "gagal dalam uji tanda di cermin"),
        talk: yes("crtalk", "calls or stays silent on cue", "bersuara atau diam sesuai tanda")
    },
    "new-caledonian-crow": {
        tool: yes("hook", "bent straight wire into hooks", "membengkokkan kawat jadi kait"),
        solve: yes("meta", "used one tool to get another", "memakai alat untuk mengambil alat lain"),
        memory: yes("plan", "picked the tool needed later", "memilih alat untuk tugas nanti"),
        self: no("ncself", "found food by mirror, not itself", "menemukan makanan lewat cermin, bukan dirinya"),
        talk: yes("nctalk", "learns calls, one copied human speech", "belajar suara, seekor meniru ucapan manusia")
    },
    "octopus": {
        tool: yes("coco", "veined octopus carried coconut shells", "gurita kelapa membawa batok kelapa"),
        solve: yes("pull", "learned a pull-or-push puzzle", "memecahkan teka-teki tarik atau dorong"),
        memory: yes("watch", "kept a choice learned by watching", "mengingat pilihan yang dipelajari dengan mengamati"),
        self: unclear("octself", "first mirror trial left it open", "uji cermin pertama belum memberi jawaban"),
        talk: yes("octtalk", "gloomy octopus darkens before a fight", "gurita gloomy menggelap sebelum berkelahi")
    },
    "honey-bee": {
        solve: yes("beesame", "learned “same” versus “different”", "belajar “sama” dan “berbeda”"),
        memory: yes("beemem", "remembered a smell for days", "mengingat bau selama berhari-hari"),
        talk: yes("dance", "a learned dance points to food", "tarian yang dipelajari menunjukkan makanan")
    },
    "kea": {
        tool: yes("keatool", "used a stick after being shown", "memakai tongkat setelah diberi contoh"),
        solve: yes("keasolve", "found several ways into a box", "menemukan beberapa cara membuka kotak"),
        memory: yes("keamem", "avoided bad bait a year later", "menghindari umpan buruk setahun kemudian"),
        self: no("keaself", "took its reflection for another bird", "menganggap bayangannya burung lain"),
        talk: yes("keatalk", "play calls make others play", "panggilan bermain mengajak yang lain bermain")
    },
    "rook": {
        tool: yes("rook", "bent wire into hooks in captivity", "membengkokkan kawat jadi kait di penangkaran"),
        solve: yes("rook", "used several tools in a row", "memakai beberapa alat secara berurutan"),
        talk: yes("rooktalk", "one learned three spoken commands", "seekor belajar tiga perintah lisan")
    },
    "common-marmoset": {
        tool: yes("marmtool", "raked in food after long training", "meraih makanan dengan garu setelah dilatih"),
        solve: yes("marm", "solved food puzzles in groups", "memecahkan teka-teki makanan berkelompok"),
        memory: yes("marmmem", "young ones recalled what was where", "yang muda mengingat apa ada di mana"),
        talk: yes("marmtalk", "calls that work like names", "panggilan yang berfungsi seperti nama")
    },
    "wolf": {
        tool: unclear("wtool", "one pulled in a crab trap", "seekor menarik perangkap kepiting"),
        solve: yes("wsolve", "pulled ropes together for food", "menarik tali bersama demi makanan"),
        memory: yes("wmem", "found caches it saw hidden", "menemukan simpanan yang dilihat disembunyikan"),
        talk: yes("wtalk", "howled more for a close companion", "lebih sering melolong untuk teman dekat")
    },
    "eurasian-magpie": {
        solve: yes("magsolve", "kept track of hidden objects", "melacak benda yang disembunyikan"),
        memory: yes("magmem", "remembered what it hid where, when", "mengingat apa, di mana, kapan disimpan"),
        self: unclear("magself", "passed once, a repeat did not", "lulus sekali, uji ulang tidak")
    },
    "rock-pigeon": {
        solve: yes("pigsolve", "pushed box to food, after training", "mendorong kotak ke makanan setelah dilatih"),
        memory: yes("pigmem", "remembered hundreds of pictures", "mengingat ratusan gambar"),
        self: no("pigself", "failed to recognise itself in mirrors", "tidak mengenali diri di cermin"),
        talk: yes("pigtalk", "two swapped news in learned symbols", "dua ekor bertukar kabar dengan simbol")
    },
    "tufted-capuchin": {
        tool: yes("captube", "poked food out with a stick", "mendorong makanan keluar dengan tongkat"),
        solve: yes("capsolve", "pairs split up a two-step task", "berpasangan membagi tugas dua langkah"),
        memory: yes("capmem", "learned lists of pictures in order", "menghafal urutan daftar gambar"),
        self: no("capself", "did not recognise itself in mirrors", "tidak mengenali diri di cermin"),
        talk: yes("captalk", "false alarms kept rivals off food", "panggilan palsu menjauhkan saingan dari makanan")
    },
    "california-sea-lion": {
        solve: yes("slsolve", "sorted symbols into matching sets", "mengelompokkan simbol yang setara"),
        memory: yes("slmem", "applied a rule ten years later", "menerapkan aturan sepuluh tahun kemudian"),
        talk: yes("sltalk", "followed orders made of several signs", "menuruti perintah dari beberapa isyarat")
    },
    "house-mouse": {
        solve: yes("mrule", "learned a rule: ignore new pictures", "belajar aturan: abaikan gambar baru"),
        memory: yes("mrule", "knew a picture after 80 days", "mengenali gambar setelah 80 hari"),
        self: unclear("mself", "had to feel the mark too", "harus merasakan tandanya juga"),
        talk: yes("mtalk", "males sing ultrasonic songs", "jantan bernyanyi dengan nada ultrasonik")
    },
    "domestic-cat": {
        solve: yes("catsolve", "24 of 86 opened a puzzle", "24 dari 86 membuka kotak teka-teki"),
        memory: yes("catmem", "recalled a bowl from one visit", "mengingat mangkuk dari satu kunjungan"),
        talk: yes("cattalk", "learned other cats' names", "mengenal nama kucing lain")
    },
    "domestic-chicken": {
        solve: yes("chsolve", "chicks reasoned about hidden objects", "anak ayam menalar benda tersembunyi"),
        memory: yes("chmem", "chicks remembered a food colour", "anak ayam mengingat warna makanan"),
        talk: yes("chtalk", "food calls tell others of food", "panggilan makan memberi tahu adanya makanan")
    },
    "domestic-cattle": {
        tool: yes("cowtool", "one cow scratched with a broom", "seekor sapi menggaruk dengan sapu"),
        memory: yes("cowmem", "remembered a food sign a year", "mengenali tanda makanan setelah setahun"),
        talk: yes("cowtalk", "cows and calves recognise calls", "induk dan anak saling mengenali suara")
    },
    "budgerigar": {
        solve: yes("budgie", "opened food boxes after training", "membuka kotak makanan setelah dilatih"),
        talk: yes("budtalk", "worked human words into its song", "memasukkan kata manusia ke nyanyiannya")
    },
    "eurasian-jay": {
        solve: yes("jaysolve", "two dropped stones to raise food", "dua ekor menjatuhkan batu demi makanan"),
        memory: yes("jaymem", "recalled details seen in passing", "mengingat hal yang dilihat sepintas")
    },
    "california-scrub-jay": {
        solve: yes("scrubsolve", "stored food for the next morning", "menyimpan makanan untuk esok pagi"),
        memory: yes("scrub", "remembered what, where and when", "mengingat apa, di mana, dan kapan"),
        talk: yes("scrubtalk", "alarm calls gather other jays", "panggilan bahaya mengumpulkan burung lain")
    },
    "north-american-raccoon": {
        solve: yes("racc", "opened multi-lock puzzle boxes", "membuka kotak teka-teki berkunci"),
        memory: yes("raccmem", "kept a learned trick across years", "masih ingat caranya di tahun berikutnya")
    },
    "spotted-hyena": {
        solve: yes("hyena", "opened a puzzle box for meat", "membuka kotak teka-teki demi daging"),
        talk: yes("hyenatalk", "whoops call the clan together", "lolongan mengumpulkan kelompok")
    },
    "giant-panda": {
        memory: yes("panda", "remembered a lit spot briefly", "mengingat titik menyala sebentar"),
        self: no("pandaself", "none recognised itself in a mirror", "tak satu pun mengenali diri di cermin"),
        talk: yes("pandatalk", "chirps tell males the right time", "kicauan betina memberi tahu waktu kawin")
    },
    "brown-bear": {
        tool: yes("bear", "rubbed itself with a rock", "menggosok tubuh dengan batu"),
        solve: yes("bearsolve", "found its own way to food", "menemukan cara sendiri meraih makanan")
    },
    "meerkat": {
        solve: yes("meersolve", "some worked out new food puzzles", "sebagian memecahkan teka-teki makanan baru"),
        talk: yes("meerkat", "alarm calls signal the threat type", "panggilan bahaya menunjukkan jenis ancaman")
    },
    "banded-mongoose": {
        solve: unclear("mongsolve", "copies how adults open food", "meniru cara yang dewasa membuka makanan"),
        talk: yes("mongoose", "calls carry two pieces of news", "panggilan memuat dua informasi")
    },
    "lar-gibbon": {
        solve: unclear("gibsolve", "failed a rope task, barely trained", "gagal tugas tali, latihan belum selesai"),
        self: no("gibself", "none passed a mirror mark test", "tak satu pun lulus uji tanda di cermin"),
        talk: yes("gibbon", "understood two kinds of song", "memahami dua jenis nyanyian")
    },
    "long-tailed-macaque": {
        tool: yes("macaque", "used stone hammers on shellfish", "memakai batu untuk memecah kerang"),
        solve: yes("macsolve", "steals things to trade for food", "mencuri barang untuk ditukar makanan"),
        memory: yes("macmem", "remembered which object to pick", "mengingat benda yang harus dipilih"),
        self: no("macself", "no sign after 2,400 mirror hours", "tidak terlihat setelah 2.400 jam bercermin")
    },
    "beluga-whale": {
        self: yes("beluga", "one female passed a mirror test", "seekor betina lulus satu uji cermin"),
        talk: yes("belugatalk", "most had their own contact call", "sebagian besar punya panggilan sendiri")
    },
    "humpback-whale": {
        tool: yes("bubble", "blows bubble nets to trap krill", "membuat jaring gelembung untuk menjebak kril"),
        talk: yes("whalesong", "new songs spread across the Pacific", "lagu baru menyebar di Pasifik")
    },
    "white-faced-capuchin": {
        tool: yes("coiba", "some crack shells with stones", "sebagian memecah cangkang dengan batu"),
        talk: yes("trill", "a trill sets the group moving", "suara bergetar mengajak kelompok bergerak")
    },
    "sperm-whale": {
        talk: yes("coda", "uses many different click patterns", "memakai banyak pola bunyi klik")
    },
    "vervet-monkey": {
        talk: yes("vervet", "a different alarm for each enemy", "panggilan berbeda untuk tiap musuh")
    },
    "palm-cockatoo": {
        tool: yes("drum", "makes a stick to drum with", "membuat tongkat untuk menabuh")
    },
    "hyacinth-macaw": {
        tool: yes("hyacinth", "uses objects to help open nuts", "memakai benda untuk membuka kacang")
    },
    "giraffe": {
        solve: yes("odds", "picked the box with better odds", "memilih wadah dengan peluang lebih baik")
    }
};
