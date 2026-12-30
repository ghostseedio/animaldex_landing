import StoreLinks from "@/app/[locale]/(composited)/_components/store-links";
import FactsLine from "@/app/[locale]/(composited)/blog/_components/facts-line";

type ArticleAppCtaProps = {
    title: string;
    description: string;
    supportItems?: string[];
};

/** The app, offered once on a page of the blog: what it is for, the stores, and what is in it in one line. */
export default function ArticleAppCta({title, description, supportItems = []}: ArticleAppCtaProps) {
    return (
        <section>
            <h2 className="part-title">{title}</h2>
            <p className="part-intro">{description}</p>
            <StoreLinks className="!mt-5 !justify-start" />
            {supportItems.length ? <FactsLine facts={supportItems} className="mt-3 text-[0.9375rem] leading-6 text-ink-300" /> : null}
        </section>
    );
}
