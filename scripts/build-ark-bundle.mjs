#!/usr/bin/env node
/**
 * Packs the framework-free Ark scene (src/ark-scene, three.js included) into
 * one script for pages outside Next: `public/ark/ark-scene.js`, used by
 * `public/ark/embed.html` (the 3.3 apps' WebView). The /ark page imports the
 * module itself and doesn't need this, only the workers it packs too. Also writes the
 * code version (`public/ark/ark-version.txt`).
 *
 *   node scripts/build-ark-bundle.mjs           minified
 *   node scripts/build-ark-bundle.mjs --dev     with a source map
 *
 * The output is built, not committed (.gitignore).
 */
import {createHash} from "node:crypto";
import {copyFileSync, readFileSync, statSync, writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {build, transform} from "esbuild";
import {stampEmbedGpuDefault, stampEmbedVersion} from "./ark-embed-stamp.mjs";
import {precompressArk} from "./ark-precompress.mjs";
import {webgpuThreePlugin} from "./ark-webgpu-three-plugin.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dev = process.argv.includes("--dev");
// `--names`: a production build with its names kept (a readable CPU profile: scripts/ark-runtime-measure.mjs --profile).
const minify = !dev && !process.argv.includes("--names");

// The scene (embed-entry.ts: used by public/ark/embed.html) and the runtime's prebuild workers
// (src/ark-scene/runtime/prebuild.ts): the scenery (~20 KB) and a big Ark's places. Part C (decision 153): the town's
// prebuild worker (src/ark-scene/islands/town/prebuild.ts): its plan, ground, scenery, places, behaviour world and
// colliders, off the page's main thread.
const bundles = [
    {entry: "embed-entry.ts", out: "ark-scene.js", sourcemap: dev, lazyData: true},
    // WEBGPU (2026-12-05): the same scene drawn by three's node renderer (`?gpu=webgpu` where the browser has WebGPU;
    // embed.html): its `three` is src/ark-scene/gpu/webgpu/three-shim.ts, its looks' TSL ports registered first.
    {entry: "embed-entry-webgpu.ts", out: "ark-scene-webgpu.js", lazyData: true, gpu: "webgpu"},
    {entry: "runtime/prebuild-worker.ts", out: "ark-prebuild-worker.js"},
    {entry: "runtime/prebuild-places-worker.ts", out: "ark-prebuild-places-worker.js"},
    {entry: "islands/town/prebuild-worker.ts", out: "ark-town-worker.js"},
    // WORLD-LAYOUT streaming (a): the v3 ground's tiles by view (src/ark-scene/islands/wild/render/ground-stream.ts).
    {entry: "islands/wild/render/ground-worker.ts", out: "ark-ground-worker.js"},
    // PERF 12-04: the walk grids' heights (src/ark-scene/nav-ground.ts).
    {entry: "runtime/nav-ground-worker.ts", out: "ark-nav-worker.js"},
    // The apps' panel and card (lane ARK-SIMPLE): /ark's own components, loaded by embed.html once the world is up.
    {entry: "embed-ui/embed-ui-entry.tsx", out: "ark-ui.js", ui: true},
    // Order replays (lane R2): the replay page's player (public/ark/replay.html), a few KB: the scene's pieces it plays
    // a file with come from ark-scene.js (`replayKit`), never packed twice.
    {entry: "replay-order/entry.ts", out: "ark-replay.js", replay: true}
];

// Order replays (lane R2): in ark-replay.js the recorder module is the scene's (`replay-order/recorder-kit.ts`), so its
// order scripts and species tables stay in ark-scene.js.
const replayShims = {
    name: "ark-replay-shims",
    setup(pluginBuild) {
        pluginBuild.onResolve({filter: /^@\/ark-control\/order-recorder$/}, () => ({path: path.join(root, "src/ark-scene/replay-order/recorder-kit.ts")}));
    }
};
/** The replay page's own bundle stays small (its budget; ark-scene.js holds the rest). Not minified, the same code is about twice as long. */
const REPLAY_BUNDLE_MAX = (minify ? 64 : 128) * 1024;

// The UI bundle's Next pieces, without Next: the site's Link as a plain anchor the host can take, and next/navigation's hooks.
const embedShims = {
    name: "ark-embed-shims",
    setup(pluginBuild) {
        pluginBuild.onResolve({filter: /^@\/app\/\[locale\]\/_components\/link$/}, () => ({path: path.join(root, "src/ark-scene/embed-ui/link-shim.tsx")}));
        // (Some of the card's parts take Next's own Link: the same plain anchor. Next's reads `process.env` in the browser.)
        pluginBuild.onResolve({filter: /^next\/link$/}, () => ({path: path.join(root, "src/ark-scene/embed-ui/link-shim.tsx")}));
        pluginBuild.onResolve({filter: /^next\/navigation$/}, () => ({path: path.join(root, "src/ark-scene/embed-ui/navigation-shim.ts")}));
        // A sheet drawn on the body is drawn inside the reset's reach (`portal-shim.ts`). Ours only: React's own packages keep theirs.
        const portal = path.join(root, "src/ark-scene/embed-ui/portal-shim.ts");
        pluginBuild.onResolve({filter: /^react-dom$/}, (args) => (args.importer.startsWith(path.join(root, "src") + path.sep) && args.importer !== portal ? {path: portal} : null));
    }
};

// PERF phone pass (12-04): the scene's biggest data, beside its bundle, not in it. The one-file bundle has no chunks, so
// a dynamic import of a JSON put it in the code every phone downloads and parses before its first frame: the canopy
// graphs (3.3 MB, read only while the canopy range is on) and the drawn rocks' meshes (2 MB, a steered walker's terrain):
// 5.3 of 13.8 MB, 1.7 of 4.5 MB gzipped. Each module below has an `.embed.ts` twin that reads its file (copied to
// public/ark as `out`, asked for with `?v=` its content's hash), put in its place in the scene's bundle only.
const lazyData = [
    {module: "collide/rock-meshes-data", json: "collide/rock-meshes.json", out: "rock-meshes.json", define: "ARK_ROCK_MESHES_V"},
    {module: "positions/canopy-graph-data", json: "positions/canopy-graph.json", out: "canopy-graph.json", define: "ARK_CANOPY_GRAPH_V"},
    {module: "positions/canopy-graph-data", json: "positions/canopy-graph-v3.json", out: "canopy-graph-v3.json", define: "ARK_CANOPY_GRAPH_V3_V"},
    {module: "mouths-data", json: "mouths.json", out: "mouths.json", define: "ARK_MOUTHS_V"}
];
const lazyDefines = Object.fromEntries(lazyData.map((d) => [`process.env.${d.define}`, JSON.stringify(createHash("sha256").update(readFileSync(path.join(root, "src/ark-scene", d.json))).digest("hex").slice(0, 12))]));
const lazyModules = [...new Set(lazyData.map((d) => d.module))];
// WEBGPU: the WebGPU bundle's bare `three` (its own imports and three's examples') is the node build with the stock names
// (src/ark-scene/gpu/webgpu/three-shim.ts); `three/webgpu`, `three/tsl` and `three/examples/...` resolve as they are.
const webgpuThree = webgpuThreePlugin(root);
const lazyShims = {
    name: "ark-lazy-data",
    setup(pluginBuild) {
        const filter = new RegExp(`^@/ark-scene/(${lazyModules.map((m) => m.replace(/[/.-]/g, (c) => `\\${c}`)).join("|")})$`);
        pluginBuild.onResolve({filter}, (args) => ({path: path.join(root, "src/ark-scene", `${args.path.slice("@/ark-scene/".length)}.embed.ts`)}));
    }
};

/** One bundle, with the code version defined (`src/ark-scene/code-version.ts`: the `?v=` the scene puts on the scripts it asks for). */
function bundleOptions(bundle, version, write) {
    return {
        entryPoints: [path.join(root, "src/ark-scene", bundle.entry)],
        outfile: path.join(root, "public/ark", bundle.out),
        bundle: true,
        format: "iife",
        platform: "browser",
        target: ["es2020", "safari15"],
        minify,
        sourcemap: Boolean(bundle.sourcemap),
        tsconfig: path.join(root, "tsconfig.json"),
        define: {
            "process.env.NODE_ENV": JSON.stringify(dev ? "development" : "production"),
            "process.env.NEXT_PUBLIC_ARK_CODE_V": JSON.stringify(version),
            // (WEBGPU: which renderer the bundle draws with, `gpu/ports.ts` gpuNodes(); the WebGL code paths fold away.)
            "process.env.ARK_GPU": JSON.stringify(bundle.gpu ?? "webgl"),
            // (No analytics tag on the apps' pages.)
            "process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID": "undefined",
            "process.env.GOOGLE_ANALYTICS_ID": "undefined",
            ...(bundle.lazyData ? lazyDefines : {}),
            // (The UI bundle's site helpers: a Supabase URL Next would inline; unset, they use their own public default.)
            ...(bundle.ui ? {"process.env.NEXT_PUBLIC_SUPABASE_URL": "undefined", "process.env.SUPABASE_URL": "undefined"} : {})
        },
        legalComments: "none",
        jsx: "automatic",
        plugins: bundle.ui ? [embedShims] : bundle.replay ? [replayShims] : bundle.lazyData ? [lazyShims, ...(bundle.gpu === "webgpu" ? [webgpuThree] : [])] : [],
        metafile: true,
        write,
        logLevel: "warning"
    };
}

// The code version (src/ark-scene/code-version.ts): a hash of what the four bundles are before the version is written into them,
// so the same code is the same version on any machine and an unchanged worker keeps its address (and its cache) across deploys.
// The UI's styles are in it too: ark-ui.css is asked for with the same `?v=` and kept for good (`immutable`).
const first = await Promise.all(bundles.map((bundle) => build(bundleOptions(bundle, "", false))));
// The UI bundle's styles (from the first pass's inputs, the files the final pass packs, so they are in the version):
// Tailwind over exactly the files packed into it (as raw text: their paths, `[locale]` and
// `(composited)`, are glob syntax to Tailwind) (no preflight: the embed's own page keeps its
// look; a reset scoped to the UI's layer instead), with the site's theme colours and the Ark's glass rules.
let uiCss = "";
{
    const ui = bundles.findIndex((bundle) => bundle.ui);
    const files = Object.keys(first[ui].metafile.inputs).filter((file) => /\.(tsx|ts|jsx|js)$/.test(file) && !file.includes("node_modules")).map((file) => path.join(root, file));
    const globals = readFileSync(path.join(root, "src/app/[locale]/_assets/globals.css"), "utf8");
    const theme = globals.slice(globals.indexOf(":root,\n.theme-dark {"), globals.indexOf("}", globals.indexOf(":root,\n.theme-dark {")) + 1);
    const arkRules = globals.slice(globals.indexOf("@keyframes rowsIn"), globals.indexOf("/* The Ark's loading screen"));
    if (!theme.includes("--c-canvas-950") || !arkRules.includes(".ark-glass")) throw new Error("globals.css: the theme or the Ark's rules moved");
    const input = `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n${theme}\n:root { --ease-spring: cubic-bezier(.2, .8, .2, 1); }\n${arkRules}\n` +
        ":where(#ark-ui, #ark-portals) *, :where(#ark-ui, #ark-portals) ::before, :where(#ark-ui, #ark-portals) ::after { box-sizing: border-box; border: 0 solid; margin: 0; padding: 0; }\n" +
        ":where(#ark-ui, #ark-portals) button { background: transparent; color: inherit; font: inherit; cursor: pointer; -webkit-appearance: none; appearance: none; }\n" +
        ":where(#ark-ui, #ark-portals) a { color: inherit; text-decoration: inherit; }\n:where(#ark-ui, #ark-portals) ul, :where(#ark-ui, #ark-portals) ol { list-style: none; }\n" +
        ":where(#ark-ui, #ark-portals) img, :where(#ark-ui, #ark-portals) svg { display: block; vertical-align: middle; } :where(#ark-ui, #ark-portals) img { max-width: 100%; height: auto; }\n" +
        ":where(#ark-ui, #ark-portals) h1, :where(#ark-ui, #ark-portals) h2, :where(#ark-ui, #ark-portals) h3, :where(#ark-ui, #ark-portals) p { font-size: inherit; font-weight: inherit; }\n" +
        ":where(#ark-ui, #ark-portals) [hidden] { display: none; }\n";
    const require = createRequire(import.meta.url);
    const config = require(path.join(root, "tailwind.config.js"));
    const postcss = require("postcss");
    const tailwind = require("tailwindcss");
    const css = await postcss([tailwind({...config, safelist: [], content: files.map((file) => ({raw: readFileSync(file, "utf8"), extension: path.extname(file).slice(1)})), corePlugins: {...(config.corePlugins || {}), preflight: false}}), require("autoprefixer")]).process(input, {from: undefined});
    uiCss = minify ? (await transform(css.css, {loader: "css", minify: true})).code : css.css;
    console.log(`public/ark/ark-ui.css: ${(uiCss.length / 1024).toFixed(0)} KB (${files.length} files)`);
}
const hash = createHash("sha256");
first.forEach((result, i) => {
    const js = result.outputFiles.find((file) => file.path.endsWith(".js"));
    hash.update(`${bundles[i].out}\0`);
    hash.update(js.contents);
});
hash.update("ark-ui.css\0");
hash.update(uiCss);
const version = hash.digest("hex").slice(0, 12);

const results = await Promise.all(bundles.map((bundle) => build(bundleOptions(bundle, version, true))));
results.forEach((result, i) => {
    const bytes = Object.values(result.metafile.outputs).reduce((sum, output) => sum + output.bytes, 0);
    console.log(`public/ark/${bundles[i].out}: ${(bytes / 1024).toFixed(0)} KB`);
    // The apps' page has no `process`: one left in a script throws there ("process is not defined", 12-24).
    {
        const left = [...new Set(readFileSync(path.join(root, "public/ark", bundles[i].out), "utf8").match(/\bprocess\.env\.\w+/g) ?? [])];
        if (left.length) {
            console.error(`build-ark-bundle: ${bundles[i].out} reads ${left.join(", ")} in the browser: shim the module or define it`);
            process.exit(1);
        }
    }
    if (bundles[i].replay && bytes > REPLAY_BUNDLE_MAX) {
        console.error(`build-ark-bundle: ${bundles[i].out} is ${bytes} bytes, over its ${REPLAY_BUNDLE_MAX}: something of the scene was packed into it`);
        process.exit(1);
    }
});
writeFileSync(path.join(root, "public/ark/ark-ui.css"), uiCss);
// The version beside the bundles: next.config.js reads it and inlines it in the pages (`NEXT_PUBLIC_ARK_CODE_V`), so a page
// and the workers it asks for are one build's. (Built, not committed: .gitignore.)
writeFileSync(path.join(root, "public/ark/ark-version.txt"), `${version}\n`);
console.log(`public/ark/ark-version.txt: ${version}`);
// The apps' panel (`public/ark/embed.html`, a static file) asks for every Ark script with `?v=` + ARK_BUILT_V. The image's
// build (ARK_STAMP_EMBED=1, the Dockerfile) stamps this version into it, so the panel and the pages ask for one build's code
// by its content, not by embed.html's file time (a cached `COPY public` layer kept an old one: two deploys, one `?v=`).
// Not stamped by default: the committed page stays clean, and an unstamped page falls back to its Last-Modified.
if (process.env.ARK_STAMP_EMBED === "1" || process.argv.includes("--stamp-embed")) {
    const embedPath = path.join(root, "public/ark/embed.html");
    const page = readFileSync(embedPath, "utf8");
    // (The flip, ARK_WEBGPU_DEFAULT=1 as for the /ark page: the panel's default scene is WebGPU's where the browser has it.)
    const gpu = process.env.ARK_WEBGPU_DEFAULT === "1" ? "webgpu" : "";
    const stamped = stampEmbedGpuDefault(stampEmbedVersion(page, version), gpu);
    writeFileSync(embedPath, stamped);
    console.log(`public/ark/embed.html: stamped ${version}${gpu ? `, default scene ${gpu}` : ""}`);
    // (Lane R2: the replay page asks for the same build's scene, so a phone's cached ark-scene.js serves it.)
    const replayPath = path.join(root, "public/ark/replay.html");
    writeFileSync(replayPath, stampEmbedVersion(readFileSync(replayPath, "utf8"), version));
    console.log(`public/ark/replay.html: stamped ${version}`);
}
// Encounter hunting's positions atlas (src/ark-scene/positions/atlas.json, pinned): a static file the scene reads only
// when the Ark hunts by encounter (`src/ark-scene/hunting.ts`), never in the bundle.
copyFileSync(path.join(root, "src/ark-scene/positions/atlas.json"), path.join(root, "public/ark/positions-atlas.json"));
console.log(`public/ark/positions-atlas.json: ${(statSync(path.join(root, "public/ark/positions-atlas.json")).size / 1024).toFixed(0)} KB`);
for (const d of lazyData) {
    copyFileSync(path.join(root, "src/ark-scene", d.json), path.join(root, "public/ark", d.out));
    console.log(`public/ark/${d.out}: ${(statSync(path.join(root, "public/ark", d.out)).size / 1024).toFixed(0)} KB (beside the scene's bundle)`);
}
// Brotli copies of the big scripts for the server to send (the image's build only; elsewhere leftovers are removed).
await precompressArk(path.join(root, "public/ark"), process.env.ARK_STAMP_EMBED === "1");
// The apps' Ark page (`embed.html`) loads its panel and card from these two (ARK-SIMPLE): built here, by `prebuild` (so
// `npm run build` and the Dockerfile's image both make them), never committed. A missing or empty one fails the build
// rather than shipping an app Ark with no panel or card.
for (const file of ["public/ark/ark-scene.js", "public/ark/ark-ui.js", "public/ark/ark-ui.css"]) {
    const size = (() => { try { return statSync(path.join(root, file)).size; } catch { return 0; } })();
    if (size < 4096) {
        console.error(`build-ark-bundle: ${file} is missing or empty (${size} bytes)`);
        process.exit(1);
    }
}
