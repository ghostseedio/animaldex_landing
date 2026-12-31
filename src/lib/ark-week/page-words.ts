/**
 * The words of three pages that told the Ark of 2026: every rule (/ark/how-it-works), which animals last longest (/tier-list/ark-survival) and
 * the old list of endangered kinds (/ark/endangered). English here, both languages in `src/data/locales` (`arkPages`). What the other pages of
 * the week say too comes from `words.ts`. `{n}` is a number that is already written in the reader's language.
 *
 * Every sentence is a rule the server plays by (AnimalDex scripts/ark/last-standing): change it there, and it changes here.
 */
export const ARK_PAGE_WORDS_EN = {
    how: {
        metaTitle: "How the Ark Works: Food Chains, Water and Hearts",
        metaDescription: "The rules of AnimalDex's live animal simulation in plain words: who eats whom, where the water goes, what costs a heart, and what helps an animal last.",
        lead: "One island, one week. Every animal lives by its own field guide.",

        // Ten drawn scenes, a line each.
        start: "Everyone starts on Monday",
        startLine: "Photograph a real animal and it is in, big or small, wild or pet.",
        hearts: "One heart",
        heartsLine: "One goes when it is caught, hungry, thirsty or hurt. With none left, it is out.",
        food: "Who eats whom",
        foodLine: "Hunters eat what their field guide says. The others hide, run or stand together.",
        water: "The water falls",
        waterLine: "From Tuesday the pools dry up. On Sunday only one is left.",
        day: "Day and night",
        dayLine: "Some are up by day and some by night, as in real life.",
        friends: "Friends",
        friendsLine: "Neighbours who don't hunt each other grow close, and warn each other.",
        young: "Young",
        youngLine: "Two of a kind can have young. The first young bring each parent a heart.",
        tell: "Tell it one thing a day",
        tellLine: "Hide, eat, drink, run, or stay with a friend. It may say no.",
        last: "The last ten",
        lastLine: "On Sunday ten stand at one pool. The last one gets the crown.",
        fair: "Nobody picks the winner",
        fairLine: "Its kind, its lesson, its hearts and luck decide. Stars don't count.",
        no: "No, I'm hungry.",
        watch: "Watch the Ark",

        // The same rules in full, each folded away under its name.
        rulesTitle: "Every rule",
        rulesIntro: "The same rules in full. Open the one you want to know.",
        rules: {
            who: {
                title: "Who is in",
                p1: "Real animals that people photograph with AnimalDex are in by themselves: wild animals, pets, farm animals and zoo animals, from a ladybird to an elephant. The photo needs grade 3 or more of 10. Whoever has none like that is in with their best one. It is free, and it is for everyone from 13 up.",
                p2: "Who takes part is settled on Monday at 12:00 UTC. An animal that is photographed later waits in the town, and starts on the next Monday."
            },
            places: {
                title: "The island and the town",
                p1: "The week is played on one wild island. Everyone starts there on Monday, pets and farm animals too.",
                p2: "The town is where animals wait and rest: the ones that are out, and the ones that came after Monday. Nobody is hunted there."
            },
            hearts: {
                title: "One heart to begin with",
                p1: "Every animal starts with one heart and can hold five at most. A heart goes when it is caught, when a clash over rank, food or water ends badly for it, when it finds nothing to eat or drink for too long, or through an accident or an illness.",
                p2: "With a heart to spare it rests, and comes back after two island days somewhere else, fed and not thirsty. With no heart left it is out for this week.",
                sale: "From the age of 18, people can add hearts in the app for Credits: up to five a week for one animal, until the last ten stand. They count for that week only. Whoever adds a heart plays that week for the crown and XP, not for Credits."
            },
            food: {
                title: "Food: who eats whom",
                p1: "Plants, fruit, seeds, insects and other small food grow in patches on the island, and less of it as the week gets dry. Who eats whom comes from each animal's field guide. A hungry hunter also takes close relatives of the animals it usually eats, and very hungry ones can go for a bigger animal together.",
                p2: "After a miss, a hunter has to rest before it tries again. A small meal keeps a small hunter going for days; a big hunter needs a big one. What nobody finished stays for others to find."
            },
            water: {
                title: "Water",
                p1: "From Tuesday the pools dry up, one after another, until a single one is left on Sunday. So everyone comes closer together, and there are more clashes at the water.",
                p2: "Swimmers stay in the water, and the others go and drink. Desert animals last longer in between. Insects, snails, frogs and reptiles live on dew and wet food until that dries up too."
            },
            day: {
                title: "Day, night and injuries",
                p1: "Time goes faster on the island: many days and nights pass there in one of ours. Each kind is up when it is up in real life, by day, by night or at dusk. Some sleep where a hunter can't reach them, until the water is low.",
                p2: "An injury makes an animal slower and easier to catch until it has healed. The fewer are left, the further each of them goes."
            },
            friends: {
                title: "Friends",
                p1: "Neighbours who don't hunt each other grow close, day by day, herd animals fastest. Friends never go for each other, and one that is near and awake warns the other.",
                p2: "If the last two are friends, that doesn't change. The water decides, and one is left."
            },
            young: {
                title: "Young",
                p1: "Two of a kind that live near each other and have eaten can have young. The first young of a week bring each parent one more heart. Later young bring none.",
                p2: "The young don't take part. A mother who carries them is slower and easier to catch. Once the last ten stand, no more are born."
            },
            tell: {
                title: "What you can tell it",
                p1: "One thing a day, in the chat, in your own words. It holds until the next thing you tell it, for a day at most. The animal may refuse and says why, and a refusal doesn't use up your day.",
                p2: "Nothing you tell it lets it go without water."
            },
            counts: {
                title: "What counts, and what doesn't",
                p1: "Its kind counts: how big, fast and strong it is, and its claws, venom or armour. Its level counts: it grows with the Trials you do with its lesson, and makes it harder to find and to catch, and a better hunter. Its hearts count, and what you tell it. And so does luck: small ones get away, and strong ones have bad days.",
                p2: "Its stars don't count, and neither do its grade or how rare it is."
            },
            out: {
                title: "Out, until Monday",
                p1: "An animal that is out gets its place and rests in the town, safe, until the next Monday. You can still talk to it, and it keeps its level and everything it learned.",
                p2: "On Monday it starts again, with one heart."
            },
            last: {
                title: "Sunday: the last ten and the crown",
                p1: "On Sunday at 12:00 UTC the last ten stand at the last pool. From then on nobody comes back, and never two go out at once. The strongest draws the most attention, and a small one needs less of the last water. About three hours later one is left.",
                p2: "It gets the crown and stands in the Hall of Fame for good. There are titles too: the last cat, the last bird, the last swimmer and the last of its kind. The crown has no money value, and the winner's person is named only from the age of 18.",
                prizes: "Every animal gets XP for each day it lasts, 35 at most, and the first three get more on top. Where this is allowed, the three best people also get 30, 20 and 10 Credits; only each person's best animal counts."
            },
            fair: {
                title: "How it is kept fair",
                p1: "Our computer plays the week live, one step at a time. The chance in each step is drawn only when its moment comes, and then kept. So nobody knows the winner before the end, and we don't either.",
                p2: "The same rules hold for every animal, whoever photographed it."
            },
            is: {
                title: "What the Ark is, and what it isn't",
                p1: "It is a simulation built from field guides: what each animal eats, where it lives, when it is up and how fast it moves.",
                p2: "It isn't a scientific model, and it says nothing about how many animals live in the wild. Nothing that happens here touches the real animal somebody photographed."
            }
        },
        // What each of the five things does.
        hideDoes: "Hunters often turn to somebody else, but it finds less food.",
        eatDoes: "It looks further around. A plant eater goes to a better place.",
        drinkDoes: "It drinks its fill and lasts longer until the next time.",
        runDoes: "It goes to the quietest place it can reach. That costs it food.",
        friendDoes: "They stand together and sleep in turns. If its friend is gone, it finds another.",
        seeFood: "See who eats whom right now",
        moreTitle: "More about the Ark",
        linkRules: "Every rule of the Ark",
        linkRulesNote: "Food, water, friends, young and the last ten, drawn and in plain words."
    },
    lasts: {
        metaTitle: "Animal Survival Tier List: Which Animals Last Longest",
        metaDescription: "Every week, the animals people photographed start on one island. See which kinds last longest, what helps them, and what costs an animal a heart.",
        title: "Which animals last longest",
        description: "Every Monday, the animals people photographed start on one island, and on Sunday one is left. This list shows how long each kind stays in, and what helps it.",
        weeks: "Weeks counted",
        started: "Animals that started",
        listTitle: "The kinds that stayed longest",
        listIntro: "How long one of them stays in, on average, over all weeks so far. A whole week on the island is six days and three hours.",
        stays: "Stays in",
        days: "{n} days",
        why: "{animals} started. Among the last ten: {ten}. Crowns: {crowns}.",
        everyTitle: "Every kind so far",
        everyIntro: "How many of each started, how often one of them was among the last ten, and the crowns.",
        empty: "No week is over yet. This list begins on Sunday, when the first one is left standing.",
        helpsTitle: "What helps an animal last",
        helpsIntro: "Its field guide decides most of it. Luck decides the rest, so every week has upsets.",
        big: "Being big",
        bigLine: "Hardly anyone hunts a grown elephant. But it needs a lot of food and water.",
        fast: "Being fast",
        fastLine: "The fast ones get away more often.",
        armour: "A shell, spines or armour",
        armourLine: "A hunter that can't bite through turns to somebody else.",
        claws: "Claws, horns or venom",
        clawsLine: "With a good defence, a small one can stand up to a big one.",
        burrow: "Sleeping out of reach",
        burrowLine: "In a burrow or high up, hunters don't find it.",
        friends: "Having friends",
        friendsLine: "A friend that is near and awake warns it in time.",
        dry: "Needing little water",
        dryLine: "When the pools dry up, desert animals have more time.",
        anything: "Eating many things",
        anythingLine: "Whoever eats plants, insects and leftovers finds a meal almost anywhere.",
        lesson: "Its lesson",
        lessonLine: "The Trials its person does with it make it harder to catch.",
        luck: "Luck",
        luckLine: "Small ones get away, and strong ones have bad days.",
        costsTitle: "What costs a heart",
        costsIntro: "Every animal starts with one heart. With none left it is out, and rests in the town until Monday.",
        caught: "Caught by a hunter",
        hunger: "Nothing to eat for too long",
        thirst: "Nothing to drink for too long",
        clash: "A clash over rank, food or water",
        accident: "An accident or an illness",
        methodTitle: "How this list is made",
        method1: "When a week is over, we note how long each animal stayed in, and take the average of its kind over all weeks. A kind is listed once five of its animals have taken part.",
        method2: "Only kinds are shown here, never one animal, a person or a place.",
        method3: "It is a simulation built from field guides. It says nothing about how long these animals live in the wild.",
        q1: "Which animal lasts longest?",
        a1: "So far the {kind}: it stays in for {days} on average.",
        a1Empty: "That is open until the first week is over. Being big, fast or hard to bite helps, and so do friends, little thirst and luck.",
        q2: "What costs an animal a heart?",
        a2: "Being caught by a hunter, a clash over rank, food or water, too long without food or water, and an accident or an illness. With no heart left it is out until the next Monday.",
        q3: "Do the strongest animals always last longest?",
        a3: "No. Size and strength help, but a big animal needs more food and water, and at the last pool the strongest draws the most attention. Small ones that hide well or need little come far too.",
        watchTitle: "See it for yourself",
        watchBody: "The next one starts on Monday, and every animal photo from grade 3 up is in."
    },
    nobody: {
        title: "Nobody disappears from the Ark",
        intro: "This page used to show the kinds that had almost vanished from the Ark. That can't happen any more: whoever is out rests in the town, and starts again on Monday with one heart.",
        realTitle: "In real life it is different",
        realIntro: "These are some of the rarest animals on Earth, with the number that people counted or estimated in the wild.",
        realAll: "The rarest animals, with every source",
        ark: "Watch the Ark",
        counts: {
            "hawaiian-crow": "5 in the wild",
            "vaquita": "7 to 10 seen",
            "red-wolf": "22 to 23 in the wild",
            "sumatran-rhinoceros": "34 to 47",
            "javan-rhinoceros": "About 50",
            "kakapo": "325"
        }
    }
};

export type ArkPageWords = typeof ARK_PAGE_WORDS_EN;

type Tree = {[key: string]: string | Tree};

function filled<T extends Tree>(english: T, own: unknown): T {
    const has = own && typeof own === "object" ? own as Record<string, unknown> : {};
    return Object.fromEntries(Object.entries(english).map(([key, value]) => {
        const said = has[key];
        return [key, typeof value === "string" ? (typeof said === "string" && said.trim() ? said : value) : filled(value, said)];
    })) as T;
}

/** The words of a language, each one that is missing in English. */
export const arkPageWordsOf = (raw: unknown): ArkPageWords => filled(ARK_PAGE_WORDS_EN, raw);

/** Which of the page's two languages a reader gets who asks for one of the Ark's 45 with `?lang=`. DRAFT: only English and Indonesian are written. */
export const arkPageLanguage = (locale: string, lang: string | null | undefined): string => (lang === "en" || lang === "id" ? lang : locale);
