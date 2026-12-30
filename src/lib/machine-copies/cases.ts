/** An animal's full case (@/lib/animal-cases) in the text copy of its lesson page: the same clues, the same sources. */
import {caseClue, caseLabel, caseSourceLinks, caseTally, type AnimalCase} from "@/lib/animal-cases";
import {facts, list, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {sourcesInText} from "@/lib/machine-copies/sourced";

/** The parts of the case, in the page's order. */
export function caseInText(data: AnimalCase): Piece[] {
    const from = (ids: readonly string[]) => ids.length > 0 ? ` Source: ${sourcesInText(caseSourceLinks(data, ids))}.` : "";
    const tells = (text: string | null) => text && `**What this tells us:** ${sentence(text)}`;

    return [
        section(`The case of the ${data.name}`, data.opening && sentence(data.opening), facts([
            ["What we concluded", sentence(data.sentence)],
            ["Its dark side", sentence(data.darkSide)],
            ["In plain words", sentence(data.plain)]
        ])),
        section("The strongest clues", list(data.strongestClues.map(({clue, text}) => `**${plain(caseClue(data, clue)?.clue ?? "Clue")}:** ${sentence(text)}`))),
        ...data.parts.map((part) => section(part.title, list(part.blocks.map((block) =>
            `**${plain(block.clue)}** (${plain(caseLabel(block))}): ${sentence(block.text)}${from(block.sources)}`)), tells(part.tellsUs))),
        section("Coincidences", list(data.coincidences.entries.map((entry) => `**${plain(entry.clue)}** (${entry.rating}): ${sentence(entry.text)}${from(entry.sources)}`)), tells(data.coincidences.tellsUs)),
        section("The ideas we tested", data.ideas.howItChanged && sentence(data.ideas.howItChanged), list(data.ideas.entries.map((idea) => `**${plain(idea.name)}** (${caseTally(idea)}): ${sentence(idea.sentence)}`))),
        section("Would another animal fit as well?", list(data.neighbors.entries.map((other) => `**${plain(other.animal)}:** ${sentence(other.why)}${from(other.sources)}`)), tells(data.neighbors.tellsUs)),
        section("What does not fit", list(data.doesNotFit.map((text) => sentence(text)))),
        section("What we looked for and did not find", list(data.notFound.map((text) => sentence(text))))
    ];
}
