/**
 * A model label that describes a part or a pattern instead of naming an animal ("Wing pattern", "Tail length"): not a name
 * worth showing (iOS `looksLikeGarbageDescriptiveIdentity`). Shared by the capture detail's data and the headline display.
 */
export function looksLikeGarbageDescriptiveIdentity(value: string) {
    const anatomyTokens = new Set([
        "antenna", "antennae", "antler", "antlers", "beak", "bill", "claw", "claws",
        "coat", "color", "colour", "eye", "eyes", "feather", "feathers", "fin", "fins",
        "fur", "horn", "horns", "leg", "legs", "marking", "markings", "paw", "paws",
        "plumage", "scale", "scales", "shell", "spot", "spots", "stripe", "stripes",
        "tail", "toe", "toes", "wing", "wings"
    ]);
    const descriptorTokens = new Set([
        "angle", "appearance", "count", "detail", "details", "length", "number", "numbers",
        "pair", "pairs", "pattern", "patterns", "profile", "shape", "silhouette", "size",
        "structure", "view"
    ]);
    const taxonTokens = new Set([
        "ant", "bee", "beetle", "bird", "butterfly", "cat", "cattle", "cicada", "cockroach",
        "crab", "dog", "dragonfly", "fish", "fly", "frog", "gecko", "grasshopper", "horse",
        "insect", "lizard", "mantis", "moth", "passerine", "sheep", "snail", "snake",
        "spider", "toad", "turtle", "wasp"
    ]);
    const tokens = value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((token) => token && token !== "of");

    return tokens.length >= 2
        && tokens.some((token) => anatomyTokens.has(token))
        && tokens.some((token) => descriptorTokens.has(token))
        && !tokens.some((token) => taxonTokens.has(token));
}
