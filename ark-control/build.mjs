// Bundle `ark-control` into one file for its container: node ark-control/build.mjs → ark-control/dist/server.mjs.
//
// The bundle carries the room core (src/ark-control), the scene data it reads, the transport, the engine-live client and
// the Postgres client (`postgres`, pinned in package.json), so the container needs nothing but Node 22. The build stamp
// (`ARK_CONTROL_STAMP`, else the commit and the time) is baked in for /health. None of this is part of the web bundle:
// no page imports ark-control/.
import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

function stamp() {
    if (process.env.ARK_CONTROL_STAMP) return process.env.ARK_CONTROL_STAMP;
    let sha = "unknown";
    try {
        sha = execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {cwd: root, encoding: "utf8"}).trim();
    } catch {
        // (Not a checkout: the stamp says so.)
    }
    return `${sha} ${new Date().toISOString().replace(/\.\d+Z$/, "Z")}`;
}

const result = await build({
    entryPoints: [join(here, "server.mts")],
    outfile: join(here, "dist", "server.mjs"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    tsconfig: join(root, "tsconfig.json"),
    // The scene's data tables come in as JSON; three.js is never pulled in by the room core.
    loader: {".json": "json"},
    define: {__ARK_CONTROL_STAMP__: JSON.stringify(stamp())},
    banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);"},
    minify: false,
    sourcemap: true,
    metafile: true,
    logLevel: "info"
});

// ROBLOX-SYNC: the Roblox feed (`feed.mts`, its own container from the same image) and its schedule worker. They carry the
// page's schedule code (src/ark-feed → src/ark-scene), so they are bundled apart from the live server: ark-control's
// bundle, BUILD and restarts are unchanged by them.
const feed = await build({
    entryPoints: {feed: join(here, "feed.mts"), "feed-worker": join(here, "feed-worker.mts")},
    outdir: join(here, "dist"),
    outExtension: {".js": ".mjs"},
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    tsconfig: join(root, "tsconfig.json"),
    loader: {".json": "json"},
    define: {__ARK_CONTROL_STAMP__: JSON.stringify(stamp())},
    banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);"},
    minify: false,
    sourcemap: true,
    metafile: true,
    logLevel: "info"
});
const feedWrong = Object.keys(feed.metafile.inputs).filter((path) => /node_modules\/(react|react-dom|next)\//.test(path));
if (feedWrong.length) {
    console.error(`ark-feed bundle pulls in web modules:\n${feedWrong.slice(0, 20).join("\n")}`);
    process.exit(1);
}

// Fail the build if the web app slipped into the server (React, Next). three.js comes in today through the room core's
// terrain (src/ark-control/terrain.ts → ark-scene/props/home-layout → decor → islands/wild's barrel → its renderer): it is
// imported but never drawn with, and Node runs it; the build says so rather than hiding it.
const inputs = Object.keys(result.metafile.inputs);
const wrong = inputs.filter((path) => /node_modules\/(react|react-dom|next)\//.test(path));
if (wrong.length) {
    console.error(`ark-control bundle pulls in web modules:\n${wrong.slice(0, 20).join("\n")}`);
    process.exit(1);
}
const three = inputs.filter((path) => /node_modules\/three\//.test(path));
if (three.length) console.warn(`note: ${three.length} three.js modules are bundled (through the core's terrain imports), ${Math.round(three.reduce((sum, path) => sum + result.metafile.inputs[path].bytes, 0) / 1024)} KB`);
