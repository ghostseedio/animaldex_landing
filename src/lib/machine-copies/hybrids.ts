/**
 * The plain-text copy of an animal hybrid or fusion (/animal-hybrids/<slug>.md). Both are made up, and a reader who sees
 * only the text must know it from the first line, so the page's own note about that comes first.
 */
import {getFusableSpecies, getPublishedAnimalFusion, getRelatedAnimalFusions, type AnimalFusionEntry} from "@/data/animal-fusions";
import {getAnimalHybrid, getAnimalHybridForPair, getRelatedAnimalHybrids} from "@/data/animal-hybrids";
import {animalLink, animalName} from "@/lib/machine-copies/catalogue";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, facts, link, list, markdownDocument, plain, section, sentence} from "@/lib/machine-copies/markdown";

const guideUrl = (slug: string) => pageUrl(`/animal-hybrids/${slug}`);

export function hybridCopy(slug: string): string | null {
    const fusion = getAnimalHybrid(slug) ? null : getPublishedAnimalFusion(slug);
    if (fusion) return fusionCopy(fusion);
    const entry = getAnimalHybrid(slug);
    if (!entry) return null;

    const url = guideUrl(entry.slug);
    return markdownDocument(
        {title: entry.title, url, type: "imagined animal", updated: day(entry.updatedAt)},
        entry.title,
        "This animal is imagined. It does not exist.",
        plain(entry.quickAnswer),
        section("Could it really exist?", plain(entry.viability)),
        section("The two real animals", list(entry.parents.map((parent) => `**${animalLink(parent.slug, parent.name)}:** ${sentence(parent.behavior)}`))),
        section(`How the imagined ${entry.hybridName} would look`, plain(entry.appearance)),
        section("How it would behave", plain(entry.behaviorBlend), plain(entry.habitatRole)),
        section("Its imagined ability", `**${plain(entry.ultimateAbility.name)}:** ${sentence(entry.ultimateAbility.description)} ${sentence(entry.ultimateAbility.trigger)}`),
        section("Related guides", facts([
            ["Other imagined hybrids", getRelatedAnimalHybrids(entry.slug).map((other) => link(other.title, guideUrl(other.slug))).join(", ")]
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}

/** A fusion breeds nothing: in the AnimalDex app one animal keeps its lesson and learns another's. */
function fusionCopy(fusion: AnimalFusionEntry): string {
    const url = guideUrl(fusion.slug);
    const nameOf = (slug: string) => animalName(slug, getFusableSpecies(slug)?.name);
    const [receiver, donor] = [nameOf(fusion.receiverSlug), nameOf(fusion.donorSlug)];
    const title = `${receiver} + ${donor} Fusion: ${fusion.name}`;
    const hybrid = getAnimalHybridForPair(fusion.receiverSlug, fusion.donorSlug);

    return markdownDocument(
        {title, url, type: "imagined fusion", updated: day(fusion.updatedAt)},
        title,
        "A fusion is an idea from the AnimalDex app, not a real event: nothing is bred, and both animals stay what they are.",
        `When the ${plain(receiver)} fuses with the ${plain(donor)}, its ${plain(fusion.receiverPrinciple)} lesson learns ${plain(fusion.name)} from the ${plain(donor)}'s ${sentence(fusion.donorPrinciple)} ${sentence(fusion.expression)}`,
        section("The two animals", facts([
            ["Keeps its own lesson", `${animalLink(fusion.receiverSlug, receiver)} (${plain(fusion.receiverPrinciple)})`],
            ["Teaches one", `${animalLink(fusion.donorSlug, donor)} (${plain(fusion.donorPrinciple)})`],
            ["Helps in", fusion.scenarioTags.map((tag) => plain(tag.replace(/_/g, " "))).join(", ")]
        ])),
        section("Related guides", facts([
            ["The same two as an imagined hybrid", hybrid && link(hybrid.title, guideUrl(hybrid.slug))],
            ["Other fusions", getRelatedAnimalFusions(fusion).map((other) => link(`${nameOf(other.receiverSlug)} + ${nameOf(other.donorSlug)}: ${other.name}`, guideUrl(other.slug))).join(", ")]
        ])),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}
