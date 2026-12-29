import "server-only";
import {revalidatePath, revalidateTag} from "next/cache";
import type {BlogPost} from "@/data/blog/types";
import {blogPosts, getIndexedBlogPosts} from "@/data/blog";
import {normalizeBlogPost} from "@/data/blog/normalize";
import {answerPages} from "@/data/answer-pages";
import {articleUnderGuide, changedUnderGuide} from "@/data/matchup-guides";
import {getSupabaseHeaders, getSupabaseServiceKey, getSupabaseUrl, READ_TIMEOUT_MS} from "@/lib/supabase-http";

export const ADMIN_CONTENT_CACHE_TAG = "admin-content";
export const ADMIN_CONTENT_REVALIDATE_SECONDS = 300;

type ContentEntry = {
    id: string;
    content_type: "blog" | "page";
    slug: string;
    payload: unknown;
    is_published: boolean;
    created_at: string;
    updated_at: string;
};

const additionalEditablePages = [
    {slug: "animal-card-collection", title: "Animal Card Collection"},
    {slug: "animal-card-deck-creator", title: "Animal Card Deck Creator"},
    {slug: "animal-collection-game", title: "Animal Collection Game"},
    {slug: "animal-hybrids", title: "Animal Hybrids"},
    {slug: "animal-powers", title: "Animal lessons"},
    {slug: "animal-symbolism", title: "Animal Symbolism"},
    {slug: "animal-wisdom", title: "Animal Wisdom"},
    {slug: "animals", title: "Animals"},
    {slug: "blog", title: "AnimalDex Blog"},
    {slug: "branding", title: "AnimalDex Branding"},
    {slug: "capture-animals-app", title: "Capture Animals App"},
    {slug: "challenges", title: "Animal Challenges"},
    {slug: "collect-real-animals-app", title: "Collect Real Animals App"},
    {slug: "comparisons", title: "Animal Comparisons"},
    {slug: "contact", title: "Contact"},
    {slug: "earn-on-animaldex", title: "Earn on AnimalDex"},
    {slug: "creator-rewards", title: "Creator Rewards"},
    {slug: "sponsor-a-challenge", title: "Sponsor a Challenge"},
    {slug: "wildlife-guides", title: "Wildlife Guides"},
    {slug: "custom-animal-card-deck", title: "Custom Animal Card Deck"},
    {slug: "legendary-earth-beasts", title: "Legendary Earth Beasts"},
    {slug: "locations", title: "Animal Locations"},
    {slug: "pokemon-animals", title: "Pokemon Animals"},
    {slug: "pokemon-like-animal-game", title: "Pokemon-Like Animal Game"},
    {slug: "qualities", title: "Animal Qualities"},
    {slug: "rankings", title: "Animal Rankings"},
    {slug: "support", title: "Support"},
    {slug: "tier-list", title: "Animal Tier Lists"},
    {slug: "top-trumps-animal-game", title: "Top Trumps Animal Game"},
    {slug: "use-cases", title: "AnimalDex Use Cases"},
    {slug: "what-animal-am-i", title: "What Animal Am I?"}
] satisfies Array<{slug: string; title: string}>;

function config() {
    const url = getSupabaseUrl();
    const key = getSupabaseServiceKey();
    return url && key ? {url, key} : null;
}

type RequestCacheMode = "no-store" | "public";

/** (A save throws out every page that Next keeps under its tags. So an article or page has its own alone: the others stay up.) */
function publicContentNext(type = "", slug = "") {
    const tag = [ADMIN_CONTENT_CACHE_TAG, type, slug].filter(Boolean).join(":");
    return {revalidate: ADMIN_CONTENT_REVALIDATE_SECONDS, tags: [tag]};
}

async function request<T>(path: string, init?: RequestInit & {cacheMode?: RequestCacheMode; contentType?: "blog" | "page"; slug?: string}): Promise<T> {
    const resolved = config();
    if (!resolved) throw new Error("Supabase admin content storage is not configured");

    const {cacheMode = "no-store", contentType, slug, ...fetchInit} = init ?? {};

    const response = await fetch(`${resolved.url}/rest/v1/${path}`, {
        ...fetchInit,
        headers: getSupabaseHeaders(resolved.key, {
            Accept: "application/json",
            ...(fetchInit.body ? {"Content-Type": "application/json"} : {}),
            ...(fetchInit.headers as Record<string, string> | undefined)
        }),
        ...(cacheMode === "public"
            ? {next: publicContentNext(contentType, slug)}
            : {cache: "no-store"})
    });

    if (!response.ok) {
        // (Not the whole page that a gateway may send: in an outage the log gets this at every try.)
        throw new Error(`Content storage failed (${response.status}): ${(await response.text()).slice(0, 300)}`);
    }

    return response.status === 204 ? null as T : await response.json() as T;
}

