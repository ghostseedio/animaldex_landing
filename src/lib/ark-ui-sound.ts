/**
 * UI CLICK SOUNDS, the call (`ark-ui-sounds.ts` makes them): tiny on purpose, for the page's first JavaScript. A button
 * calls `uiSound("tap")`; the Ark scene's sound plays it if it is on, else nothing happens.
 *
 * The players live on `globalThis` (one set per page), not in this module: the scene and the page's UI are separate
 * bundles in the apps' web views (`public/ark/ark-scene.js`, `ark-ui.js`) and a module-level set would be two.
 */

export type UiSoundName = "tap" | "toggleOn" | "toggleOff" | "open" | "close" | "denied" | "success" | "steerStart" | "steerStop";
type Player = (name: UiSoundName) => boolean;

const players = (): Set<Player> => ((globalThis as {__arkUiSound?: Set<Player>}).__arkUiSound ??= new Set());

/** An Ark scene adds its sound's player while mounted (the wild island and the town each); the returned function takes it away. */
export function addUiSoundPlayer(play: Player): () => void {
    players().add(play);
    return () => {
        players().delete(play);
    };
}

/** Plays a UI sound on the first Ark scene whose sound is on (true), else nothing (false). Safe anywhere, any time. */
export function uiSound(name: UiSoundName): boolean {
    for (const play of Array.from(players())) {
        try {
            if (play(name)) return true;
        } catch {
            // (A scene going away: the next one, or nothing.)
        }
    }
    return false;
}
