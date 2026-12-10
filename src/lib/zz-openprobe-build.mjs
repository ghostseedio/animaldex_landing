import {build} from "esbuild";
import path from "node:path";
const [root, entry, outfile, withPrime] = process.argv.slice(2);
await build({entryPoints: [entry], outfile, bundle: true, format: "iife", platform: "browser", target: ["es2020"], tsconfig: path.join(root, "tsconfig.json"), absWorkingDir: root, define: {"process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_ARK_CODE_V": '"probe"'}, external: withPrime === "1" ? [] : ["@/ark-scene/islands/town/walk-sources"], logLevel: "error", minify: true});
