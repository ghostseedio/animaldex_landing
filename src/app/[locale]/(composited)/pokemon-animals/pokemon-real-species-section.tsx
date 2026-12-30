import Link from "@/app/[locale]/_components/link";
import SpeciesPicture from "@/app/[locale]/(composited)/animals/species-picture";
import type {PokemonRealSpecies} from "@/app/[locale]/(composited)/pokemon-animals/pokemon-entry-content";

/** The look of a list of facts: the name beside what it is, a hairline between them. */
export const FACTS = "rows [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:gap-4 [&>div]:py-3 md:[&>div]:grid-cols-[11rem_minmax(0,1fr)] [&_dd]:text-ink-100 [&_dt]:text-ink-300";

/** "Meet the real <animal>": database facts for one species a Pokémon is paired with. */
export default function PokemonRealSpeciesSection({species}: {species: PokemonRealSpecies}) {
    return (
        <section className="flex max-w-3xl flex-col gap-6 text-lg leading-8 text-ink-200 [&_h3]:part-title-sm [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
            <div className="flex items-center gap-4">
                <Link href={species.animalHref} aria-label={`${species.name} field guide`} className="shrink-0">
                    <SpeciesPicture
                        slug={species.slug}
                        alt={species.name}
                        className="h-[96px] w-[96px] rounded-control bg-white/[0.06]"
                        sizes="96px"
                        imageClassName="object-contain p-2"
                    />
                </Link>
                <div className="min-w-0">
                    <h2 className="part-title">Meet the real {species.name}</h2>
                    {species.scientificName ? <p className="text-base italic text-ink-300">{species.scientificName}</p> : null}
                </div>
            </div>

            {species.summary ? <p>{species.summary}</p> : null}

            {species.identification.length > 0 ? (
                <div>
                    <h3>How to recognize it</h3>
                    <ul>{species.identification.map((item) => <li key={item}>{item}</li>)}</ul>
                </div>
            ) : null}

            {species.facts.length > 0 ? (
                <div>
                    <h3>Real {species.name} facts</h3>
                    <ul>{species.facts.map((item) => <li key={item}>{item}</li>)}</ul>
                </div>
            ) : null}

            {species.diet || species.lifespan || species.predators ? (
                <dl className={`text-base leading-7 ${FACTS}`}>
                    {species.diet ? <div><dt>Diet</dt><dd>{species.diet}</dd></div> : null}
                    {species.lifespan ? <div><dt>Lifespan</dt><dd>{species.lifespan}</dd></div> : null}
                    {species.predators ? <div><dt>Predators and threats</dt><dd>{species.predators}</dd></div> : null}
                </dl>
            ) : null}

            {species.stats.length > 0 ? (
                <div>
                    <p className="text-base text-ink-300">AnimalDex stats for the {species.name}, out of 100</p>
                    <dl className="mt-3 flex flex-col gap-2 text-base [&>div]:grid [&>div]:grid-cols-[7rem_minmax(0,1fr)] [&>div]:gap-4 [&_dd]:grid [&_dd]:grid-cols-[minmax(0,1fr)_2rem] [&_dd]:items-center [&_dd]:gap-3 [&_dd]:tabular-nums [&_dd]:text-ink-100">
                        {species.stats.map((stat) => (
                            <div key={stat.label}>
                                <dt>{stat.label}</dt>
                                <dd><meter className="meter" min={0} max={100} value={stat.value} aria-label={stat.label}>{stat.value}/100</meter> {stat.value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            ) : null}

            <ul className="!mt-0 flex !list-none flex-wrap gap-x-6 gap-y-2 !pl-0 text-base">
                <li><Link href={species.animalHref} className="link">{species.name} field guide</Link></li>
                {species.lessonHref ? <li><Link href={species.lessonHref} className="link">What the {species.name} teaches</Link></li> : null}
            </ul>
        </section>
    );
}
