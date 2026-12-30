import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import test from "node:test";
import publishedSeoSlugs from "@/data/published-seo-slugs.json";
import {getSpeciesArtworkThumbnailUrl, getSpeciesArtworkUrl} from "@/data/species-artwork";
import {ARTWORK_ALIASES, GROUP_ARTWORK, buildArtworkIndex, resolvePictureFileInIndex} from "@/data/species-artwork-resolution";
import snapshot from "@/data/species-artwork-snapshot.json";
import {mapAnimalPicture} from "@/lib/animal-map-paths";
import {drawingVersion} from "@/lib/drawing-versions";
import {parseSpeciesImageFile, speciesImagePath} from "@/lib/species-image-path";

/** A drawing that was replaced under its old name stands at a new address, or people keep seeing the old one for weeks. */

const serverOnly = require.resolve("server-only");
require.cache[serverOnly] = {id: serverOnly, filename: serverOnly, loaded: true, exports: {}} as unknown as NodeModule;

/**
 * The pictures of 30 December 2026 that took the place of others, under every name they are stored under: first those for
 * the wrong animals, then the house fly (it showed a blow fly) and the Komodo dragon (a stray mark).
 */
const replaced = ["2026-12-30", "2026-12-30b"].flatMap((folder) => readFileSync(join(process.cwd(), `data/species-artwork/${folder}/sources.tsv`), "utf8").trim().split("\n").slice(1))
    .flatMap((line) => {
        const [, file, also] = line.split("\t");
        return [file, ...also.split(", ").filter(Boolean)].map((name) => name.slice(0, -".webp".length));
    });

test("a replaced drawing has a new address wherever it is shown, and no other drawing has", () => {
    assert.equal(replaced.length, 16);
    for (const name of replaced) {
        assert.equal(drawingVersion(name), 2, name);
        assert.equal(speciesImagePath(name), `/img/species/${name}.2.webp`);
        assert.equal(mapAnimalPicture(name), `/img/species/map/${name}.2.webp`);
        assert.ok(getSpeciesArtworkUrl(name).endsWith(`/object/public/animals/${name}.webp?v=2`), name);
        assert.ok(getSpeciesArtworkUrl("its-page", `${name}.webp`).endsWith(`/object/public/animals/${name}.webp?v=2`), name);
        assert.match(getSpeciesArtworkThumbnailUrl(name), new RegExp(`/render/image/public/animals/${name}\\.webp\\?width=240&.*&v=2$`));
    }
    assert.equal(speciesImagePath("lion"), "/img/species/lion.webp");
    assert.equal(mapAnimalPicture("lion"), "/img/species/map/lion.webp");
    assert.ok(getSpeciesArtworkUrl("lion").endsWith("/object/public/animals/lion.webp"));
    assert.doesNotMatch(getSpeciesArtworkThumbnailUrl("lion"), /[?&]v=/);
    for (const name of ["constructor", "__proto__", ""]) assert.equal(drawingVersion(name), 1, name);
});

test("a page, a group or a second name that shows a replaced drawing has the drawing's number, for its picture on the maps", () => {
    const index = buildArtworkIndex(snapshot.files);
    const names = new Set([...publishedSeoSlugs.animals, ...Object.keys(ARTWORK_ALIASES), ...Object.keys(GROUP_ARTWORK), ...replaced]);
    const wrong = Array.from(names).flatMap((slug) => {
        const file = resolvePictureFileInIndex(index, slug);
        const version = file ? drawingVersion(file.slice(0, -".webp".length)) : 1;
        return drawingVersion(slug) === version ? [] : [`${slug}: ${drawingVersion(slug)} instead of ${version}, its drawing is ${file}`];
    });
    assert.deepEqual(wrong, []);
});

test("the old address and the current one find the drawing; a number that never was finds nothing", () => {
    assert.equal(parseSpeciesImageFile("barbary-dove.webp"), "barbary-dove", "pages that were stored before still ask for it");
    assert.equal(parseSpeciesImageFile("barbary-dove.2.webp"), "barbary-dove");
    for (const none of ["barbary-dove.3.webp", "barbary-dove.1.webp", "barbary-dove.0.webp", "barbary-dove.02.webp", "barbary-dove.2.2.webp", "barbary-dove.webp.2", "barbary-dove..webp", "lion.2.webp", ".2.webp"]) {
        assert.equal(parseSpeciesImageFile(none), null, none);
    }
});

test("both picture routes answer at the new address with the file of the storage, and ask for nothing at a made-up one", async () => {
    const big = require("@/app/img/species/[file]/route") as typeof import("@/app/img/species/[file]/route");
    const small = require("@/app/img/species/map/[file]/route") as typeof import("@/app/img/species/map/[file]/route");
    const drawing = readFileSync(join(process.cwd(), "data/species-artwork/2026-12-30/giant-hatchetfish.webp"));
    const real = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
        asked.push(String(input));
        // (Without the live listing the committed one is used.)
        return /\/object\/list\//.test(String(input)) ? new Response(null, {status: 500}) : new Response(new Uint8Array(drawing), {status: 200, headers: {"Content-Type": "image/webp"}});
    }) as typeof fetch;
    const pictures = () => asked.filter((url) => !url.includes("/object/list/"));
    try {
        for (const [route, path] of [[big, "img/species"], [small, "img/species/map"]] as const) {
            const ask = (file: string) => route.GET(new Request(`https://animaldex.app/${path}/${file}`), {params: {file}});
            asked.length = 0;
            for (const file of ["giant-hatchetfish.3.webp", "lion.2.webp"]) assert.equal((await ask(file)).status, 404, `${path}/${file}`);
            assert.deepEqual(pictures(), []);

            const answer = await ask("giant-hatchetfish.2.webp");
            assert.equal(answer.status, 200, path);
            assert.equal(answer.headers.get("content-type"), "image/webp");
            assert.match(answer.headers.get("cdn-cache-control") ?? "", /s-maxage=2592000/);
            const body = Buffer.from(await answer.arrayBuffer());
            if (route === big) assert.ok(body.equals(drawing), "the very file");
            else assert.ok(body.byteLength > 500 && body.byteLength < drawing.byteLength, `${body.byteLength} bytes`);
            assert.match(pictures().join(" "), /^\S+\/object\/public\/animals\/giant-hatchetfish\.webp\?v=2$/);
        }
    } finally {
        globalThis.fetch = real;
    }
});
