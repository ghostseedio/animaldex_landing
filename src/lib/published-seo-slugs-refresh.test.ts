/**
 * scripts/refreshPublishedSeoSlugs.mjs against a small catalog of its own: the page list follows a species that was renamed
 * or merged into another one, and lets go of one that was taken out of the dex, so no old address gives a 404. A new animal
 * waits while its page name is wrong or nobody has checked it.
 */
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from "node:fs";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {tmpdir} from "node:os";
import {join} from "node:path";
import test from "node:test";
import {promisify} from "node:util";

const root = process.cwd();
const row = (id: string, animaldex_number: number | null, landing_page_slug: string | null, normalized_identity_key: string, kept: string | null = null) =>
    ({id, species_profile_id: id, animaldex_number, landing_page_slug, normalized_identity_key, catalog_status: kept ? "hidden" : "active", canonical_species_profile_id: kept});

const CATALOG = [
    row("leafy", 798, "leafy-seadragon", "leafy_seadragon"),
    row("heron", 1200, "grey-heron", "ardea_cinerea"),
    // Merged twice over: the entry it went into was merged in turn.
    row("eques", null, null, "phyllopteryx_eques", "relative"),
    row("relative", null, null, "leafy_seadragon_relative", "leafy"),
    // Taken out: a plant. (Its own entry is hidden, and there is none it was merged into.)
    {...row("flytrap", null, null, "dionaea_muscipula"), catalog_status: "hidden"},
    // A breed: no number, but not hidden, so its page stays.
    row("kelpie", null, "australian-kelpie", "australian_kelpie"),
    // New ones: one with its facts, one whose page name is its scientific name, and one nobody has looked at. That one has a low
    // number: it was free again.
    row("skimmer", 901, null, "african_skimmer"),
    row("teal", 902, null, "sibirionetta_formosa"),
    row("lizard", 5, null, "european_common_lizard")
];
/** Written under the wrong name as well: that alone does not give the teal its page. */
const FACTS = {animals: {"african-skimmer": {}, "sibirionetta-formosa": {}, "baikal-teal": {}}};
const HELD_BACK = {animals: {"sibirionetta-formosa": {pageName: "baikal-teal"}}};
/** The pages listed before: every old address. */
const LISTED = ["ardea-cinerea", "leafy-seadragon", "phyllopteryx-eques", "older-name", "lion", "venus-flytrap", "australian-kelpie"];

/** The reads the script makes: the profiles and the catalog view. */
function serve(url: URL): string {
    const wanted = url.searchParams.get("catalog_status") === "eq.hidden"
        ? CATALOG.filter((entry) => entry.catalog_status === "hidden")
        : CATALOG.filter((entry) => entry.animaldex_number !== null);
    return JSON.stringify(Number(url.searchParams.get("offset")) ? [] : wanted);
}

