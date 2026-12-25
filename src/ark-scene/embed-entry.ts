/**
 * The standalone bundle's entry (`scripts/build-ark-bundle.mjs` →
 * `public/ark/ark-scene.js`): the scene on `window.AnimalDexArk`, for
 * `public/ark/embed.html` and the 3.3 apps' WebView.
 *
 * `mountArkLiveHud`: the live log and the population bars (`?hud=1`).
 * `arkFoundersOf` / `decodeArkFounders`: the named founders and shared stories
 * beside the snapshot (the same answer's), for the host's cards ("@handle").
 * `ArkLiveFixtureFeed`: development's live feed, only in a development build
 * (`node scripts/build-ark-bundle.mjs --dev`); undefined in production.
 * `arkLoad…`: the loading screen's steps, stage and bar (`src/lib/ark-loading.ts`), for the embed's own screen and
 * its `ark:progress` messages.
 */

import {decodeArkSnapshot, mountArk} from "@/ark-scene";
import {prepareArk} from "@/ark-scene/runtime/prebuild";
import {mountArkLiveHud} from "@/ark-scene/live";
import {ArkLiveFixtureFeed} from "@/lib/ark-live-fixture";
import {arkFoundersOf, decodeArkFounders} from "@/lib/ark-founders";
import {fetchArkHunting} from "@/lib/ark-hunting";
import {arkExtinctForHost, fetchArkExtinct} from "@/lib/ark-extinct";
import {inViewForHost} from "@/lib/ark-aware-view"; // ARK-AWARE: the animals in view, for the apps' chat requests
import {arkSyncMeals, mountArkHuntMarker} from "@/ark-scene/live-hunt-feed";
import {mountArchipelago} from "@/ark-scene/islands/archipelago";
import {arkSeeIt} from "@/ark-scene/see-it"; // See it in the Ark
import {arkArrivalSceneOn} from "@/ark-scene/arrival-flag";
import {arkOpeningIsland, arkTwoIslands} from "@/lib/ark-islands";
import {mergeArkIslandsRouting} from "@/lib/ark-islands-local";
import {arkDayForHost, arkStatusForHost} from "@/lib/ark-animal-status";
import {arkSelectionExtras} from "@/lib/ark-selection-extras";
import {arkReloadForRestoredContext} from "@/lib/ark-context-restore";
import {arkRankedSpecies} from "@/lib/ark-population-change";
import {ARK_LITE_OFFER_MS, ARK_VIEW_KEY, arkChooseView, arkIsPhone, arkLiteWords} from "@/lib/ark-lite";
import {ARK_3D_OK_KEY, arkComputerLink, arkNeeds3dWarning} from "@/lib/ark-lite-warning";
import {mountArkLite} from "@/ark-scene/lite/lite-view";
import {ARK_POSTER_BLURRED} from "@/lib/ark-poster";
import {ARK_PLACEHOLDER_ICON} from "@/ark-scene/placeholder-icon";
import {arkCpuScore} from "@/ark-scene/runtime/pace";
import {sameArkPush, sameJsonSliced} from "@/ark-scene/runtime/same";
import {ARK_LOAD_START, ARK_LOST_CONTEXT_WAIT_MS, arkAgoText, arkFailedMessage, arkAnimalsHeld, arkAnimalsShare, arkLoadAnimals, arkLoadProgress, arkLoadStage, arkLoadStep, arkLoadWorking, arkNewestArrival, arkProgressMessage, arkWhenSettled, markArkLoad} from "@/lib/ark-loading";

