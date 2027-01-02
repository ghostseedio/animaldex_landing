/** An animal's full case (@/lib/animal-cases) in the text copy of its lesson page: the same clues, the same sources. */
import {STORY_LABELS, caseClue, caseLabel, caseSourceLinks, caseTally, plainWordsTell, type AnimalCase} from "@/lib/animal-cases";
import {facts, list, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {sourcesInText} from "@/lib/machine-copies/sourced";

/** The page told as a story (@/app/…/animal-story): the same parts, the same sources. */
function storyInText(data: AnimalCase): Piece[] {
    return [
        section(`The case of the ${data.name}`, data.opening && sentence(data.opening)),
        ...data.story.map((part) => section(
            STORY_LABELS[part.key] ? `${STORY_LABELS[part.key]}: ${part.title}` : part.title,
            ...part.paragraphs.map((text) => sentence(text)),
            part.sources.length > 0 && `Source: ${sourcesInText(caseSourceLinks(data, part.sources))}.`
        )),
        section("What we concluded", sentence(data.sentence), facts([
            ["Its dark side", sentence(data.darkSide)],
            ["In plain words", sentence(data.plain)],
            ["For example", plainWordsTell(data, data.example) ? null : sentence(data.example)],
            ["In a few words", sentence(data.motto)]
        ]))
    ];
}

/** A meaning we tested: how many clues spoke for it, or (on the shorter kind of page) whether it won, and why. */
function ideaInText(idea: AnimalCase["ideas"]["entries"][number]): string {
    const told = `**${plain(idea.name)}** (${idea.tests.length > 0 || !idea.verdict ? caseTally(idea) : idea.verdict}): ${sentence(idea.sentence)}`;
    return idea.tests.length === 0 && idea.outcome ? `${told} ${sentence(idea.outcome)}` : told;
}

/** The parts of the case, in the page's order. `toldAbove`: the lesson beside it is the case's own and tells its example and motto. */
export function caseInText(data: AnimalCase, toldAbove = false): Piece[] {
    if (data.story.length > 0) return storyInText(data);

    const from = (ids: readonly string[]) => ids.length > 0 ? ` Source: ${sourcesInText(caseSourceLinks(data, ids))}.` : "";
    const tells = (text: string | null) => text && `**What this tells us:** ${sentence(text)}`;

    return [
        section(`The case of the ${data.name}`, data.opening && sentence(data.opening), facts([
            ["What we concluded", sentence(data.sentence)],
            ["Its dark side", sentence(data.darkSide)],
            ["In plain words", sentence(data.plain)],
            ["For example", toldAbove || plainWordsTell(data, data.example) ? null : sentence(data.example)],
            ["In a few words", toldAbove ? null : sentence(data.motto)]
        ])),
        section("The strongest clues", list(data.strongestClues.map(({clue, text}) => `**${plain(caseClue(data, clue)?.clue ?? "Clue")}:** ${sentence(text)}`))),
        ...data.parts.map((part) => section(part.title, list(part.blocks.map((block) =>
            `**${plain(block.clue)}** (${plain(caseLabel(block))}): ${sentence(block.text)}${from(block.sources)}`)), tells(part.tellsUs))),
        section("Coincidences", list(data.coincidences.entries.map((entry) => `**${plain(entry.clue)}** (${entry.rating}): ${sentence(entry.text)}${from(entry.sources)}`)), tells(data.coincidences.tellsUs)),
        section("The ideas we tested", data.ideas.howItChanged && sentence(data.ideas.howItChanged), list(data.ideas.entries.map(ideaInText))),
        section("Would another animal fit as well?", list(data.neighbors.entries.map((other) => `**${plain(other.animal)}:** ${sentence(other.why)}${from(other.sources)}`)), tells(data.neighbors.tellsUs)),
        section("What does not fit", list(data.doesNotFit.map((text) => sentence(text)))),
        section("What we looked for and did not find", list(data.notFound.map((text) => sentence(text))))
    ];
}