test("old pages of renamed, merged and removed species leave the list and lead to a page that is there", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seo-slugs-"));
    const server = createServer((request, response) => {
        const url = new URL(request.url ?? "/", "http://localhost");
        // Nothing but the database is asked: the live sitemap leaves out pages that are there.
        if (url.pathname.startsWith("/rest/v1/")) response.writeHead(200, {"content-type": "application/json"}).end(serve(url));
        else response.writeHead(500).end();
    });
    try {
        await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
        const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        // The script writes beside itself: a copy of it, with this checkout's code but data of its own.
        for (const folder of ["scripts", "src/data"]) mkdirSync(join(dir, folder), {recursive: true});
        for (const file of ["scripts/refreshPublishedSeoSlugs.mjs", "tsconfig.json"]) cpSync(join(root, file), join(dir, file));
        for (const folder of ["node_modules", "src/lib"]) symlinkSync(join(root, folder), join(dir, folder));
        const data = (name: string) => join(dir, "src/data", name);
        const snapshot = (...entries: Array<[string, string]>) => writeFileSync(data("published-seo-animal-pages.json"), JSON.stringify({entries: entries.map(([slug, speciesProfileId]) => ({slug, speciesProfileId}))}));
        const pages = (animals: string[], lessons: string[]) => writeFileSync(data("published-seo-slugs.json"), JSON.stringify({animals, lessons}));
        writeFileSync(data("species.ts"), 'export const entries = [{slug: "lion"}];\n');
        writeFileSync(data("renamed-species-slugs.json"), JSON.stringify({note: "", redirects: {"older-name": "leafy-seadragon"}}));
        // A second lesson of one animal: next.config.js forwards it.
        writeFileSync(data("moved-guides.json"), JSON.stringify({"animal-powers": {"second-leafy-lesson": "leafy-seadragon"}}));
        writeFileSync(data("catalogue-animal-facts.json"), JSON.stringify(FACTS));
        writeFileSync(data("held-back-animals.json"), JSON.stringify(HELD_BACK));
        // The article that belongs to a lesson is no lesson.
        mkdirSync(data("lesson-breakdowns"));
        writeFileSync(data("lesson-breakdowns/lion.ts"), 'export const lion = {slug: "lion", article: {slug: "lion-symbolism"}};\n');
        const refresh = async () => {
            const {stdout} = await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/refreshPublishedSeoSlugs.mjs"], {
                cwd: dir,
                env: {NODE_ENV: "test", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: "test", NO_PROXY: "127.0.0.1"}
            });
            const {animals, lessons} = JSON.parse(readFileSync(data("published-seo-slugs.json"), "utf8")) as Record<string, string[]>;
            const listed = (slug: string) => lessons.includes(slug);
            return {
                animals, waiting: stdout.match(/^waiting for a page.*: (.*)$/m)?.[1],
                flytrapLesson: listed("venus-flytrap"), leafyLesson: listed("leafy-seadragon"), forwardedLesson: listed("second-leafy-lesson"), articleAsLesson: listed("lion-symbolism")
            };
        };
        const list = () => JSON.parse(readFileSync(data("renamed-species-slugs.json"), "utf8")) as {redirects: Record<string, string>; removed: string[]};

        snapshot(["leafy-seadragon", "leafy"], ["phyllopteryx-eques", "eques"], ["ardea-cinerea", "heron"], ["venus-flytrap", "flytrap"], ["australian-kelpie", "kelpie"]);
        const expected = {
            animals: ["african-skimmer", "australian-kelpie", "grey-heron", "leafy-seadragon", "lion", "tiger"], waiting: "sibirionetta-formosa, european-common-lizard",
            flytrapLesson: false, leafyLesson: true, forwardedLesson: false, articleAsLesson: false
        };
        pages(LISTED, [...LISTED, "second-leafy-lesson"]);
        assert.deepEqual(await refresh(), expected);
        assert.deepEqual(list().redirects, {"older-name": "leafy-seadragon", "phyllopteryx-eques": "leafy-seadragon"});
        assert.deepEqual(list().removed, ["venus-flytrap"]);

        // Refreshed again: the snapshot has moved on, and the old names are on the list once more. (The rename's redirect is
        // written by the last step, refreshRenamedSpeciesSlugs.mts.)
        pages(LISTED, [...LISTED, "second-leafy-lesson"]);
        snapshot(["leafy-seadragon", "leafy"], ["grey-heron", "heron"], ["australian-kelpie", "kelpie"]);
        writeFileSync(data("renamed-species-slugs.json"), JSON.stringify({...list(), redirects: {...list().redirects, "ardea-cinerea": "grey-heron"}}));
        assert.deepEqual(await refresh(), expected);
        // The usual case: the list it wrote itself.
        assert.deepEqual(await refresh(), expected);

        // The catalogue corrects the teal's page name: it gets its page. The lizard still waits.
        const teal = CATALOG.find((entry) => entry.id === "teal");
        assert.ok(teal);
        teal.landing_page_slug = "baikal-teal";
        const renamed = await refresh();
        assert.deepEqual(renamed.animals, [...expected.animals, "baikal-teal"].sort());
        assert.equal(renamed.waiting, "european-common-lizard");

        // A list that lost its lessons is not taken for the state of things: it would take their pages off the site.
        pages(LISTED, []);
        await assert.rejects(refresh(), /lists no animals or no lessons/);
    } finally {
        server.close();
        rmSync(dir, {recursive: true, force: true});
    }
});