export async function getContentEntry(type: "blog" | "page", slug: string, cacheMode: RequestCacheMode = "no-store") {
    const rows = await request<ContentEntry[]>(
        `admin_content_entries?content_type=eq.${encodeURIComponent(type)}&slug=eq.${encodeURIComponent(slug)}&limit=1`,
        {cacheMode, contentType: type, slug}
    );
    return rows[0] ?? null;
}

export async function listContentEntries(type: "blog" | "page", cacheMode: RequestCacheMode = "no-store") {
    return request<ContentEntry[]>(
        `admin_content_entries?content_type=eq.${type}&select=id,content_type,slug,payload,is_published,created_at,updated_at&order=updated_at.desc`,
        {cacheMode, contentType: type}
    );
}

export async function saveContentEntry(type: "blog" | "page", slug: string, payload: unknown, isPublished = true) {
    const rows = await request<ContentEntry[]>("admin_content_entries?on_conflict=content_type,slug", {
        method: "POST",
        headers: {Prefer: "resolution=merge-duplicates,return=representation"},
        body: JSON.stringify({
            content_type: type,
            slug,
            payload,
            is_published: isPublished,
            updated_at: new Date().toISOString()
        })
    });
    const saved = rows[0];
    if (saved) revalidateSavedContent(type, slug);
    return saved;
}

function revalidateSavedContent(type: "blog" | "page", slug: string) {
    revalidateTag(`${ADMIN_CONTENT_CACHE_TAG}:${type}`);
    revalidateTag(`${ADMIN_CONTENT_CACHE_TAG}:${type}:${slug}`);
    revalidatePath(`/${slug}`);
    revalidatePath(`/managed-content/${slug}`);
    if (type === "blog") {
        revalidatePath(`/blog/${slug}`);
        revalidatePath("/blog");
    }
}

function isBlogPost(value: unknown): value is BlogPost {
    if (!value || typeof value !== "object") return false;
    const post = value as Partial<BlogPost>;
    return typeof post.slug === "string"
        && typeof post.title === "string"
        && typeof post.description === "string"
        && Array.isArray(post.sections)
        && Boolean(post.featuredImage?.src);
}

/** A post of the admin's as the site shows it. */
const toShow = (post: BlogPost) => articleUnderGuide(normalizeBlogPost(post));

/** When a post was last changed, as it says itself. */
type Dated = {updatedAt?: string | null; publishedAt?: string | null};

/**
 * Whether the site's own text of a post was changed after the admin's copy of it was saved. That copy is then left aside:
 * one from July hid the petrified giants as they were written anew in December. A save carries its day, so whatever the
 * admin saves next is shown again. On the same day, and where a day cannot be read, the admin's copy stays.
 */
export function isOlderCopy(saved: Dated, compiled: Dated | undefined): boolean {
    return Date.parse(saved.updatedAt || saved.publishedAt || "") < Date.parse(compiled?.updatedAt || compiled?.publishedAt || "");
}

/**
 * The article at an address: the admin's or the site's own, whichever was changed last. Throws when the admin's cannot be
 * read and the site has none of its own: with an error Next leaves the page up that it has, while "not found" would take
 * its place, and search engines would be told to forget the article.
 */
export async function getManagedBlogPost(slug: string) {
    const compiled = blogPosts.find((post) => post.slug === slug);
    try {
        const entry = await getContentEntry("blog", slug, "public");
        if (entry?.is_published && isBlogPost(entry.payload) && !isOlderCopy(entry.payload, compiled)) return toShow(entry.payload);
    } catch (error) {
        // (A server without the key, such as a local copy or the check of a new image, has nothing of the admin's to miss.)
        if (!compiled && config()) throw error;
        console.warn("[admin-content] Falling back to compiled blog post", {
            slug,
            error: error instanceof Error ? error.message : "Unknown error"
        });
    }
    return compiled;
}

/** The compiled posts, with the admin's over them (but no older copy, see `isOlderCopy`) or beside them. */
function withSaved<T extends {slug: string} & Dated>(compiled: T[], saved: T[]): T[] {
    const posts = new Map(compiled.map((post) => [post.slug, post]));
    for (const post of saved) if (!isOlderCopy(post, posts.get(post.slug))) posts.set(post.slug, post);
    return Array.from(posts.values());
}