declare global {
    interface Window {
        AnimalDexArk?: {
            mountArk: typeof mountArk;
            decodeArkSnapshot: typeof decodeArkSnapshot;
            prepareArk: typeof prepareArk;
            mountArkLiveHud: typeof mountArkLiveHud;
            arkFoundersOf: typeof arkFoundersOf;
            decodeArkFounders: typeof decodeArkFounders;
            /** Encounter hunting's read (`/api/ark/hunting`), for the embed's refresh; null under the pool. */
            fetchArkHunting: typeof fetchArkHunting;
            /** Lost from the Ark (`/api/ark/extinct`), and its shape for the host (`ark:extinct`; docs/ark/EXTINCT-CONTRACT.md). */
            fetchArkExtinct: typeof fetchArkExtinct;
            arkExtinctForHost: typeof arkExtinctForHost;
            /** ARK-AWARE: the animals on screen for the host's `{type:"ark:in-view?"}` (`src/lib/ark-aware-view.ts`). */
            inViewForHost: typeof inViewForHost;
            /** Realistic kills: the read's live meals to the scene, and the marker chip drawn in the page. */
            arkSyncMeals: typeof arkSyncMeals;
            mountArkHuntMarker: typeof mountArkHuntMarker;
            ArkLiveFixtureFeed?: typeof ArkLiveFixtureFeed;
            /**
             * Part C (decisions 141-154): the one world with the town across the strait, the town built off the first frame,
             * flights between the islands; with one island it is `mountArk` exactly as before.
             */
            mountArchipelago: typeof mountArchipelago;
            /** See it in the Ark: `ark:select`'s `follow` and `arrival` (the capture's button; `src/ark-scene/see-it.ts`). */
            arkSeeIt: typeof arkSeeIt;
            arkArrivalSceneOn: typeof arkArrivalSceneOn;
            /** Two islands in this read (the server's switch); the island to open on (decision 26). */
            arkTwoIslands: typeof arkTwoIslands;
            arkOpeningIsland: typeof arkOpeningIsland;
            /** Development only: T1's routing merged into a local snapshot by id (`?islands=`); undefined in production. */
            mergeArkIslandsRouting?: typeof mergeArkIslandsRouting;
            /** Decision 240: an animal's status for the host (`ark:selected`, `ark:status`), its lines in the app's language. */
            arkStatusForHost: typeof arkStatusForHost;
            /** The box over the selected animal's bars: "Brought by @handle" and its Talk link (docs/ark/CAPTURE-MEDIA-CONTRACT.md). */
            arkSelectionExtras: typeof arkSelectionExtras;
            /** Lane ark-its-day: an animal's day for the host (`ark:day`), its words in the app's language. */
            arkDayForHost: typeof arkDayForHost;
            /** A lost WebGL context, back: the page reloads (`src/lib/ark-context-restore.ts`), twice at most in three minutes. */
            arkReloadForRestoredContext: typeof arkReloadForRestoredContext;
            /** The Ark could not be built (a Galaxy A02s, 2026-11-15): the host's `ark:failed`, the wait for a lost context, who is aboard as a list. */
            arkFailedMessage: typeof arkFailedMessage;
            ARK_LOST_CONTEXT_WAIT_MS: typeof ARK_LOST_CONTEXT_WAIT_MS;
            arkRankedSpecies: typeof arkRankedSpecies;
            /** Ark Lite (decision 358): the page, who gets it, its words, the offer's wait, the reader's choice's key, the CPU score. */
            mountArkLite: typeof mountArkLite;
            arkChooseView: typeof arkChooseView;
            arkLiteWords: typeof arkLiteWords;
            ARK_LITE_OFFER_MS: typeof ARK_LITE_OFFER_MS;
            ARK_VIEW_KEY: typeof ARK_VIEW_KEY;
            /** The phone rule (D2): a phone, the 3D warning, "Open anyway" remembered, the link for my computer. */
            arkIsPhone: typeof arkIsPhone;
            arkNeeds3dWarning: typeof arkNeeds3dWarning;
            ARK_3D_OK_KEY: typeof ARK_3D_OK_KEY;
            arkComputerLink: typeof arkComputerLink;
            arkCpuScore: typeof arkCpuScore;
            ARK_POSTER_BLURRED: typeof ARK_POSTER_BLURRED;
            /** The neutral sign for a kind without a drawing. */
            ARK_PLACEHOLDER_ICON: typeof ARK_PLACEHOLDER_ICON;
            /** A host's push of an unchanged Ark (`ark:snapshot`): found out in slices, nothing decoded (`runtime/same.ts`). */
            sameArkPush: typeof sameArkPush;
            sameJsonSliced: typeof sameJsonSliced;
            /** The loading screen (`src/lib/ark-loading.ts`). */
            ARK_LOAD_START: typeof ARK_LOAD_START;
            arkLoadStep: typeof arkLoadStep;
            arkLoadAnimals: typeof arkLoadAnimals;
            arkLoadStage: typeof arkLoadStage;
            arkLoadProgress: typeof arkLoadProgress;
            arkLoadWorking: typeof arkLoadWorking;
            arkAnimalsShare: typeof arkAnimalsShare;
            arkAnimalsHeld: typeof arkAnimalsHeld;
            arkNewestArrival: typeof arkNewestArrival;
            arkAgoText: typeof arkAgoText;
            arkProgressMessage: typeof arkProgressMessage;
            arkWhenSettled: typeof arkWhenSettled;
            markArkLoad: typeof markArkLoad;
            /**
             * Order replays (lane R2, `public/ark/replay.html`): the scene's pieces a replay file is played with (the file's
             * reader, the clock's pin, a live page's order puppet), loaded only when a replay page asks.
             */
            replayKit: () => Promise<import("@/ark-scene/replay-order/kit").ArkReplayKit>;
        };
    }
}

window.AnimalDexArk = {
    mountArk,
    decodeArkSnapshot,
    prepareArk,
    mountArkLiveHud,
    arkFoundersOf,
    decodeArkFounders,
    fetchArkHunting,
    fetchArkExtinct,
    arkExtinctForHost,
    inViewForHost,
    arkSyncMeals,
    mountArkHuntMarker,
    ArkLiveFixtureFeed: process.env.NODE_ENV !== "production" ? ArkLiveFixtureFeed : undefined,
    mountArchipelago,
    arkSeeIt,
    arkArrivalSceneOn,
    arkTwoIslands,
    arkOpeningIsland,
    mergeArkIslandsRouting: process.env.NODE_ENV !== "production" ? mergeArkIslandsRouting : undefined,
    arkStatusForHost,
    arkSelectionExtras,
    arkDayForHost,
    arkReloadForRestoredContext,
    arkFailedMessage,
    ARK_LOST_CONTEXT_WAIT_MS,
    arkRankedSpecies,
    mountArkLite,
    arkChooseView,
    arkLiteWords,
    ARK_LITE_OFFER_MS,
    ARK_VIEW_KEY,
    arkIsPhone,
    arkNeeds3dWarning,
    ARK_3D_OK_KEY,
    arkComputerLink,
    arkCpuScore,
    ARK_POSTER_BLURRED,
    ARK_PLACEHOLDER_ICON,
    sameArkPush,
    sameJsonSliced,
    ARK_LOAD_START,
    arkLoadStep,
    arkLoadAnimals,
    arkLoadStage,
    arkLoadProgress,
    arkLoadWorking,
    arkAnimalsShare,
    arkAnimalsHeld,
    arkNewestArrival,
    arkAgoText,
    arkProgressMessage,
    arkWhenSettled,
    markArkLoad,
    replayKit: () => import("@/ark-scene/replay-order/kit").then((kit) => kit.arkReplayKit)
};
