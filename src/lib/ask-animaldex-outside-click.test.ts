import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {outsideClickCloses} from "@/lib/ask-animaldex/outside-click";

const click = {onSomethingElse: false, sheetOpen: false, unsentText: "", onCall: false, markedText: ""};

test("a click on the page beside the chat closes it", () => {
    assert.equal(outsideClickCloses(click), true);
    assert.equal(outsideClickCloses({...click, unsentText: "  \n"}), true);
});

test("a click in the chat, on a menu or on a button that opens it does not", () => {
    assert.equal(outsideClickCloses({...click, onSomethingElse: true}), false);
});

test("nothing is lost or cut off by a click beside the chat", () => {
    assert.equal(outsideClickCloses({...click, unsentText: "Do you really"}), false);
    assert.equal(outsideClickCloses({...click, onCall: true}), false);
    assert.equal(outsideClickCloses({...click, sheetOpen: true}), false);
    assert.equal(outsideClickCloses({...click, markedText: "half of the brain"}), false);
});

test("only the drawer listens: the Talk page is the chat itself", () => {
    const source = readFileSync("src/components/ask-animaldex/ask-conversation.tsx", "utf8");
    assert.match(source, /if \(onPage\) return;\s+const onClick = \(event: MouseEvent\)/);
});