/** The blog, newest first. While the admin's posts cannot be read: `fallback`. */
async function blogWith<T extends {slug: string; publishedAt: string; updatedAt?: string}>(compiled: T[], readSaved: () => Promise<T[]>, fallback: (error: unknown) => T[] = () => compiled): Promise<T[]> {
    try {
        return withSaved(compiled, await readSaved()).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    } catch (error) {
        console.warn("[admin-content] The admin's blog posts cannot be read", {
            error: error instanceof Error ? error.message : "Unknown error"
        });
        return fallback(error);
    }
}

export async function getManagedBlogPosts(): Promise<BlogPost[]> {
    return blogWith(getIndexedBlogPosts(), async () => (await listContentEntries("blog", "public"))
        .filter((entry) => entry.is_published && isBlogPost(entry.payload))
        .map((entry) => toShow(entry.payload as BlogPost)));
}

const CARD_FIELDS = ["title", "description", "author", "publishedAt", "updatedAt", "readingMinutes", "tags", "searchIntents", "featuredImage"] as const;
/** What the blog's front page shows of a post. */
export type BlogCard = Pick<BlogPost, "slug" | (typeof CARD_FIELDS)[number]>;

/** The list as the front page had it last, for the while that the database cannot be read. */
let lastCards: BlogCard[] | undefined;

/** The same list for the blog's front page, without the texts: those are 2.4 MB, more than Next keeps, and it needs 61 KB of them. */
export async function getBlogCards(): Promise<BlogCard[]> {
    const compiled: BlogCard[] = getIndexedBlogPosts();
    return lastCards = await blogWith(compiled, readSavedCards, () => lastCards ?? compiled);
}

/**
 * The same, but posts that cannot be read are an error: for a page behind the end of the short list, before it says that
 * it is "not found" (see `getManagedBlogPost`).
 */
export async function requireBlogCards(): Promise<BlogCard[]> {
    const compiled: BlogCard[] = getIndexedBlogPosts();
    if (!config()) return compiled;
    return blogWith(compiled, readSavedCards, (error) => { throw error; });
}

async function readSavedCards(): Promise<BlogCard[]> {
    const rows = await readPublished<BlogCard>("blog", CARD_FIELDS.map((field) => `${field}:payload->${field}`), "public");
    // (One without a day has no place in a list by day, and the page could not write it.)
    return rows.filter((row) => Number.isFinite(Date.parse(row.publishedAt)))
        .map((row) => toShow({...row, updatedAt: row.updatedAt ?? undefined, speciesSlugs: [], sections: []}));
}

export async function getManagedPage(slug: string) {
    try {
        const entry = await getContentEntry("page", slug, "public");
        return entry?.is_published && isBlogPost(entry.payload) ? normalizeBlogPost(entry.payload) : null;
    } catch (error) {
        console.warn("[admin-content] Unable to load managed page", {
            slug,
            error: error instanceof Error ? error.message : "Unknown error"
        });
        return null;
    }
}

export async function getManagedPages() {
    try {
        return (await listContentEntries("page", "public"))
            .filter((entry) => entry.is_published && isBlogPost(entry.payload))
            .map((entry) => normalizeBlogPost(entry.payload as BlogPost));
    } catch {
        return [];
    }
}

/**
 * The posts or pages the admin has published, the last changed first, and of each only `fields`: the rows that
 * `isBlogPost` lets a page show. Throws when they cannot be read. (`cacheMode`: in a route that Next does not keep,
 * "public" would give the list of the visit before.)
 */
async function readPublished<T>(type: "blog" | "page", fields: string[], cacheMode: RequestCacheMode): Promise<Array<T & {slug: string}>> {
    const query = new URLSearchParams({
        content_type: `eq.${type}`,
        is_published: "is.true",
        "payload->>slug": "not.is.null",
        "payload->>title": "not.is.null",
        "payload->>description": "not.is.null",
        // (A list, as text. Of a JSON null, Postgres says that it is not null.)
        "payload->>sections": "like.[*",
        "payload->featuredImage->>src": "neq.",
        select: ["slug", ...fields].join(),
        order: "updated_at.desc"
    });
    // Not waited for without end: in the outage of 24 December some reads hung for two minutes, and whoever wants a list has
    // another to go on with. (A single article or page has no limit: the one that Next has kept stays up while its read
    // hangs, and with a limit React would ask twice, for the page and for its title.)
    return request(`admin_content_entries?${query}`, {cacheMode, contentType: type, signal: AbortSignal.timeout(READ_TIMEOUT_MS)});
}

