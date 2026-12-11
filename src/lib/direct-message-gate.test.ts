import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {isGuideRequiredError} from "@/lib/direct-message-gate";
import {DIRECT_MESSAGE_WORDS_EN, directMessageKnownErrors} from "@/lib/direct-message-words";
import {APP_GUIDES_WORDS_EN} from "@/lib/app-guides-words";
import {PROFILE_SHOP_LABEL_KEYS} from "@/app/[locale]/(composited)/u/[handle]/profile-shop-labels";

test("the insert's guide_required refusal is read in every form PostgREST returns", () => {
    assert.equal(isGuideRequiredError({code: "P0001", details: "guide_required", message: "Get one of their Wildlife Guides to message them."}), true);
    assert.equal(isGuideRequiredError({code: "P0001", message: "guide_required"}), true);
    assert.equal(isGuideRequiredError({message: "Get one of their Wildlife Guides to message them."}), true);
    assert.equal(isGuideRequiredError({code: "42501", message: "new row violates row-level security policy"}), false);
    assert.equal(isGuideRequiredError(null), false);
});

test("guide_required has its own words, and the gate words never say Power", () => {
    assert.equal(directMessageKnownErrors(DIRECT_MESSAGE_WORDS_EN).guide_required, "Get one of their Wildlife Guides to message them.");
    const gateWords = Object.entries(DIRECT_MESSAGE_WORDS_EN).filter(([key]) => key.startsWith("guideGate"));
    assert.ok(gateWords.length >= 4);
    for (const [, value] of gateWords) assert.doesNotMatch(value, /\bPower\b/);
});

test("purpose lines are in en.json and id.json for the guide pages and the profile shop", () => {
    for (const lang of ["en", "id"]) {
        const bundle = JSON.parse(readFileSync(`src/data/locales/${lang}.json`, "utf8"));
        for (const key of ["purposeLine", "purposeAuthorLine"] as const) {
            assert.ok(typeof bundle.appGuides[key] === "string" && bundle.appGuides[key].trim(), `${lang} appGuides.${key}`);
        }
        for (const key of ["purposeVisitor", "purposeAuthor"]) {
            assert.ok((PROFILE_SHOP_LABEL_KEYS as readonly string[]).includes(key));
            assert.ok(typeof bundle.profile.shop[key] === "string" && bundle.profile.shop[key].trim(), `${lang} profile.shop.${key}`);
        }
    }
    assert.equal(APP_GUIDES_WORDS_EN.purposeLine, "Learn exactly how they found and captured their animals — where, when and how.");
});
