import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {existsSync, readFileSync, readdirSync} from "node:fs";
import {createServer} from "node:http";
import type {AddressInfo} from "node:net";
import {join} from "node:path";
import test from "node:test";
import {promisify} from "node:util";

/**
 * scripts/uploadSpeciesArtwork.mts against a small storage of its own: every picture of data/species-artwork goes up under
 * each of its names, as a webp picture, and a name that is taken stays as it is.
 */

const root = process.cwd();
const source = join(root, "data/species-artwork");

async function upload(taken: string[]) {
    const stored = new Map<string, Buffer>();
    const server = createServer((request, response) => {
        const chunks: Buffer[] = [];
        request.on("data", (chunk: Buffer) => chunks.push(chunk));
        request.on("end", () => {
            const name = request.url!.replace("/storage/v1/object/animals/", "");
            const {authorization, "content-type": type, "x-upsert": overwrite} = request.headers;
            const fine = request.method === "POST" && authorization === "Bearer test-key" && type === "image/webp" && overwrite === "false";
            if (fine && !taken.includes(name)) stored.set(name, Buffer.concat(chunks));
            response.writeHead(!fine ? 403 : taken.includes(name) ? 400 : 200, {"content-type": "application/json"});
            response.end(JSON.stringify(taken.includes(name) ? {statusCode: "409", error: "Duplicate", message: "The resource already exists"} : {Key: name}));
        });
    }).listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    try {
        const {stdout} = await promisify(execFile)(process.execPath, [join(root, "node_modules/tsx/dist/cli.mjs"), "scripts/uploadSpeciesArtwork.mts"], {
            cwd: root,
            env: {...process.env, SUPABASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, SUPABASE_SERVICE_ROLE_KEY: "test-key", NO_PROXY: "127.0.0.1"}
        });
        return {stored, stdout};
    } finally {
        server.close();
    }
}

test("new species pictures go up under every name they are looked up by, and nothing is overwritten", async () => {
    const folders = readdirSync(source).map((name) => join(source, name)).filter((folder) => existsSync(join(folder, "sources.tsv")));
    const rows = folders.flatMap((folder) => {
        const listed = readFileSync(join(folder, "sources.tsv"), "utf8").trim().split("\n").slice(1).map((line) => line.split("\t"));
        assert.deepEqual(readdirSync(folder).filter((file) => file.endsWith(".webp")).sort(), listed.map(([, file]) => file).sort());
        return listed;
    });
    // "own drawing": not a new picture from a photo, but the drawing the site had, mended.
    assert.ok(rows.every(([, , , photo, licence]) => photo.startsWith("https://") && ["CC0", "public domain", "own drawing"].includes(licence)));

    const names = rows.flatMap(([, file, also]) => [file, ...also.split(", ").filter(Boolean)]);
    assert.equal(new Set(names).size, names.length);

    const {stored, stdout} = await upload(["fallfish.webp"]);
    assert.deepEqual([...stored.keys()].sort(), names.filter((name) => name !== "fallfish.webp").sort());
    assert.match(stdout, /already there, left alone 1: fallfish\.webp/);
    assert.ok(stored.get("semotilus-corporalis.webp")!.equals(readFileSync(join(source, "2026-12-25/fallfish.webp"))));
});