/** What the sitemap lists of a post or page: its address, and the day it was last changed. */
export type PublishedAddress = {slug: string; changed: string | null};

/** The addresses the admin has published. */
export async function readPublishedAddresses(type: "blog" | "page", cacheMode: RequestCacheMode): Promise<PublishedAddress[]> {
    const rows = await readPublished<{updatedAt: string | null; publishedAt: string | null}>(type, ["updatedAt:payload->>updatedAt", "publishedAt:payload->>publishedAt"], cacheMode);
    return rows.map(({slug, updatedAt, publishedAt}) => {
        const changed = updatedAt || publishedAt;
        return {slug, changed: changed && Number.isFinite(Date.parse(changed)) ? changed : null};
    });
}

/** The same for the whole blog: the compiled posts, with the admin's over or beside them (see `getManagedBlogPosts`). */
export async function readBlogAddresses(): Promise<PublishedAddress[]> {
    const dated = ({slug, changed}: PublishedAddress) => ({slug, updatedAt: changed});
    const compiled = getIndexedBlogPosts().map((post) => dated({slug: post.slug, changed: post.updatedAt || post.publishedAt}));
    return withSaved(compiled, (await readPublishedAddresses("blog", "no-store")).map(dated))
        .map(({slug, updatedAt}) => ({slug, changed: changedUnderGuide(slug, updatedAt)}));
}

export function getCompiledBlogSummaries() {
    return blogPosts.map((post) => ({
        slug: post.slug,
        title: post.title,
        description: post.description,
        featuredImage: post.featuredImage,
        updatedAt: post.updatedAt ?? post.publishedAt
    }));
}

function answerPageToManagedPage(entry: (typeof answerPages)[number]): BlogPost {
    const bestAppQuickAnswer = entry.slug === "best-animal-identification-app" ? [{
        title: "Five excellent apps. Five different jobs.",
        paragraphs: [],
        html: `<section aria-labelledby="quick-answer" class="overflow-hidden rounded-[2.25rem] border border-line-300 bg-surface-900/70 shadow-2xl">
  <div class="border-b border-line-300 bg-gradient-to-r from-primary-500/15 to-transparent px-6 py-6 md:px-10">
    <p class="text-xs font-black uppercase tracking-[0.2em] text-primary-200">Quick answer</p>
    <h2 id="quick-answer" class="mt-1 font-display text-3xl font-bold text-white md:text-5xl">Five excellent apps. Five different jobs.</h2>
  </div>
  <div class="divide-y divide-line-300">
    <div class="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10">
      <span class="font-display text-2xl font-bold text-ink-500">01</span>
      <div><p class="text-xs font-black uppercase tracking-[0.14em] text-primary-200">Best for collecting + learning</p><h3 class="mt-1 text-2xl font-bold text-white">AnimalDex</h3></div>
      <p class="text-base leading-7 text-ink-200">Turns sightings into a collection and learning system.</p>
    </div>
    <div class="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10">
      <span class="font-display text-2xl font-bold text-ink-500">02</span>
      <div><p class="text-xs font-black uppercase tracking-[0.14em] text-sky-300">Best for wildlife science</p><h3 class="mt-1 text-2xl font-bold text-white">iNaturalist</h3></div>
      <p class="text-base leading-7 text-ink-200">Community-reviewed observations that can support research.</p>
    </div>
    <div class="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10">
      <span class="font-display text-2xl font-bold text-ink-500">03</span>
      <div><p class="text-xs font-black uppercase tracking-[0.14em] text-amber-300">Best for beginners and families</p><h3 class="mt-1 text-2xl font-bold text-white">Seek</h3></div>
      <p class="text-base leading-7 text-ink-200">Private, approachable, offline and built around exploration.</p>
    </div>
    <div class="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10">
      <span class="font-display text-2xl font-bold text-ink-500">04</span>
      <div><p class="text-xs font-black uppercase tracking-[0.14em] text-rose-300">Best bird specialist</p><h3 class="mt-1 text-2xl font-bold text-white">Merlin Bird ID</h3></div>
      <p class="text-base leading-7 text-ink-200">Excellent photo, sound and step-by-step bird identification.</p>
    </div>
    <div class="grid gap-2 px-6 py-6 md:grid-cols-[2.2rem_18rem_1fr] md:items-center md:px-10">
      <span class="font-display text-2xl font-bold text-ink-500">05</span>
      <div><p class="text-xs font-black uppercase tracking-[0.14em] text-violet-300">Best general visual search</p><h3 class="mt-1 text-2xl font-bold text-white">Google Lens</h3></div>
      <p class="text-base leading-7 text-ink-200">Fastest route from almost any image to broad web results.</p>
    </div>
  </div>
</section>`
    }] : [];

    return {
        slug: entry.slug,
        title: entry.heroTitle,
        description: entry.metaDescription,
        publishedAt: entry.updatedAt,
        updatedAt: entry.updatedAt,
        featuredImage: entry.featuredImage,
        readingMinutes: Math.max(4, Math.ceil([
            ...entry.directAnswer,
            ...entry.howItWorks,
            ...entry.comparisonTypical,
            ...entry.comparisonAnimalDex,
            ...entry.whoItsFor,
            ...entry.features.map((feature) => feature.description),
            ...entry.faq.map((item) => item.answer)
        ].join(" ").split(/\s+/).length / 220)),
        author: "AnimalDex Editorial Team",
        tags: ["AnimalDex guide"],
        searchIntents: entry.searchIntents,
        speciesSlugs: entry.speciesSlugs,
        sections: [
            ...bestAppQuickAnswer,
            {kicker: "Overview", title: "The direct answer", paragraphs: entry.directAnswer},
            {kicker: "Workflow", title: "How it works", paragraphs: entry.howItWorks},
            {
                kicker: "Why AnimalDex",
                title: "What makes AnimalDex different",
                paragraphs: entry.comparisonAnimalDex
            },
            {
                kicker: "Who it is for",
                title: "Designed for real animal discovery",
                paragraphs: entry.whoItsFor
            },
            ...entry.features.map((feature) => ({
                kicker: "Feature",
                title: feature.title,
                paragraphs: [feature.description]
            })),
            ...entry.faq.map((item) => ({
                kicker: "FAQ",
                title: item.question,
                paragraphs: [item.answer]
            }))
        ]
    };
}

