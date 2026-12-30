import Link from "@/app/[locale]/_components/link";

type TakeBridgeProps = {
    eyebrow: string;
    body: string;
    cta: string;
    href: string;
};

/** "The usual answer, or the lion's?": the way from a search landing into an animal's take, and the page's first button. */
export default function TakeBridge({eyebrow, body, cta, href}: TakeBridgeProps) {
    return (
        <div className="flex max-w-[44rem] flex-col items-start text-[1.0625rem] leading-7">
            <p className="font-semibold text-white">{eyebrow}</p>
            <p className="text-ink-200">{body}</p>
            <Link href={href} className="btn btn-main mt-4">{cta}</Link>
        </div>
    );
}
