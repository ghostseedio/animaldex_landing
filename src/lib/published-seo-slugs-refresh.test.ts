/**
 * scripts/refreshPublishedSeoSlugs.mjs against a small catalog of its own: the page list follows a species that was renamed
 * or merged into another one, and lets go of one that was taken out of the dex, so no old address gives a 404.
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
    row("kelpie", null, "australian-kelpie", "australian_kelpie")
];
/** What the deployed site still serves: every old address. */
const SITEMAP = ["ardea-cinerea", "leafy-seadragon", "phyllopteryx-eques", "older-name", "lion", "venus-flytrap", "australian-kelpie"];

/** The three reads the script makes: the sitemap, the profiles, the catalog view. */
function serve(url: URL): {type: string; body: string} {
    if (url.pathname === "/sitemap.xml") return {type: "application/xml", body: SITEMAP.map((slug) => `<loc>https://animaldex.app/animals/${slug}</loc><loc>https://animaldex.app/animal-powers/${slug}</loc>`).join("") + "<loc>https://animaldex.app/animal-powers/second-leafy-lesson</loc>"};
    const wanted = url.searchParams.get("catalog_status") === "eq.hidden"
        ? CATALOG.filter((entry) => entry.catalog_status === "hidden")
        : CATALOG.filter((entry) => entry.animaldex_number !== null);
    return {type: "application/json", body: JSON.stringify(Number(url.searchParams.get("offset")) ? [] : wanted)};
}

test("old pages of renamed, merged and removed species leave the list and lead to a page that is there", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seo-slugs-"));
    const server = createServer((request, response) => {
        const {type, body} = serve(new URL(request.url ?? "/", "http://localhost"));
        response.writeHead(200, {"content-type": type}).end(body);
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
        writeFileSync(data("species.ts"), 'export const entries = [{slug: "lion"}];\n');
        writeFileSync(data("renamed-species-slugs.json"), JSON.stringify({note: "", redirects: {"older-name": "leafy-seadragon"}}));
        // A second lesson of one animal: next.config.js forwards it.
        writeFileSync(data("moved-guides.json"), JSON.stringify({"animal-powers": {"second-leafy-lesson": "leafy-seadragon"}}));
        const refresh = async () => {
            await promisify(execFile)(process.execPath, ["--import", "tsx", "scripts/refreshPublishedSeoSlugs.mjs", "--base", base], {
                cwd: dir,
                env: {NODE_ENV: "test", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: "test", NO_PROXY: "127.0.0.1"}
            });
            const {animals, lessons} = JSON.parse(readFileSync(data("published-seo-slugs.json"), "utf8")) as Record<string, string[]>;
            return {animals, flytrapLesson: lessons.includes("venus-flytrap"), leafyLesson: lessons.includes("leafy-seadragon"), forwardedLesson: lessons.includes("second-leafy-lesson")};
        };
        const list = () => JSON.parse(readFileSync(data("renamed-species-slugs.json"), "utf8")) as {redirects: Record<string, string>; removed: string[]};

        snapshot(["leafy-seadragon", "leafy"], ["phyllopteryx-eques", "eques"], ["ardea-cinerea", "heron"], ["venus-flytrap", "flytrap"], ["australian-kelpie", "kelpie"]);
        const expected = {animals: ["australian-kelpie", "grey-heron", "leafy-seadragon", "lion", "tiger"], flytrapLesson: false, leafyLesson: true, forwardedLesson: false};
        assert.deepEqual(await refresh(), expected);
        assert.deepEqual(list().redirects, {"older-name": "leafy-seadragon", "phyllopteryx-eques": "leafy-seadragon"});
        assert.deepEqual(list().removed, ["venus-flytrap"]);

        // Refreshed again before the deploy: the snapshot has moved on, the live sitemap has not. (The rename's redirect is
        // written by the last step, refreshRenamedSpeciesSlugs.mts.)
        snapshot(["leafy-seadragon", "leafy"], ["grey-heron", "heron"], ["australian-kelpie", "kelpie"]);
        writeFileSync(data("renamed-species-slugs.json"), JSON.stringify({...list(), redirects: {...list().redirects, "ardea-cinerea": "grey-heron"}}));
        assert.deepEqual(await refresh(), expected);
    } finally {
        server.close();
        rmSync(dir, {recursive: true, force: true});
    }
});
