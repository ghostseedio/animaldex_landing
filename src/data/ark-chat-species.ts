import "server-only";
import chatEntries from "@/data/ark-chat-entries.json";
import chatNames from "@/data/ark-chat-names.json";
import {getCatalogSpeciesById, getResolvedSpeciesBySlug} from "@/data/database-species-pages";
import type {SpeciesEntry} from "@/data/species";
import type {TalkResolution} from "@/lib/ask-animaldex/talk-resolve";

/**
 * The Ark's animals that the website does not find by the name it is asked for: the name of a 3D model that is no page
 * name ("cow"), and an animal with a catalogue entry and no page (the breeds). Both tables are written by
 * `scripts/refreshArkChatNames.mts`. Any other name is answered here without a read, so an address somebody makes up
 * costs the database nothing.
 */
const NAMES = new Map<string, string>(Object.entries(chatNames.names));
const ENTRIES = new Map<string, string[]>(Object.entries(chatEntries.entries));

/** The animal such a chat answers as: its page, or its catalogue entry by species id. */
export async function getArkChatSpecies(slug: string): Promise<SpeciesEntry | null> {
    const name = NAMES.get(slug) ?? slug;
    const entry = ENTRIES.get(name);
    if (entry) return getCatalogSpeciesById(entry[0]);
    return name === slug ? null : getResolvedSpeciesBySlug(name);
}

/** What `/talk/<slug>` does with such a name: it forwards to the animal's own, or opens the chat of one without a page. */
export function resolveArkTalkSlug(slug: string): TalkResolution {
    const name = NAMES.get(slug);
    if (name) return {kind: "redirect", slug: name};
    const entry = ENTRIES.get(slug);
    return entry ? {kind: "species", slug, name: entry[1]} : {kind: "none"};
}
