import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {THREAD_AT_LATEST, threadPlace} from "@/lib/chat-to-latest";

test("the round arrow shows when the newest message is more than 72 px away, and goes when it is reached", () => {
    const box = (distance: number, scrollHeight = 2000) => ({scrollHeight, clientHeight: 600, scrollTop: scrollHeight - 600 - distance});
    const latest = threadPlace(THREAD_AT_LATEST, box(0));
    assert.equal(latest.shows, false);
    assert.equal(threadPlace(latest, box(72)).shows, false, "72 px is still its place");
    const up = threadPlace(latest, box(73));
    assert.deepEqual([up.shows, up.follows], [true, false]);
    // An answer being written makes the thread longer: it is left alone, the arrow stays.
    assert.deepEqual([threadPlace(up, {...box(73), scrollHeight: 2400}).shows, threadPlace(up, {...box(73), scrollHeight: 2400}).follows], [true, false]);
    // The tap: it stays on the way down, follows new words again, and goes at the newest message.
    const onTheWay = threadPlace({...up, follows: true}, box(73, 2010));
    assert.deepEqual([onTheWay.shows, onTheWay.follows], [true, true]);
    assert.equal(threadPlace(onTheWay, box(0, 2010)).shows, false);
    // A long new line coming into view under somebody who reads along shows no arrow.
    assert.deepEqual([threadPlace(latest, {...box(0), scrollHeight: 2300}).shows, threadPlace(latest, {...box(0), scrollHeight: 2300}).follows], [false, true]);
    // A thread that does not scroll has none.
    assert.equal(threadPlace(latest, {scrollHeight: 400, clientHeight: 600, scrollTop: 0}).shows, false);
    assert.match(readFileSync("src/components/ask-animaldex/to-latest-button.tsx", "utf8"), /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/, "the press moves nothing");
    // The same button in the chat and in both views of a gathering.
    for (const file of ["ask-animaldex/ask-conversation", "ark/ark-gathering-sheet", "ark/ark-gathering-live-view"]) {
        assert.match(readFileSync(`src/components/${file}.tsx`, "utf8"), /<ToLatestButton label=\{\w+\.latestMessages\}/, file);
    }
});
