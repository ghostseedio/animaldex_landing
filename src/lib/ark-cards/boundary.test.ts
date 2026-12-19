import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import SurfaceBoundary from "@/components/error-boundary";
import {decodeArkCard, newestStoredCard, storedArkCards, threadArkCards} from "@/lib/ark-cards/decode";
import {orderCopyLooksRight} from "@/components/ask-animaldex/use-ark-order";
import RouteError from "@/components/route-error";

// The hotfix (2026-12-18): a signed-in owner's Talk showed "Application error: a client-side exception has occurred", which
// replaces the whole page. The 3.6 surfaces are extras on top of a chat that works without them, so each one sits in a
// boundary, and what the device kept is checked before it is drawn.

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const fx = (name: string): any => JSON.parse(readFileSync(path.join(root, "src/lib/ark-cards/__fixtures__", `${name}.json`), "utf8"));

test("the boundary draws its children until one throws, then its fallback (nothing by default), and tries again on a new key", () => {
    // React draws error boundaries in the browser only; the contract is checked through the lifecycle React calls.
    assert.deepEqual(SurfaceBoundary.getDerivedStateFromError(), {failed: true});

    const logged: unknown[][] = [];
    const told: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void logged.push(args);
    try {
        const boundary = new SurfaceBoundary({name: "ark-needs-strip", resetKey: "a", onError: (error) => told.push(error), children: "kept"});
        assert.equal(boundary.render(), "kept");
        boundary.state = {...boundary.state, ...SurfaceBoundary.getDerivedStateFromError()};
        boundary.componentDidCatch(new Error("boom"), {componentStack: "\n at Needs"});
        assert.equal(boundary.render(), null, "nothing draws in its place by default");
        assert.equal(told.length, 1);
        assert.match(String(logged[0]?.[0]), /\[ark-needs-strip\].*carries on/);

        const withFallback = new SurfaceBoundary({name: "x", fallback: "sorry", children: "kept"});
        withFallback.state = {failed: true, resetKey: undefined};
        assert.equal(withFallback.render(), "sorry");

        // A notice that throws must not fail the page a second time.
        const touchy = new SurfaceBoundary({name: "x", onError: () => {
            throw new Error("notice failed");
        }});
        assert.doesNotThrow(() => touchy.componentDidCatch(new Error("boom")));
    } finally {
        console.error = original;
    }

    // Another animal's chat (a new key) gives the part another go; the same key does not retry in a loop.
    assert.equal(SurfaceBoundary.getDerivedStateFromProps({name: "x", resetKey: "a"}, {failed: true, resetKey: "a"}), null);
    assert.deepEqual(SurfaceBoundary.getDerivedStateFromProps({name: "x", resetKey: "b"}, {failed: true, resetKey: "a"}), {failed: false, resetKey: "b"});
});

test("a healthy part draws through the boundary exactly as it did", () => {
    assert.equal(renderToStaticMarkup(createElement(SurfaceBoundary, {name: "x"}, createElement("p", null, "hello"))), "<p>hello</p>");
});

test("the surfaces are wrapped where the chat draws them", () => {
    const conversation = read("src/components/ask-animaldex/ask-conversation.tsx");
    // (The needs strip left the thread on 2026-12-19: its rows live only in the Ark drawer.)
    for (const name of ["ark-circle-band", "ark-return-stack", "ark-message-cards"]) {
        assert.ok(conversation.includes(`<SurfaceBoundary name="${name}"`), `${name} sits in a boundary`);
    }
    assert.match(read("src/components/ask-animaldex/animal-chat-blocks.tsx"), /<SurfaceBoundary name=\{`ark-card-\$\{card\.variant\}`\}[^>]*>\s*<Suspense/, "a card's lazy chunk is inside its boundary");
    const surface = read("src/components/ask-animaldex/ask-animaldex-surface.tsx");
    assert.match(surface, /SurfaceBoundary name="ark-talk-host" onError=\{\(\) => closeArkTalk\(\)\}/);
    assert.match(surface, /SurfaceBoundary name="ask-drawer" onError=\{\(\) => close\(\)\}/);
    assert.match(read("src/app/[locale]/talk/talk-shell.tsx"), /SurfaceBoundary name="talk-sidebar"/);
});

test("the pages that can fail have an error screen of their own, in place of the framework's", () => {
    for (const file of ["src/app/[locale]/error.tsx", "src/app/[locale]/talk/error.tsx"]) {
        const source = read(file);
        assert.ok(source.startsWith('"use client";'), `${file} is a client component`);
        assert.match(source, /RouteError/);
    }
});

test("the error screen says what happened, offers another go and a way out, in both languages", () => {
    const html = (locale: string) => {
        // `useParams` needs the router; the words are what is checked, so the component is drawn with the locale's words directly.
        const source = read("src/components/route-error.tsx");
        const block = source.match(new RegExp(`${locale}: \\{([^}]*)\\}`))?.[1] ?? "";
        return block;
    };
    for (const locale of ["en", "id"]) {
        const words = html(locale);
        for (const key of ["title", "body", "again", "home"]) assert.match(words, new RegExp(`${key}: "[^"]{3,}"`), `${locale} has ${key}`);
    }
    assert.equal(typeof RouteError, "function");
});

test("a card that cannot be read is no card, whatever the payload", () => {
    for (const odd of [undefined, null, 0, "x", [], {variant: {}}, {variant: "order", animal: 1, order: [], state: {}}, {variant: "circle", bands: {entries: 1}}, {variant: "needs", items: "none"}, {variant: "return_stack", items: [null, 1], last: 5}]) {
        assert.equal(decodeArkCard(odd), null);
    }
    assert.deepEqual(storedArkCards({length: 3}), []);
    assert.deepEqual(threadArkCards("not a list"), []);
    assert.equal(newestStoredCard([{arkCards: "x" as unknown as unknown[]}, null as unknown as {arkCards?: unknown[]}], "needs"), null);
});

test("a copy of an order kept on the device draws only if it has an order card's shape", () => {
    const card = decodeArkCard(fx("order_done_replay_ready"));
    assert.ok(card && card.variant === "order");
    const id = card.order.orderId;
    assert.equal(orderCopyLooksRight(card, id), true, "the decoded card this build keeps");
    assert.equal(orderCopyLooksRight(JSON.parse(JSON.stringify(card)), id), true, "after a round trip through storage");
    assert.equal(orderCopyLooksRight(card, "another-order"), false);
    assert.equal(orderCopyLooksRight(fx("order_done_replay_ready"), id), false, "the server's own spelling is not this build's copy");
    for (const broken of [null, 0, "x", [], {}, {...card, order: null}, {...card, animal: null}, {...card, actions: null}, {...card, track: "x"}, {...card, result: {outcome: "done"}}, {...card, state: "result", result: null}, {...card, seq: "1"}]) {
        assert.equal(orderCopyLooksRight(broken, id), false);
    }
});
