/**
 * Saved comparison texts that lean on numbers the animals no longer have ("dominance 85 vs 54"): what stands there, and what
 * the page says instead. The texts come from the database, so a refresh would bring them back.
 */
export const OUTDATED_NUMBER_TEXTS: Record<string, ReadonlyArray<readonly [saved: string, shown: string]>> = {
    "banded-palm-civet-vs-sunda-flying-lemur": [
        ["The colugo may be similar in size or bigger by app stats, but it", "The colugo is similar in size, but it"],
        ["Size stats can favor the colugo, yet body plan matters more than mass.", "The two are close in size, so body plan matters more than mass."]
    ],
    "common-tree-frog-vs-smooth-newt": [
        ["The newt is longer and heavier and controls the shared ponds.", "The newt is longer and controls the shared ponds."],
        ["The smooth newt has more body mass.", "The smooth newt has the longer body."],
        ["It is larger, it is aquatic-capable,", "It is longer, it is aquatic-capable,"],
        ["Newt edges it on mass.", "Newt edges it on length."],
        ["the newt's size and willingness to hold position outlast the frog", "the newt's length and willingness to hold position outlast the frog"],
        ["The newt is longer and heavier-bodied, and it preys", "The newt is longer, and it preys"],
        ["Body mass & reach", "Body length & reach"],
        ["length and mass decide who can push, grip and hold position.", "a longer body helps to push, grip and hold position."]
    ],
    "eupterote-fabia-vs-field-cricket": [
        ["thanks to its superior intelligence and rarity, enabling", "thanks to its larger size and its camouflage, enabling"],
        ["Eupterote fabia has higher intelligence and rarity.", "Eupterote fabia is larger and rarer."],
        ["\"label\":\"Intelligence\"", "\"label\":\"Survival tactics\""],
        ["The caterpillar's intelligence allows for better survival tactics", "The caterpillar's camouflage allows for better survival tactics"]
    ],
    "fire-salamander-vs-hamiltons-frog": [
        ["scores higher on 'dominance' and 'intelligence' in some stat sheets. Those numbers reflect evolutionary distinctiveness and behavioral finesse,", "scores higher on 'intelligence'. That number reflects behavioral finesse,"]
    ],
    "gal-pagos-tortoise-vs-giant-tortoise": [
        [" In the AnimalDex profile, the giant tortoise group scores higher on dominance (85 vs 54), size (80 vs 58), and speed (40 vs 9).", ""],
        ["Higher dominance profile, more assertive pushing", "More assertive pushing"],
        ["The group's higher dominance profile means more persistent pushing.", "The group's biggest males push more persistently."]
    ],
    "giant-malaysian-leaf-insect-vs-human": [
        ["24 (basic survival instincts)", "Basic survival instincts"],
        ["95 (complex problem-solving)", "Complex problem-solving"],
        ["60 (natural balance)", "Natural balance"],
        ["60 (cultural and technological)\",\"advantage\":\"animalA\"", "Cultural and technological\",\"advantage\":\"animalB\""]
    ],
    "northern-walkingstick-vs-wheel-bug": [
        ["Stat sheets that rate general dominance miss the fact that", "Both move slowly and are easy to overlook, which hides the fact that"]
    ],
    "pacarana-vs-southern-viscacha": [
        ["AnimalDex speed and dominance scores favor the viscacha, but those indexes reward agility", "The AnimalDex speed score favors the viscacha, but it rewards agility"]
    ],
    "poison-dart-frog-vs-red-eyed-tree-frog": [
        ["The red-eyed tree frog is larger but relies on", "The red-eyed tree frog is longer but relies on"],
        ["the red-eyed tree frog is noticeably bigger and longer-limbed, so", "the red-eyed tree frog looks bigger with its long body and limbs, so"],
        ["Body size and reach", "Body length and reach"],
        ["Its extra mass and reach could let", "Its extra length and reach could let"],
        ["the tree frog's size helps it push", "the tree frog's long legs help it push"],
        ["Size loses to chemistry.", "Reach loses to chemistry."],
        ["even though it is smaller.", "even though its body is shorter."],
        ["The red-eyed tree frog is physically bigger and has", "The red-eyed tree frog is longer and has"]
    ],
    "siberian-musk-deer-vs-sable": [
        ["rate the sable higher for dominance and size presence, but", "rate the sable higher for dominance, but"]
    ],
    "spiny-lizard-vs-grasshopper-and-locust": [
        ["has a dominance score of 15, significantly higher than the Grasshopper & Locust's score of 8, indicating", "has a much higher dominance score than the Grasshopper & Locust, indicating"]
    ]
};
