/**
 * Owner 12-04: the Ark card's "Practise the {animal}'s Power" nudge for its owner, shown only while ARK-FOOD's step_skill
 * is on (the life read's `step_skill`, sent then and only to the owner: `ark-step-skill-read.ts`), with "Practised:
 * sharper" once it has practice and a button to its chat. Never "survival" (ARK-FOOD measured none).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkCardPractise from "@/app/[locale]/(composited)/ark/ark-card-practise";
import {decodeArkLife, type ArkStepSkill} from "./ark-life";
import en from "@/data/locales/en.json";

(globalThis as {React?: typeof React}).React = React;
const Link = (({href, children, className}: {href: string; children: React.ReactNode; className?: string}) => createElement("a", {href, className}, children)) as never;
const words = (en as unknown as {ark: {life: {practise: never}}}).ark.life.practise;

test("the nudge: nothing without the server's word; the line its kind's, practised, the chat", () => {
    const html = (stepSkill: ArkStepSkill | null) => renderToStaticMarkup(createElement(ArkCardPractise, {name: "Red Fox", stepSkill, words, href: "/talk/red-fox", link: Link}));
    assert.equal(html(null), "");
    const both = html({xp: 0, hunts: true, hunted: true});
    assert.match(both, /Practise the Red Fox&#x27;s lesson to make it a sharper hunter and harder to catch when you&#x27;re not steering it/);
    assert.doesNotMatch(both, /Practised:/);
    assert.match(both, /href="\/talk\/red-fox"/);
    assert.match(html({xp: 0, hunts: true, hunted: false}), /to make it a sharper hunter when/);
    assert.match(html({xp: 0, hunts: false, hunted: true}), /to make it harder to catch when/);
    assert.match(html({xp: 0, hunts: false, hunted: false}), /sharper hunter and harder to catch/);
    assert.match(html({xp: 2.4, hunts: true, hunted: true}), /Practised: sharper/);
    for (const k of ["line", "hunter", "prey", "boost"]) assert.doesNotMatch((words as Record<string, string>)[k], /surviv|%/i, k);
});

test("the life read's step_skill decodes (an object while the switch is on), else absent", () => {
    const base = {id: "a1", status: "present", origin: {kind: "arrived", at: "2026-11-01T00:00:00Z", brought_by: {label: "Voyager #7", named: false}}, generation: 0, milestones: {count: 0, latest_at: null}, died: null, story_public: null};
    const decoded = (extra: Record<string, unknown>) => decodeArkLife({...base, ...extra});
    assert.ok(decoded({}), "the fixture decodes");
    assert.deepEqual(decoded({step_skill: {xp: 3.2, hunts: true, hunted: false}})?.step_skill, {xp: 3.2, hunts: true, hunted: false});
    assert.deepEqual(decoded({step_skill: {xp: -3, hunts: "yes"}})?.step_skill, {xp: 0, hunts: false, hunted: false});
    assert.equal(decoded({})?.step_skill, null);
});

test("the server read: the owner's (descendants too), the switch's, never cached, no user id out", () => {
    const read = readFileSync("src/lib/ark-step-skill-read.ts", "utf8");
    const route = readFileSync("src/app/api/ark/life/[id]/route.ts", "utf8");
    assert.match(read, /^import "server-only";/);
    assert.match(read, /\.eq\("key", "step_skill"\)/);
    assert.match(read, /value === true \|\| value === "true"/);
    assert.match(read, /row\.owner_user_id === userId/);
    assert.match(read, /row\.origin === "born" && Array\.isArray\(row\.bringer_ids\) && row\.bringer_ids\.includes\(userId\)/);
    // What leaves: a number and two booleans.
    assert.match(read, /return \{\n\s+xp: [^\n]+,\n\s+hunts: [^\n]+,\n\s+hunted: [^\n]+\n\s+\};/);
    assert.match(route, /"Cache-Control": stepSkill \? OWN : CACHED/);
    assert.match(route, /const OWN = "private, no-store";/);
});
