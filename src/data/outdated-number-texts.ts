/**
 * Saved comparison texts that lean on numbers the animals no longer have ("dominance 85 vs 54"): what stands there, and what
 * the page says instead. The texts come from the database, so a refresh would bring them back.
 */
export const OUTDATED_NUMBER_TEXTS: Record<string, ReadonlyArray<readonly [saved: string, shown: string]>> = {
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
    "siberian-musk-deer-vs-sable": [
        ["rate the sable higher for dominance and size presence, but", "rate the sable higher for dominance, but"]
    ],
    "spiny-lizard-vs-grasshopper-and-locust": [
        ["has a dominance score of 15, significantly higher than the Grasshopper & Locust's score of 8, indicating", "has a much higher dominance score than the Grasshopper & Locust, indicating"]
    ]
};