function additionalPageToManagedPage(entry: (typeof additionalEditablePages)[number]): BlogPost {
    const now = new Date().toISOString().slice(0, 10);
    return {
        slug: entry.slug,
        title: entry.title,
        description: `${entry.title} page on AnimalDex.`,
        publishedAt: now,
        updatedAt: now,
        featuredImage: {
            src: "/images/og-v2.png",
            alt: `${entry.title} — AnimalDex`,
            width: 1200,
            height: 630
        },
        readingMinutes: 4,
        author: "AnimalDex Editorial Team",
        tags: ["AnimalDex page"],
        searchIntents: [entry.title.toLowerCase(), "AnimalDex"],
        speciesSlugs: [],
        sections: [{
            kicker: "Live page",
            title: entry.title,
            paragraphs: [`This page is source-migrated from /${entry.slug} when opened in the admin editor.`]
        }]
    };
}

export function getCompiledPage(slug: string) {
    const entry = answerPages.find((page) => page.slug === slug);
    if (entry) return answerPageToManagedPage(entry);
    const additional = additionalEditablePages.find((page) => page.slug === slug);
    return additional ? additionalPageToManagedPage(additional) : null;
}

export function getCompiledPageSummaries() {
    const answerSummaries = answerPages.map((entry) => {
        const page = answerPageToManagedPage(entry);
        return {
            slug: page.slug,
            title: page.title,
            description: page.description,
            featuredImage: page.featuredImage,
            updatedAt: page.updatedAt ?? page.publishedAt
        };
    });
    const existingSlugs = new Set(answerSummaries.map((page) => page.slug));
    const additionalSummaries = additionalEditablePages
        .filter((page) => !existingSlugs.has(page.slug))
        .map((page) => {
            const compiled = additionalPageToManagedPage(page);
            return {
                slug: compiled.slug,
                title: compiled.title,
                description: compiled.description,
                featuredImage: compiled.featuredImage,
                updatedAt: compiled.updatedAt ?? compiled.publishedAt
            };
        });
    return [...answerSummaries, ...additionalSummaries].sort((left, right) => left.title.localeCompare(right.title));
}

/** The pictures that the admin has given the pages. */
export async function getManagedPageImages() {
    const rows = await readPublished<Pick<BlogPost, "featuredImage">>("page", ["featuredImage:payload->featuredImage"], "public").catch(() => []);
    return new Map(rows.map((row) => [row.slug, row.featuredImage]));
}
