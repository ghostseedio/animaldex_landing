/**
 * `mouths-data.ts` in the embed's bundle (`scripts/build-ark-bundle.mjs`; the build copies the table beside it,
 * `public/ark/mouths.json`): read on the first meal drawn near.
 */
import {fetchOk, readUntilIn} from "@/ark-scene/model-files";

export function loadMouthTable(): Promise<unknown> {
    return readUntilIn("mouths", async () => (await fetchOk(`/ark/mouths.json?v=${process.env.ARK_MOUTHS_V ?? ""}`)).json());
}
