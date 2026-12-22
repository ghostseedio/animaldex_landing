// The live headers of the Ark's files on a running production server: `node scripts/ark-static-check.mjs <origin> <version>`.
// Plain http (no fetch): the bytes as sent, so their encoding can be checked and undone here.
import {createHash} from "node:crypto";
import http from "node:http";
import {brotliDecompressSync, gunzipSync} from "node:zlib";
import {ARK_PRECOMPRESSED} from "./ark-precompress.mjs";

const [origin, v] = process.argv.slice(2);
const KEPT = "public, max-age=31536000, immutable";
let failed = 0;

const get = (path, headers = {}, method = "GET") => new Promise((resolve, reject) => {
    http.request(`${origin}${path}`, {method, headers: {Host: "animaldex.app", "X-Forwarded-Proto": "https", ...headers}}, (response) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => resolve({status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks)}));
    }).on("error", reject).end();
});
const check = (name, ok, seen) => {
    if (!ok) failed += 1;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${seen === undefined ? "" : `: ${seen}`}`);
};
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex").slice(0, 16);
const line = (r) => `${r.status} ce=${r.headers["content-encoding"] ?? "-"} cc=${r.headers["cache-control"] ?? "-"} vary=${r.headers.vary ?? "-"} etag=${r.headers.etag ?? "-"} type=${r.headers["content-type"] ?? "-"} bytes=${r.body.length}`;

for (const name of ARK_PRECOMPRESSED) {
    const url = `/ark/${name}?v=${v}`;
    const plain = await get(url, {"Accept-Encoding": "identity"});
    const br = await get(url, {"Accept-Encoding": "gzip, deflate, br"});
    const gz = await get(url, {"Accept-Encoding": "gzip"});
    console.log(`     ${url}\n       br       ${line(br)}\n       gzip     ${line(gz)}\n       identity ${line(plain)}`);
    check(`${name} br`, br.status === 200 && br.headers["content-encoding"] === "br" && br.headers["cache-control"] === KEPT && /accept-encoding/i.test(br.headers.vary ?? "") && /javascript/.test(br.headers["content-type"]) && br.headers["x-content-type-options"] === "nosniff" && Number(br.headers["content-length"]) === br.body.length);
    check(`${name} br decompresses to the script`, br.headers["content-encoding"] === "br" && sha(brotliDecompressSync(br.body)) === sha(plain.body), `${sha(plain.body)}, ${plain.body.length} -> ${br.body.length} (gzip as served ${gz.body.length})`);
    check(`${name} gzip as before`, gz.headers["content-encoding"] === "gzip" && sha(gunzipSync(gz.body)) === sha(plain.body) && gz.headers["cache-control"] === KEPT);
    check(`${name} identity as before`, plain.status === 200 && !plain.headers["content-encoding"]);
    const again = await get(url, {"Accept-Encoding": "br", "If-None-Match": br.headers.etag ?? "none"});
    check(`${name} br 304`, again.status === 304 && again.body.length === 0, line(again));
    const head = await get(url, {"Accept-Encoding": "br"}, "HEAD");
    check(`${name} br HEAD`, head.status === 200 && head.headers["content-encoding"] === "br", line(head));
    const ranged = await get(url, {"Accept-Encoding": "br", Range: "bytes=0-99"});
    check(`${name} br ignores a range`, ranged.status === 200 && ranged.body.length === br.body.length, line(ranged));
    const bare = await get(`/ark/${name}`, {"Accept-Encoding": "br"});
    check(`${name} without ?v= is asked again`, bare.status === 200 && bare.headers["cache-control"] === "public, no-cache", line(bare));
}
for (const name of ["ark-ui.css", "rock-meshes.json", "canopy-graph.json", "canopy-graph-v3.json", "mouths.json", "positions-atlas.json"]) {
    const versioned = await get(`/ark/${name}?v=${v}`, {"Accept-Encoding": "br, gzip"});
    const bare = await get(`/ark/${name}`, {"Accept-Encoding": "br, gzip"});
    check(`${name}?v= kept for good`, versioned.status === 200 && versioned.headers["cache-control"] === KEPT, line(versioned));
    check(`${name} bare not kept for good`, bare.status === 200 && bare.headers["cache-control"] !== KEPT, line(bare));
}
for (const url of [`/ark/nonexistent.js?v=${v}`, "/ark/nonexistent.js", `/ark/nonexistent.json?v=${v}`, "/ark/ark-world-nonexistent.json?v=x", "/ark/assets/v1/nonexistent.glb", "/ark/assets/people-v1/nonexistent.bin?v=x", "/ark/poster/nonexistent.webp", "/ark/graphics/nonexistent.png", `/ark/ark-scene.js.br.nope?v=${v}`]) {
    const r = await get(url, {"Accept-Encoding": "br, gzip"});
    check(`missing ${url} is not kept`, r.status >= 400 && r.headers["cache-control"] === "no-store", line(r));
}
const page = await get("/ark/embed.html", {"Accept-Encoding": "br, gzip"});
check("embed.html is asked again", page.status === 200 && /max-age=0|no-cache/.test(page.headers["cache-control"] ?? ""), line(page));
const same = await get("/ark/embed.html", {"If-None-Match": page.headers.etag ?? "none", "Accept-Encoding": "br, gzip"});
check("embed.html 304", same.status === 304, line(same));
if (failed) {
    console.error(`::error::${failed} Ark static checks failed`);
    process.exit(1);
}
console.log("Ark static checks passed");
