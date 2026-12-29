/**
 * An article as Markdown, read the way its page reads it (Next keeps the answer of the database for five minutes, or
 * until the admin saves the article): the admin's version, else the one in the repository, and an error when the
 * database cannot be read and the repository has none, because "there is no such article" would be wrong. Server only,
 * like the reader.
 */
import {getManagedBlogPost} from "@/lib/admin-content";
import {articleCopy} from "@/lib/machine-copies/articles";

export async function blogCopy(slug: string): Promise<string | null> {
    const post = await getManagedBlogPost(slug);
    return post ? articleCopy(post) : null;
}
