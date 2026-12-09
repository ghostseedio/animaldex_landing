import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {DISCOVER_VIDEO_EVERY, DISCOVER_VIDEO_FIRST, discoverVideosReachable, placeDiscoverVideos, planDiscoverVideoSlots} from "./discover-feed-videos";

type Slot = {kind: string; id: string};
const posts = (n: number): Slot[] => Array.from({length: n}, (_, i) => ({kind: "post", id: `p${i + 1}`}));
const video = (id: string): Slot => ({kind: "video", id});

test("R10: videos go after 3 posts, then every 5", () => {
    assert.equal(DISCOVER_VIDEO_FIRST, 3);
    assert.equal(DISCOVER_VIDEO_EVERY, 5);
    assert.deepEqual(planDiscoverVideoSlots(3, []), [3, 8, 13]);
    assert.deepEqual(planDiscoverVideoSlots(0, []), []);
});

test("R10: a video keeps clear of the poll and the Ark moments", () => {
    // A moment after post 4: the first video moves from 3 to 6, the rest follow from there.
    assert.deepEqual(planDiscoverVideoSlots(2, [4]), [6, 11]);
    // A moment after post 3 (the same slot) and one after 12.
    assert.deepEqual(planDiscoverVideoSlots(3, [3, 12]), [5, 10, 15]);
});

test("R10: placed after N posts, after the injected items already there, dropped beyond the loaded posts", () => {
    const slots: Slot[] = [...posts(4), {kind: "moment", id: "m"}, ...posts(6).map((p, i) => ({...p, id: `q${i}`}))];
    const placed = placeDiscoverVideos<Slot, string>(slots, ["a", "b", "c"], [4], video);
    // First video after post 6 (clear of the moment after post 4), second after post 11? only 10 posts loaded: left out.
    assert.deepEqual(placed.map((s) => s.id), ["p1", "p2", "p3", "p4", "m", "q0", "q1", "a", "q2", "q3", "q4", "q5"]);
    const plain = placeDiscoverVideos<Slot, string>(posts(9), ["a", "b"], [], video);
    assert.deepEqual(plain.map((s) => s.id), ["p1", "p2", "p3", "a", "p4", "p5", "p6", "p7", "p8", "b", "p9"]);
    // Debates are not posts: they do not count, and a video does not jump over them.
    const withDebate: Slot[] = [{kind: "debate", id: "d"}, ...posts(3)];
    assert.deepEqual(placeDiscoverVideos<Slot, string>(withDebate, ["a"], [], video).map((s) => s.id), ["d", "p1", "p2", "p3", "a"]);
    assert.deepEqual(placeDiscoverVideos<Slot, string>([], ["a"], [], video), []);
    assert.deepEqual(placeDiscoverVideos<Slot, string>(posts(2), [], [], video).map((s) => s.id), ["p1", "p2"]);
});

test("R10: the next page of videos is asked for when the loaded posts reach past the loaded videos", () => {
    assert.equal(discoverVideosReachable(2, [], 0), 0);
    assert.equal(discoverVideosReachable(3, [], 0), 1);
    assert.equal(discoverVideosReachable(20, [], 2), 3);
    assert.equal(discoverVideosReachable(7, [], 2), 1);
});

test("R10: Discover has no videos toggle; the videos play in the feed with the same player", () => {
    const home = readFileSync("src/app/[locale]/(authenticated)/app/discover-home.tsx", "utf8");
    assert.doesNotMatch(home, /LessonVideosButton|showsLessonVideos|<LessonVideoFeed/);
    assert.match(home, /placeDiscoverVideos/);
    assert.match(home, /DiscoverLessonVideoCard/);
    const feed = readFileSync("src/app/[locale]/(authenticated)/app/lesson-video-feed.tsx", "utf8");
    assert.match(feed, /export function DiscoverLessonVideoCard/);
    assert.match(feed, /<LessonVideoPlayer/);
});

test("R11: Discover's cards keep their words and buttons inside the HUD-safe area, from the shared variables", () => {
    const cards = readFileSync("src/app/[locale]/(authenticated)/app/discover-timeline-cards.tsx", "utf8");
    const moment = readFileSync("src/components/ark-moments/ark-moment-post.tsx", "utf8");
    for (const source of [cards, moment]) {
        assert.match(source, /var\(--app-hud-top/);
        assert.match(source, /var\(--app-tabbar-h/);
        // No more hand-counted top bar heights.
        assert.doesNotMatch(source, /pt-\[calc\((?:4\.125|3\.75|4\.75)rem\+env\(safe-area-inset-top/);
    }
    const chrome = readFileSync("src/app/[locale]/(authenticated)/app/_components/app-shell-chrome.tsx", "utf8");
    assert.match(chrome, /--app-tabbar-h/);
    assert.match(chrome, /--app-hud-top/);
});
