/** "an owl", "a Eurasian lynx", "an hourglass dolphin", "an X-ray tetra": by the sound, not the letter. (On its own, so that data files can use it.) */
export function withArticle(noun: string): string {
    const vowel = /^[aeiou]/i.test(noun) ? !/^(?:eu|ewe|uni|uga|uin|uak|ural|one\b)/i.test(noun) : /^(?:hour|x-)/i.test(noun);
    return `${vowel ? "an" : "a"} ${noun}`;
}
