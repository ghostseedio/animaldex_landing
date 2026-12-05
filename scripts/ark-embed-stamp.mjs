/**
 * The apps' Ark panel's code version (public/ark/embed.html): `var ARK_BUILT_V = "…";`, which the page puts on every Ark
 * script it asks for (`?v=`). scripts/build-ark-bundle.mjs stamps the build's version (public/ark/ark-version.txt) here in
 * the image's build; the committed page holds "" and falls back to its own Last-Modified.
 */
const STAMP = /var ARK_BUILT_V = "[^"\n]*";/g;

/** The page with `version` stamped in (again, if it was stamped before). Throws when the page has no single stamp. */
export function stampEmbedVersion(html, version) {
    if (!/^[0-9a-f]{6,64}$/.test(version)) throw new Error(`ark-embed-stamp: not a code version: ${JSON.stringify(version)}`);
    const count = (html.match(STAMP) ?? []).length;
    if (count !== 1) throw new Error(`ark-embed-stamp: embed.html has ${count} ARK_BUILT_V stamps, want 1`);
    return html.replace(STAMP, `var ARK_BUILT_V = "${version}";`);
}

/** The version stamped in the page, or "" when it is not stamped. */
export function embedVersion(html) {
    const match = /var ARK_BUILT_V = "([^"\n]*)";/.exec(html);
    return match ? match[1] : "";
}

/**
 * The panel's default scene (`var ARK_GPU_DEFAULT = "…";`): "" the WebGL scene (today's), "webgpu" the node renderer's
 * where the browser has WebGPU (the flip: ARK_WEBGPU_DEFAULT=1 at the image's build, as for the /ark page).
 */
const GPU_STAMP = /var ARK_GPU_DEFAULT = "[^"\n]*";/g;
export function stampEmbedGpuDefault(html, gpu) {
    if (gpu !== "" && gpu !== "webgpu") throw new Error(`ark-embed-stamp: not a scene: ${JSON.stringify(gpu)}`);
    const count = (html.match(GPU_STAMP) ?? []).length;
    if (count !== 1) throw new Error(`ark-embed-stamp: embed.html has ${count} ARK_GPU_DEFAULT stamps, want 1`);
    return html.replace(GPU_STAMP, `var ARK_GPU_DEFAULT = "${gpu}";`);
}

/** The panel's default scene stamped in the page ("" when not stamped: the WebGL scene). */
export function embedGpuDefault(html) {
    const match = /var ARK_GPU_DEFAULT = "([^"\n]*)";/.exec(html);
    return match ? match[1] : "";
}
