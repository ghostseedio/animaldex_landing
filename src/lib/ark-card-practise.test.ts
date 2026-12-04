/**
 * Owner 12-04: the Ark card's "Practise the {animal}'s Power" nudge for its owner, shown only once ARK-FOOD's step_skill
 * is on (the life read's `step_skill`, sent then and only to the owner), with the current boost and a button to its chat.
 */
import assert from "node:assert/strict";
import test from "node:test";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import ArkCardPractise from "@/app/[locale]/(composited)/ark/ark-card-practise";
import {decodeArkLife} from "./ark-life";

(globalThis as {React?: typeof React}).React = React;
const Link = (({href, children, className}: {href: string; children: React.ReactNode; className?: string}) => createElement("a", {href, className}, children)) as never;

test("the nudge: nothing without the server's word; the line, its boost and the chat", () => {
    const html = (stepSkill: {boost_pct: number | null} | null) => renderToStaticMarkup(createElement(ArkCardPractise, {name: "Red Fox", stepSkill, href: "/talk/red-fox", link: Link}));
    assert.equal(html(null), "");
    const none = html({boost_pct: null});
    assert.match(none, /Practise the Red Fox&#x27;s Power to improve its survival when you&#x27;re not controlling it/);
    assert.doesNotMatch(none, /Practised:/);
    assert.match(none, /href="\/talk\/red-fox"/);
    assert.match(html({boost_pct: 12.5}), /Practised: \+12.5% skill/);
});

test("the life read's step_skill decodes (an object while the switch is on), else absent", () => {
    const base = {id: "a1", status: "present", origin: {kind: "arrived", at: "2026-11-01T00:00:00Z", brought_by: {label: "Voyager #7", named: false}}, generation: 0, milestones: {count: 0, latest_at: null}, died: null, story_public: null};
    const decoded = (extra: Record<string, unknown>) => decodeArkLife({...base, ...extra});
    assert.ok(decoded({}), "the fixture decodes");
    assert.deepEqual(decoded({step_skill: {boost_pct: 8}})?.step_skill, {boost_pct: 8});
    assert.deepEqual(decoded({step_skill: {boost_pct: -3}})?.step_skill, {boost_pct: null});
    assert.equal(decoded({})?.step_skill, null);
});
