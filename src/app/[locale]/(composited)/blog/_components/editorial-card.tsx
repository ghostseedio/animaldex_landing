import Image from "next/image";
import type {ReactNode} from "react";
import Link from "@/app/[locale]/_components/link";
import {hasImage, isProductRender} from "@/app/[locale]/(composited)/blog/_components/article-media";
import type {ContentImage} from "@/data/content-schema";

type PostPictureProps = {
    image: ContentImage;
    width: number;
    height: number;
    sizes?: string;
    priority?: boolean;
    className?: string;
};

/** A post's picture. A photo fills its box; one of the site's own drawings is shown whole. */
export function PostPicture({image, className = "", ...rest}: PostPictureProps) {
    return <Image src={image.src} alt={image.alt ?? ""} {...rest} className={`${className} ${isProductRender(image) ? "!object-contain" : ""}`.trim() || undefined} />;
}

export type PostTile = {
    slug: string;
    title: string;
    description: string;
    image?: ContentImage | null;
    /** What it is about, its day and how long it takes to read. */
    note: ReactNode;
};

/** Posts as pictures with a name and two lines, each one link. The look is said once, on the list. */
export default function PostTiles({posts, className = ""}: {posts: PostTile[]; className?: string}) {
    return (
        <ul className={`tiles tiles-photo md:grid-cols-3 lg:gap-y-8 [&_h3+p]:line-clamp-2 [&_p+p]:!mt-1 [&_p+p]:!text-[0.8125rem] [&_p+p]:!leading-5 [&_p+p]:first-letter:uppercase [&_p>span]:inline-block ${className}`}>
            {posts.map((post) => (
                <li key={post.slug}>
                    <Link href={`/blog/${post.slug}`}>
                        {/* (Asked for at the size of its tile, not with a list of thirteen sizes.) */}
                        {hasImage(post.image) ? <PostPicture image={post.image} width={320} height={240} /> : null}
                        <h3>{post.title}</h3>
                        <p>{post.description}</p>
                        <p>{post.note}</p>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
