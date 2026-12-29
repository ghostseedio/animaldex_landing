/** A lesson's full story (@/data/lesson-breakdowns) in the text copies of the pages that show it. */
import {beliefTable, featureTable, OWN_READING_SENTENCE, type LessonBreakdown} from "@/data/lesson-breakdowns";
import {pageUrl} from "@/lib/machine-copies/links";
import {link, list, plain, section, sentence, type Piece} from "@/lib/machine-copies/markdown";
import {sourcedSection, sourcesInText} from "@/lib/machine-copies/sourced";

/** Where the beliefs and the science meet, one paragraph each with its sources. */
function agreementInText(data: LessonBreakdown): Piece {
    return section("Where they agree, and where they don't", ...data.agreement.map((part) =>
        `${plain(part.text)}${part.sources ? ` Source: ${sourcesInText(part.sources)}.` : ""}`));
}

/** The parts of the lesson page, in its order. */
export function breakdownInText(data: LessonBreakdown): Piece[] {
    return [
        section(`What the ${data.name} is really about`, `AnimalDex's own reading: ${plain(data.about)}`, plain(OWN_READING_SENTENCE)),
        sourcedSection(featureTable(data)),
        ...(data.article
            ? [section("What people have believed", sentence(data.article.summary), link(data.article.linkText, pageUrl(`/blog/${data.article.slug}`)))]
            : [sourcedSection(beliefTable(data)), agreementInText(data)]),
        section("In your own life", list([
            `Too little: ${plain(data.life.tooLittle)}`,
            `Balanced: ${plain(data.life.balanced)}`,
            `Too much: ${plain(data.life.tooMuch)}`
        ]), `Ask yourself: ${plain(data.life.question)}`)
    ];
}

/** The parts the symbolism article carries. */
export function articleBeliefsInText(data: LessonBreakdown): Piece[] {
    return [
        sourcedSection(beliefTable(data)),
        agreementInText(data),
        link(`The ${data.name}'s lesson, and the body and behaviour behind it`, pageUrl(`/animal-powers/${data.slug}`))
    ];
}
