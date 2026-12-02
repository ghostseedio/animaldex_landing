/**
 * Lane STRUGGLE (owner-approved 2026-12-03): a kind whose females are drawn with a model of their own: her own mesh, texture
 * and rig, published beside the kind's model under a slug of its own (the lioness: no mane, a slimmer build). Only the
 * drawing switches: everything else about the animal (its behaviour, its plan, its paces, its recipes, its log lines) is
 * still its kind's, read by the animal's own `model_slug`.
 *
 * Who is female is the engine's record (`sexLook`: the public read's `animal.sex`, else seeded from the id), so every viewer
 * draws the same animal the same way. Until the female model is in the model set (`listed`), she is drawn with the kind's
 * model, as before.
 */
import {sexLook} from "@/ark-scene/behaviour-recipes";

/** Kind -> its females' model slug. */
export const SEX_MODELS: Readonly<Record<string, string>> = {
    "african-lion": "african-lion-female"
};

const KIND_OF: ReadonlyMap<string, string> = new Map(Object.entries(SEX_MODELS).map(([kind, female]) => [female, kind]));

/** The model an animal is drawn with: her own when she is female, her kind has one and the model set lists it; else its kind's. */
export function drawnSlug(id: string, slug: string, listed: (slug: string) => boolean): string {
    const female = SEX_MODELS[slug];
    if (!female || !listed(female)) return slug;
    return sexLook(id, slug).sex === "female" ? female : slug;
}

/** The kind a model slug draws (a female model's kind; any other slug is its own): for the kind's look tables. */
export function kindOfModel(slug: string): string {
    return KIND_OF.get(slug) ?? slug;
}
