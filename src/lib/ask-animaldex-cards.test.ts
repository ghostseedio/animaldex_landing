import assert from "node:assert/strict";
import {test} from "node:test";
import {decodeAnimalCase} from "@/lib/animal-cases";
import {
    buildCardDeck, cardSlug, CARD_WORDS, quizAsAsked, quizCheck, fitWords, LABEL_MAX, nextSteps, NOT_ADVICE, showableLines, shownCardLines, takeShowMarker, type CardFacts
} from "@/lib/ask-animaldex/cards";
import {PAGE_SUMMARY_LINES, pageSummaryLines} from "@/lib/ask-animaldex/lesson-page";
import {createAskMessage, loadAskThreads, saveAskThreads} from "@/lib/ask-animaldex/thread";

const animalCase = decodeAnimalCase({
    slug: "mallard", animal_name: "mallard", word: "Lookout", sentence: "Rest, but watch the open side.",
    opening: "Why is one eye open?", strongest_clues: [{clue: "h1", text: "The end birds watched outward."}],
    does_not_fit: ["The bird may only look after itself."],
    sections: {
        behavior: {blocks: [{id: "h1", clue: "The end seat", label: "Fact", text: "The birds at the ends kept one eye open.", sources: ["s1"]}]},
        names: {blocks: [{id: "n1", clue: "The wild male", label: "Fact", text: "Mallard comes from an old word for a drake."}]},
        coincidences: {entries: [{clue: "A duck in our head", rating: "Reach", text: "A shape proves nothing.", sources: []}]},
        ideas: {entries: [{name: "The unguarded side", sentence: "Face it.", verdict: "won", outcome: "It was measured."}]}
    },
    sources: {s1: {title: "A study", url: "https://example.org/study", short: "Study"}}
})!;

const facts: CardFacts = {
    name: "Mallard", lesson: "Keep watch on the side nobody guards.", case: animalCase, pageHref: "/animal-powers/mallard",
    areas: [
        {domain: "Money & Finance", entries: [{equivalent: "Insurance", reasoning: "Pay for the one large loss."}]},
        {domain: "Sport & Athletics", entries: [{equivalent: "The goalkeeper", reasoning: "Keep watch on the side nobody guards."}]},
        {domain: "Music", entries: [{equivalent: "A drone", reasoning: "One low note stays on."}]}
    ],
    trial: {title: "Three ripples", text: ["Let three small things pass."], minutes: 5},
    guide: [["Eats", "Seeds and snails."], ["Sleep", null]],
    stats: [["Speed", 60]],
    subtitle: {title: "The Dapper Diver", story: "It tips up to feed."},
    quiz: [{prompt: "Which eye?", choices: ["In", "Out"]}]
};
const deck = buildCardDeck(facts);
const kinds = (cards: {kind: string}[]) => cards.map((card) => card.kind);

test("the first answer offers the best-fitting area, a coincidence and the Trial", () => {
    const {buttons, more} = nextSteps(deck, []);
    assert.deepEqual(kinds(buttons), ["area", "coincidence", "trial"]);
    assert.equal(buttons[0].label, "The lesson in sport");
    const left = more.flatMap(([, cards]) => cards);
    assert.equal(left.length, deck.cards.length - 3);
    assert.ok(deck.cards.every((card) => card.label.length <= LABEL_MAX && card.label.split(" ").length <= 5), "short labels");
});

test("later only unseen ones of different kinds, and by the third card one is the Trial", () => {
    const seen = ["area:sport-athletics", "coincidence:0"];
    const {buttons} = nextSteps(deck, seen);
    assert.equal(buttons.length, 3);
    assert.equal(new Set(kinds(buttons)).size, 3);
    assert.ok(buttons.every((card) => !seen.includes(card.id)));
    assert.ok(kinds(buttons).includes("trial"));
    assert.ok(!kinds(nextSteps(deck, ["trial", "coincidence:0"]).buttons).includes("trial"));
});

test("a topic they named comes first", () => {
    assert.equal(nextSteps(deck, [], "how do I save money?").buttons[0].label, "The lesson in money");
    assert.equal(nextSteps(deck, ["coincidence:0", "found"], "I love music").buttons[0].label, "The lesson in music");
});

test("More lists the areas of life in one order, the best known first", () => {
    const areas = (lesson: string) => nextSteps(buildCardDeck({...facts, lesson}), ["coincidence:0"]).more
        .find(([title]) => title === "In other areas of life")![1].map((card) => card.area);
    const left = areas("Keep watch on the side nobody guards.");
    assert.deepEqual(left, ["Money & Finance", "Music"].filter((area) => left.includes(area)));
});

