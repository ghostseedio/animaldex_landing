import names from "@/data/ark-chat-names.json";
import taken from "@/data/ark-chat-taken.json";

const CHAT_NAMES = new Map<string, string>([...Object.entries(names.names), ...Object.entries(taken)]);

/**
 * The name an Ark animal's chat opens under (`/talk/<name>`, thread `species:<name>`). The Ark has the name of its 3D
 * model, and for about 150 kinds that is not the animal's page name: the cow's page is `domestic-cattle`. Every other
 * name comes back as it is, and so do the names under which a chat has always opened: their threads stay.
 * Both tables are written by `scripts/refreshArkChatNames.mts`.
 */
export function arkChatName(model: string): string {
    return CHAT_NAMES.get(model) ?? model;
}
