/**
 * One place that starts the headless Chromium for the Ark's render scripts (snaps, moment clips, event replays),
 * on the owner's Mac (as before: Metal, Chrome for Testing in ~/Library/Caches/ms-playwright) and in the cloud render
 * image (lane RENDER-CLOUD): Linux, no GPU or an NVIDIA L4.
 *
 *   ARK_GL      metal (default on macOS) | swiftshader (default on Linux, CPU) | egl | vulkan (Linux with an NVIDIA GPU)
 *   ARK_CHROMIUM  path of a Chromium binary (default: Playwright's own build, else Chrome)
 *   ARK_BROWSER_ARGS  extra flags, space separated
 *
 * With no environment set, on a Mac, the flags and the browser are exactly the scripts' old ones.
 */
import {existsSync, readdirSync} from "node:fs";
import os from "node:os";
import path from "node:path";

export function arkGl() {
    const wanted = (process.env.ARK_GL || "").trim().toLowerCase();
    if (wanted) return wanted;
    return process.platform === "darwin" ? "metal" : "swiftshader";
}

export function arkChromiumFlags() {
    const gl = arkGl();
    const common = ["--headless=new", "--ignore-gpu-blocklist", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"];
    const flags = [...common];
    if (gl === "metal") flags.push("--enable-gpu", "--use-angle=metal");
    else if (gl === "swiftshader") flags.push("--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader");
    else if (gl === "egl") flags.push("--enable-gpu", "--use-gl=angle", "--use-angle=gl-egl", "--disable-gpu-sandbox");
    else if (gl === "vulkan") flags.push("--enable-gpu", "--use-gl=angle", "--use-angle=vulkan", "--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE", "--disable-vulkan-surface", "--disable-gpu-sandbox");
    else throw new Error(`ARK_GL=${gl}: expected metal, swiftshader, egl or vulkan`);
    if (process.platform === "linux") flags.push("--no-sandbox", "--disable-dev-shm-usage");
    // ARK_DISABLE_GL_EXTENSIONS="GL_EXT_texture_compression_bptc ...": GL extensions Chromium must not expose (a GPU whose
    // compressed-texture path draws black can be sent down the RGBA fallback the loaders already have).
    const off = (process.env.ARK_DISABLE_GL_EXTENSIONS || "").trim();
    if (off) flags.push(`--disable-gl-extensions=${off}`);
    const extra = (process.env.ARK_BROWSER_ARGS || "").trim();
    if (extra) flags.push(...extra.split(/\s+/));
    return flags;
}

function macCachedChromium() {
    const cache = path.join(os.homedir(), "Library", "Caches", "ms-playwright");
    if (!existsSync(cache)) return null;
    const dir = readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse()[0];
    return dir ? path.join(cache, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing") : null;
}

/** `chromium` is playwright-core's export. Returns the browser. */
export async function launchArkBrowser(chromium) {
    const args = arkChromiumFlags();
    const explicit = (process.env.ARK_CHROMIUM || "").trim();
    if (explicit) return chromium.launch({executablePath: explicit, headless: true, args});
    if (process.platform === "darwin") {
        try {
            const executablePath = macCachedChromium();
            if (executablePath) return await chromium.launch({executablePath, headless: true, args});
        } catch { /* fall through to Chrome */ }
        return chromium.launch({channel: "chrome", headless: true, args});
    }
    // Linux: the full Chromium of this playwright-core (installed with `playwright-core install chromium`), new headless mode.
    return chromium.launch({channel: "chromium", headless: true, args});
}
