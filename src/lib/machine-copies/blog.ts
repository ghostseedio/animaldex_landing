/**
 * An article as Markdown, read the way its page reads it (Next keeps the answer of the database for five minutes, or
 * until the admin saves the article): the admin's version, else the one in the repository, and an error when the
 * database cannot be read and the repository has none, because "there is no such article" would be wrong. Server only,
 * like the reader.
 */
import {lessonForArticle} from "@/data/symbolism-articles";
import {getBlogCards, getManagedBlogPost} from "@/lib/admin-content";
import {articleCopy} from "@/lib/machine-copies/articles";
import {pageUrl, quoteLine} from "@/lib/machine-copies/links";
import {day, link, list, markdownDocument, section, sentence} from "@/lib/machine-copies/markdown";

export async function blogCopy(slug: string): Promise<string | null> {
    const post = await getManagedBlogPost(slug);
    return post ? articleCopy(post, await lessonForArticle(post.slug)) : null;
}

/** "/blog.md": every article, the newest first, read the way the blog's front page reads them. */
export async function articlesListCopy(): Promise<string> {
    const posts = [...await getBlogCards()].sort((left, right) => right.publishedAt.localeCompare(left.publishedAt));
    const url = pageUrl("/blog");
    const title = "Articles on AnimalDex";
    return markdownDocument(
        {title, url, type: "index", guides: posts.length, updated: day(posts[0]?.publishedAt)},
        title,
        `Every article on AnimalDex, ${posts.length} in all, the newest first. Add .md to a link for the article as plain text.`,
        list(posts.map((post) => `${day(post.publishedAt) ?? ""} ${link(post.title, pageUrl(`/blog/${post.slug}`))}: ${sentence(post.description)}`.trim())),
        section("Source", `Text: AnimalDex. ${quoteLine(url)}`)
    );
}
