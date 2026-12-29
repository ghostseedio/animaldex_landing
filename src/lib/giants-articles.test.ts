import assert from "node:assert/strict";
import {existsSync} from "node:fs";
import path from "node:path";
import {test} from "node:test";
import {petrifiedGiantsPost} from "@/data/blog/petrified-giants";
import {petrifiedGiantPlaces} from "@/data/blog/petrified-giants-places";
import type {BlogPost} from "@/data/blog/types";
import {fossilSitesPost} from "@/data/blog/fossil-sites-to-visit";
import {rockAndBloodPost} from "@/data/blog/was-all-rock-once-alive";
import {mapMarkers, markerLabel, numberSpots, toAnchorId, worldPoint, WORLD_HEIGHT, WORLD_WIDTH, type ArticleBlock, type MapPlace} from "@/lib/article-blocks";
import {answerProblems, photoProblems, tableProblems, videoProblems} from "@/lib/sourced-content";

const isThere = (src: string) => existsSync(path.join(process.cwd(), "public", src));
const posts: BlogPost[] = [petrifiedGiantsPost, rockAndBloodPost, fossilSitesPost];
const blocksOf = (post: BlogPost): ArticleBlock[] => post.sections.flatMap((section) => section.blocks ?? []);

test("every table, short answer, photo and film in the articles can be shown and proven", () => {
    for (const post of posts) {
        const problems = blocksOf(post).flatMap((block) => {
            if (block.kind === "table") return tableProblems(block.table);
            if (block.kind === "answers") return block.items.flatMap(answerProblems);
            if (block.kind === "photos") return block.photos.flatMap((item) => photoProblems(item.photo, isThere));
            if (block.kind === "videos") return block.videos.flatMap(videoProblems);
            return [];
        });
        assert.deepEqual(problems, [], post.slug);
        assert.equal(post.updatedAt, "2026-12-29", post.slug);
        for (const title of post.tableOfContents ?? []) {
            assert.ok(post.sections.some((section) => section.title === title), `${post.slug}: ${title}`);
        }
    }
});

test("every place has a page that says so, a spot on the map and, where it has a photo, that photo in the article", () => {
    const blocks = blocksOf(petrifiedGiantsPost);
    const map = blocks.find((block) => block.kind === "map");
    const table = blocks.find((block) => block.kind === "table" && block.table.id === "petrified-giant-places");
    const photos = blocks.flatMap((block) => (block.kind === "photos" ? block.photos : []));
    assert.ok(map?.kind === "map" && table?.kind === "table");
    assert.equal(map.places.length, petrifiedGiantPlaces.length);
    assert.equal(table.table.rows.length, petrifiedGiantPlaces.length);
    assert.equal(new Set(petrifiedGiantPlaces.map((place) => place.id)).size, petrifiedGiantPlaces.length);

    for (const place of petrifiedGiantPlaces) {
        assert.ok(place.sources.length > 0, place.id);
        const point = worldPoint(place);
        assert.ok(point.x > 0 && point.x < WORLD_WIDTH && point.y > 0 && point.y < WORLD_HEIGHT, place.id);
        const onMap: MapPlace | undefined = map.places.find((item) => item.id === place.id);
        assert.equal(onMap?.to === undefined, photos.some((item) => item.id === place.id), `${place.id}: its name must jump somewhere`);
        if (onMap?.to) assert.ok(petrifiedGiantsPost.sections.some((section) => toAnchorId(section.title) === onMap.to), `${place.id}: ${onMap.to} is no part of the article`);
    }

    assert.equal(mapMarkers(map.places).flatMap((marker) => marker.places).length, map.places.length);
    // On a phone the table is long: the pictures people look for stand before it.
    assert.ok(blocks.findIndex((block) => block.kind === "photos") < blocks.indexOf(table));
    // No photo stands for two places.
    assert.equal(new Set(photos.map((item) => item.photo.src)).size, photos.length);
});

test("on a map no pin and no other number covers a pin's number", () => {
    for (const block of posts.flatMap(blocksOf)) {
        if (block.kind !== "map") continue;
        const markers = mapMarkers(block.places);
        const numbers = numberSpots(markers).map((spot, at) => ({...spot, text: markerLabel(markers[at]), half: markerLabel(markers[at]).length * 4.5}));
        for (const {x, y, text, half} of numbers) {
            for (const pin of markers) {
                const gap = Math.hypot(Math.max(Math.abs(pin.x - x) - half, 0), Math.max(y - 11 - pin.y, pin.y - y, 0));
                assert.ok(gap >= 11, `${block.label}: pin ${markerLabel(pin)} over number ${text}`);
            }
            const covered = numbers.find((other) => other.text !== text && Math.abs(other.x - x) < half + other.half && Math.abs(other.y - y) < 12);
            assert.equal(covered?.text, undefined, `${block.label}: number ${covered?.text} over number ${text}`);
        }
    }
});

test("the share picture is a real photo of a place in the article", () => {
    assert.ok(petrifiedGiantsPost.featuredImage.src.endsWith(".webp"));
    assert.ok(isThere(petrifiedGiantsPost.featuredImage.src));
    assert.ok(!JSON.stringify(petrifiedGiantsPost).includes("world-atlas"));
});

test("the three articles point to each other, and each fossil site has its picture", () => {
    for (const post of posts) {
        for (const other of posts.filter((item) => item !== post)) {
            assert.ok(post.relatedSlugs?.includes(other.slug), `${post.slug} → ${other.slug}`);
        }
    }
    const blocks = blocksOf(fossilSitesPost);
    const map = blocks.find((block) => block.kind === "map");
    const photos = blocks.flatMap((block) => (block.kind === "photos" ? block.photos : []));
    assert.ok(map?.kind === "map");
    assert.deepEqual(map.places.map((place) => place.id).sort(), photos.map((item) => item.id).sort());
});
