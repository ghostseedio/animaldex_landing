import Link from "@/app/[locale]/_components/link";
import publishedTrials from "@/data/published-animal-trials.json";
import {speciesPictureSrc} from "@/data/species-artwork-index";
import type {StaticSpeciesGroupMember} from "@/lib/static-species-profiles";

type TrialEntry = {slug: string; title: string};

const trialTitleBySlug = new Map((publishedTrials.entries as TrialEntry[]).map((trial) => [trial.slug, trial.title]));

/** Whether an animal has a published Trial under its own address. */
export function hasPublishedTrial(slug: string) {
    return trialTitleBySlug.has(slug);
}

type SpeciesGroupMembersProps = {
    members: StaticSpeciesGroupMember[];
    labels: {
        title: string;
        description: string;
        /** Contains "{title}". */
        trial: string;
        openPlay: string;
    };
};

/**
 * Play tab of a group page with no indexed group profile (octopus, fox…): the
 * indexed species it covers, each with its own Trial and powers on its page.
 */
export default function SpeciesGroupMembers({members, labels}: SpeciesGroupMembersProps) {
    if (members.length === 0) return null;
    return (
        <section>
            <h3 className="part-title-sm">{labels.title}</h3>
            <p className="part-intro">{labels.description}</p>
            <ul className="picks mt-4">
                {members.map((member) => {
                    const trialTitle = trialTitleBySlug.get(member.slug);
                    return (
                        <li key={member.slug}>
                            <Link href={`/animals/${member.slug}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element -- The drawing's own address, small and lazy. */}
                                <img src={speciesPictureSrc(member.slug)} alt="" width={64} height={64} loading="lazy" decoding="async" />
                                <div className="min-w-0">
                                    <h4>{member.name} <span className="font-normal text-ink-300">#{member.animalDexNumber}</span></h4>
                                    <p>{trialTitle ? labels.trial.replace("{title}", trialTitle) : labels.openPlay}</p>
                                </div>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
}