test("no data, no card; a finance card says it is no advice; stats never name the lesson", () => {
    const bare = buildCardDeck({...facts, case: null, areas: [], trial: null, guide: [], stats: [], subtitle: null, quiz: []});
    assert.deepEqual(bare, {cards: [], sections: {}});
    assert.equal(deck.cards.find((card) => card.area === "Money & Finance")!.note, NOT_ADVICE);
    assert.deepEqual(deck.cards.find((card) => card.kind === "stats")!.text, ["Speed: 60"]);
    assert.ok(deck.cards.every((card) => card.text.join(" ").split(/\s+/).length <= CARD_WORDS + 5), "short cards");
    assert.equal(fitWords(["One two three. Four five six."], 4).join(" "), "One two three.");
});

test("the section marker is taken out, also while it is still arriving, and only a listed section is shown", () => {
    assert.deepEqual(takeShowMarker("The end seat matters.\n\n[[show:h1]]"), {text: "The end seat matters.", show: "h1"});
    assert.deepEqual(takeShowMarker("A.\n[[show:zz]]\nB.\n[[show:h1]]"), {text: "A.\n\nB.", show: "zz"});
    for (const part of ["A.\n[", "A.\n[[", "A.\n[[sho", "A.\n[[show:h"]) assert.equal(takeShowMarker(part).text.includes("["), false, part);
    assert.equal(takeShowMarker("See [the page].").text, "See [the page].");
    assert.equal(deck.sections.h1.title, "The end seat");
    assert.equal(deck.sections.h1.pageHref, "/animal-powers/mallard#clue-h1");
    assert.equal(deck.sections.zz, undefined);
    assert.ok(showableLines(animalCase).includes("h1 | The end seat"));
    assert.deepEqual(showableLines(null), []);
});

test("a later question tells the model which cards they opened", () => {
    assert.deepEqual(shownCardLines(deck, []), []);
    assert.match(shownCardLines(deck, ["trial", "unknown"]).join("\n"), /Three ripples/);
});

test("the summary ends with a question that leads to the first button", () => {
    const lines = pageSummaryLines("The lesson in money").join("\n");
    assert.match(lines, /tap the button "The lesson in money"/);
    assert.doesNotMatch(lines, /no question at the end/);
    assert.equal(pageSummaryLines(null), PAGE_SUMMARY_LINES);
    // (The example is the button's own: one fixed example was copied word for word, whatever the button said.)
    for (const [button, question] of [
        ["The lesson in money", "Want to see this lesson in money?"], ["How we found the lesson", "Want to know how we found it?"],
        ["What speaks against it", "Want to hear what speaks against it?"], ["Want to try it yourself?", "Want to try it yourself?"],
        ["A duck in our own head", "Want to hear about \"A duck in our own head\"?"]
    ]) {
        const own = pageSummaryLines(button).join("\n");
        assert.ok(own.includes(`like: "${question}"`), button);
        assert.equal(/in business/.test(own), false, button);
    }
});

test("the animal knows what stands on a card they have opened, whatever it does not know of human things", () => {
    const lines = shownCardLines(deck, [deck.cards[0].id]).join("\n");
    assert.match(lines, /What stands on these cards, you know\./);
    assert.match(lines, /goes before every rule about human things/);
    assert.match(lines, /show another section only if it answers what they asked/);
    assert.deepEqual(shownCardLines(deck, []), [], "nothing opened, nothing said");
});

test("a card stays in the thread when the chat is opened again, with no words of its own", () => {
    const kept = new Map<string, string>();
    const storage = {getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key)};
    saveAskThreads(storage, {"species:mallard": [createAskMessage("assistant", "", {card: deck.cards[0]}), createAskMessage("assistant", "See.", {show: "h1"})]});
    const [card, reply] = loadAskThreads(storage)["species:mallard"];
    assert.equal(card.card?.id, deck.cards[0].id);
    assert.equal(card.text, "");
    assert.equal(reply.show, "h1");
});

test("the endpoint takes an animal's address only, sends the quiz without answers and says of one choice if it is right", () => {
    assert.equal(cardSlug(" Mallard "), "mallard");
    for (const bad of ["../etc", "a b", "", null, 3]) assert.equal(cardSlug(bad), "", String(bad));
    const questions = [{prompt: "Which eye?", choices: ["In", "Out"], answer: 1, explain: "Outward."}];
    assert.deepEqual(quizAsAsked(questions), [{prompt: "Which eye?", choices: ["In", "Out"]}]);
    assert.deepEqual(quizCheck(questions, 0, 1), {correct: true, explain: "Outward."});
    assert.deepEqual(quizCheck(questions, 0, 0), {correct: false});
    assert.equal(quizCheck(questions, 1, 0), null);
    assert.equal(quizCheck(questions, "0", 0), null);
});
