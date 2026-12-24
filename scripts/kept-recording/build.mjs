// Local recording only: builds the page and the server into the folder given.
import {build} from "esbuild";
import {copyFileSync, mkdirSync} from "node:fs";
import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const out = process.argv[2];
mkdirSync(path.join(out, "site"), {recursive: true});
const here = path.join(root, "scripts/kept-recording");
await build({entryPoints: [path.join(here, "page.ts")], outfile: path.join(out, "site/page.js"), bundle: true, format: "iife", platform: "browser", target: ["es2022"], minify: true, tsconfig: path.join(root, "tsconfig.json"), define: {"process.env.NODE_ENV": '"development"', "process.env.ARK_GPU": '"webgl"', "process.env.NEXT_PUBLIC_ARK_CODE_V": '""'}, logLevel: "warning"});
await build({entryPoints: [path.join(here, "server.mts")], outfile: path.join(out, "server.mjs"), bundle: true, format: "esm", platform: "node", tsconfig: path.join(root, "tsconfig.json"), packages: "external", alias: {"server-only": path.join(root, "scripts/server-only-stub.ts")}, plugins: [{name: "npm", setup: (b) => { b.onResolve({filter: /^jsr:/}, () => ({path: path.join(root, "scripts/kept-recording/base64.ts")})); b.onResolve({filter: /^npm:/}, (a) => ({path: a.path.replace(/^npm:/, "").replace(/(.)@[^/]*$/, "$1"), external: true})); }}], logLevel: "warning"});
copyFileSync(path.join(here, "index.html"), path.join(out, "site/index.html"));
