/**
 * The Roblox experience "AnimalDex Ark" (Ghostseed group) on the landing page: a slim "coming soon" band until the
 * experience is public, then a "Play on Roblox" button. The link is configuration, not code:
 *
 *   ROBLOX_EXPERIENCE_URL=https://www.roblox.com/games/<place id>/AnimalDex-Ark
 *
 * Empty (or not a roblox.com address) = "Coming soon" and no button. Set = "Play on Roblox". The page is daily ISR, so
 * after changing the value restart the app; the home page picks it up on its next render (or `revalidatePath("/")`).
 */
export const ROBLOX_GAME_NAME = "AnimalDex Ark";

const ROBLOX_HOSTS = new Set(["roblox.com", "www.roblox.com", "ro.blox.com"]);

/** The experience's public address when it is configured and is a Roblox https link; otherwise null. */
export function robloxExperienceUrl(raw: string | undefined = process.env.ROBLOX_EXPERIENCE_URL): string | null {
    const value = raw?.trim();
    if (!value) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || !ROBLOX_HOSTS.has(url.hostname.toLowerCase())) return null;
        return url.toString();
    } catch {
        return null;
    }
}
