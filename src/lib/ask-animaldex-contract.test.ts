import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function readRepo(...parts: string[]) {
    return readFileSync(join(repoRoot, ...parts), "utf8");
}

/**
 * Source with comments removed.
 *
 * A "this is deliberately not X" comment is exactly the thing worth writing,
 * and it should not fail an assertion that X is never called.
 */
function readCode(...parts: string[]) {
    return readRepo(...parts)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

test("Ask AnimalDex is one assistant mounted once, not a copy per surface", () => {
    const rootLayout = readRepo("src/app/[locale]/layout.tsx");
    const surface = readRepo("src/components/ask-animaldex/ask-animaldex-surface.tsx");
    const speciesSection = readCode("src/app/[locale]/(composited)/animals/[slug]/species-ask-animaldex.tsx");

    // One provider and one launcher, in the layout every locale route shares.
    assert.match(rootLayout, /AskAnimalDexProvider/);
    assert.match(rootLayout, /AskAnimalDexSurface/);
    // Its words are read in one place, in the reader's language, for the drawer and the Talk page alike; a page
    // carries only the pill's.
    assert.match(rootLayout, /getAskLauncherWords\(locale\)/);
    assert.doesNotMatch(rootLayout, /getAskDrawerLabels/);
    assert.match(readRepo("src/app/api/ask/words/route.ts"), /getAskDrawerLabels\(locale\)/);
    assert.match(readRepo("src/loaders/ask-labels.ts"), /getScopedTranslator\(locale, "askAnimalDex"\)/);

    // The panel is loaded on demand. This sits on every SEO page, so shipping
    // the renderer, the visual mediums and the chart to a reader who never
    // opens it would be a real cost.
    assert.match(surface, /dynamic\(\(\) => import\("@\/components\/ask-animaldex\/ask-drawer"\)/);
    assert.match(surface, /ssr: false/);

    // Pages hand off to it rather than holding conversations of their own.
    assert.doesNotMatch(speciesSection, /api\/ask\/stream/);
    assert.doesNotMatch(speciesSection, /useState/);
    assert.match(speciesSection, /askAboutAnimal/);

    for (const file of [
        "src/app/[locale]/(composited)/blog/[slug]/page.tsx",
        // Rendered by /comparisons/[slug] and /compare/[slug].
        "src/app/[locale]/(composited)/comparisons/_components/comparison-article.tsx",
        "src/app/[locale]/(composited)/locations/[slug]/page.tsx",
        "src/app/[locale]/(authenticated)/app/capture/[id]/capture-detail-client.tsx",
        "src/app/[locale]/(composited)/animals/[slug]/page.tsx"
    ]) {
        assert.match(readRepo(file), /AskSubjectBridge/, `${file} should declare its Ask subject`);
    }
});

test("the streaming route is the web's own endpoint, not a proxy to the app's gated one", () => {
    const route = readCode("src/app/api/ask/stream/route.ts");

    // The iOS edge function needs a capture id, Pro, and premium field-guide
    // provenance. An anonymous reader on a species page has none of those, and
    // the public page is deliberately not behind a paywall.
    assert.doesNotMatch(route, /generate-applied-insight/);
    assert.doesNotMatch(route, /pro_required/);
    assert.doesNotMatch(route, /premium_field_guide/);

    // The entitlement is the shared daily allowance: signed-in readers draw
    // from the same Postgres budget as the apps, and a turn that produced
    // nothing goes back.
    assert.match(route, /takeAskTurn/);
    assert.match(route, /refundAskTurn/);
    assert.match(route, /limit_reached/);
    // A conversation is private and must never be indexed; the header lives
    // with the other shared Ask response headers.
    assert.match(route, /ASK_RESPONSE_HEADERS/);
    assert.match(readRepo("src/lib/ask-animaldex/request.ts"), /"X-Robots-Tag": "noindex, nofollow"/);
    // A buffering proxy is what turns streaming back into a long blank wait.
    assert.match(route, /X-Accel-Buffering/);
    assert.match(route, /text\/event-stream/);
    // A missing key is an outage, not a cheerful fallback answer.
    assert.match(route, /503/);
});

test("the grounding packet is assembled server-side from canonical rows", () => {
    const grounding = readRepo("src/data/ask-grounding.ts");
    const request = readRepo("src/lib/ask-animaldex/request.ts");

    assert.match(grounding, /getEnhancedAnimalPowerProfile/);
    assert.match(grounding, /getSpeciesSystemDynamics/);
    assert.match(grounding, /getResolvedSpeciesBySlug/);

    // The route is the trustworthy part of a subject. A page may refine it, but
    // what it sends is capped and can never nominate a different species.
    assert.match(request, /askSubjectFromPath/);
    assert.match(request, /SLUG_PATTERN/);
    assert.match(request, /cappedText/);
});

test("the animal is Claude first, then Gemini, then OpenAI, exactly as the app does it", () => {
    const providers = readRepo("src/lib/ask-animaldex/providers.ts");
    const code = readCode("src/lib/ask-animaldex/providers.ts");
    // Claude Opus 5.5 speaks as the animal, through the official SDK, with the
    // system prompt cached, effort as the only dial and server-side fallbacks.
    // The SDK client comes from anthropic-keys, which adds the CLAUDE_API_KEY_2 fallback.
    assert.match(providers, /from "@\/lib\/anthropic-keys"/);
    assert.match(providers, /"claude-opus-5-5"/);
    assert.match(code, /betas: \["server-side-fallback-2026-07-01"\]/);
    assert.match(code, /fallbacks: "default"/);
    assert.match(code, /output_config: \{effort: params\.effort\}/);
    assert.match(code, /cache_control: \{type: "ephemeral"\}/);
    assert.doesNotMatch(code, /client\.beta\.messages\.(stream|create)\(\{[^}]*temperature/);
    // Claude only where the animal itself is speaking, and only when a key is set.
    assert.match(code, /if \(options\.animalVoice && claudeAskKey\(\)\) providers\.push\("claude"\)/);
    assert.ok(code.indexOf('providers.push("claude")') < code.indexOf('providers.push("gemini")'));
    assert.ok(code.indexOf('providers.push("gemini")') < code.indexOf('providers.push("openai")'));
    assert.match(code, /anthropicApiKey\(\)/);
    assert.match(code, /ANIMAL_CHAT_PROVIDER/);
    assert.match(providers, /gemini-2\.5-flash/);
    assert.match(providers, /streamGenerateContent\?alt=sse/);
    assert.match(providers, /thinkingBudget: 0/);
    assert.match(providers, /api\.openai\.com/);
    assert.match(providers, /stream: true/);
    // The one-piece path survives what kills a stream.
    assert.match(providers, /requestAskAnswerJSON/);
});

test("the answer renderer is the block renderer, not a markdown drop-in", () => {
    const renderer = readRepo("src/components/ask-animaldex/assistant-markdown.tsx");
    const visual = readRepo("src/components/ask-animaldex/ask-visual.tsx");

    assert.match(renderer, /parseAskMarkdown/);
    assert.match(renderer, /pendingVisual/);
    // Bold carries the point, and the renderer tints it — that is what makes an
    // answer scannable rather than a uniform slab.
    // Bold carries weight, not colour (UX pass, DECISIONS section 2): semibold in the text colour, never neon.
    assert.match(renderer, /<strong className="font-semibold text-white">/);
    assert.doesNotMatch(renderer, /<strong[^>]*text-primary/);
    for (const kind of ["flow", "scale", "chart", "photo"]) {
        assert.match(visual, new RegExp(`case "${kind}"`), `${kind} medium must render`);
    }
    // No photo on screen means the model was never offered the medium, so this
    // is a guard rather than a fallback.
    assert.match(visual, /if \(!photoUrl\)/);
});

test("the drawer keeps the page readable under it and never traps the reader", () => {
    // The drawer is the conversation's drawer presentation (`AskConversation`, shared with the Talk page).
    assert.match(readCode("src/components/ask-animaldex/ask-drawer.tsx"), /<AskConversation labels=\{labels\} presentation="drawer" \/>/);
    const drawer = readCode("src/components/ask-animaldex/ask-conversation.tsx");

    // Docked, not modal: the reader keeps reading the page it is about.
    assert.match(drawer, /aria-modal="false"/);
    assert.doesNotMatch(drawer, /overflow:\s*hidden|document\.body\.style/);
    assert.match(drawer, /Escape/);

    // A translucent panel lets this site's lime radial glows ghost through the
    // conversation, even at 98% opacity.
    assert.match(drawer, /bg-canvas-950/);
    assert.doesNotMatch(drawer, /ask-panel[^"]*backdrop-blur/);

    // Stop is a real action with a real outcome, not a disabled send button:
    // while the reply is still arriving it stops it and keeps what the reader
    // saw; once it has all arrived it shows the rest of the typing at once.
    assert.match(drawer, /onClick=\{showStop \? stopTalking : undefined\}/);
    assert.match(drawer, /stop\(pacer\.messageId \? pacer\.visibleText : undefined\)/);
    assert.match(drawer, /pacer\.skipToEnd\(\)/);
});
