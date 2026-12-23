/** FIRST-MINUTES, development only: the first meeting's stage alone, for its stills and films (`meet-shot.mjs`). */
import {mountLiteStage} from "@/ark-scene/lite/arrival-stage";
import type {ArkAnimal} from "@/ark-scene/types";

const ask = JSON.parse(decodeURIComponent(location.hash.slice(1))) as {animal: ArkAnimal; place: string | null; horizon?: number; heading?: number; covered: number; modelBase: string};
(window as unknown as {__state: string}).__state = "wait";
mountLiteStage({
    animal: ask.animal,
    name: ask.animal.name,
    modelBase: ask.modelBase,
    reducedMotion: false,
    covered: () => ask.covered,
    visible: () => true,
    busy: () => false,
    open: (stage) => document.body.prepend(stage),
    told: (state) => ((window as unknown as {__state: string}).__state = state),
    meet: {place: ask.place, horizon: ask.horizon, heading: ask.heading}
});
