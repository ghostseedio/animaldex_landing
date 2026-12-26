import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {legalMarkdownForPage} from "@/lib/legal-markdown";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function outline(markdown: string): number[] {
    return markdown.split("\n").map((line) => line.match(/^(#{1,6})\s/)?.[1].length ?? 0).filter(Boolean);
}

test("every legal page has one h1 and never skips a level", () => {
    for (const file of ["privacy-policy", "terms-of-service", "refund-policy", "ai-and-safety", "wildlife-guide-author-terms", "wildlife-guide-buyer-terms"]) {
        const source = readFileSync(join(repoRoot, "src/data", `${file}.md`), "utf8");
        const page = legalMarkdownForPage(source);
        const levels = outline(page);
        assert.equal(levels.filter((level) => level === 1).length, 1, file);
        assert.equal(levels[0], 1, file);
        for (let i = 1; i < levels.length; i++) assert.ok(levels[i] <= levels[i - 1] + 1, `${file}: h${levels[i - 1]} -> h${levels[i]}`);
        // The words are unchanged (an address is the same word as a mail link and as `code`).
        const words = (text: string) => text.replace(/\[([^\]\s]+@[^\]\s]+)\]\(mailto:\1\)/g, "$1").replace(/`([^`\s]+@[^`\s]+)`/g, "$1").replace(/[#*]/g, "").replace(/\s+/g, " ").trim();
        assert.equal(words(page), words(source), file);
    }
});

test("our address opens an email and never stands in backticks", () => {
    for (const file of ["privacy-policy.md", "terms-of-service.md", "refund-policy.md", "ai-and-safety.md"]) {
        const page = legalMarkdownForPage(readFileSync(join(repoRoot, "src/data", file), "utf8"));
        assert.doesNotMatch(page, /`[^`\n]*@[^`\n]*`/, file);
    }
    assert.match(legalMarkdownForPage("# A\n\nWrite to `support@animaldex.app`."), /\[support@animaldex\.app\]\(mailto:support@animaldex\.app\)\./);
});

test("the date under the title becomes a line, not a heading", () => {
    assert.equal(legalMarkdownForPage("## Terms\n#### Effective 1 May\n\nText\n## Accounts\n### Age"), "# Terms\n*Effective 1 May*\n\nText\n## Accounts\n### Age");
    assert.equal(legalMarkdownForPage("## Guide Terms\n#### Version 2\n### 1. Who\nx\n### 2. What"), "# Guide Terms\n*Version 2*\n## 1. Who\nx\n## 2. What");
});

test("the Terms' sections get ids, and the sign-in screen's Community Guidelines link lands on one (R14)", async () => {
    const {withHeadingIds} = await import("@/lib/legal-markdown");
    const {COMMUNITY_GUIDELINES_HREF, TERMS_HREF} = await import("@/lib/signup-terms");
    assert.equal(withHeadingIds("<h2>User Content</h2><p>x</p><h2>Subscriptions, Purchases, and Credits</h2>"),
        '<h2 id="user-content"><span id="community" class="scroll-mt-24"></span>User Content</h2><p>x</p><h2 id="subscriptions-purchases-and-credits">Subscriptions, Purchases, and Credits</h2>');
    assert.equal(withHeadingIds("<h2>A &#x26; B</h2><h2>A and B</h2>"), '<h2 id="a-and-b">A &#x26; B</h2><h2 id="a-and-b-2">A and B</h2>');
    assert.equal(withHeadingIds('<h2 id="kept">Kept</h2>'), '<h2 id="kept">Kept</h2>');
    const [path, anchor] = COMMUNITY_GUIDELINES_HREF.split("#");
    assert.equal(path, TERMS_HREF);
    const terms = readFileSync(join(repoRoot, "src/data/terms-of-service.md"), "utf8");
    assert.ok(terms.includes("\n## User Content\n"), "the Terms still have the section the link points at");
    assert.equal(anchor, "user-content");
    // Both ways the page is built: /legal/terms itself (legal-page.tsx) had no ids until 26 December, so every link opened at the top.
    for (const file of ["src/app/[locale]/legal/terms/page.tsx", "src/app/legal/legal-page.tsx"]) {
        assert.match(readFileSync(join(repoRoot, file), "utf8"), /withHeadingIds\(/, file);
    }
    // The phones' "Community Guidelines" is /legal/terms#community (WelcomeView.swift, LegalLinksView.kt).
    assert.match(withHeadingIds("<h2>User Content</h2>"), /<h2 id="user-content"><span id="community"/);
});
