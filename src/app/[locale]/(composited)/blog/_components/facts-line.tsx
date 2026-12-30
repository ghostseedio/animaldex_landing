import {Fragment, type ReactNode} from "react";

/** A line of short facts. Each stays in one piece, with the dot at its end and never at the start of a line. */
export default function FactsLine({facts, className}: {facts: ReactNode[]; className?: string}) {
    return (
        <p className={className}>
            {facts.map((fact, index) => (
                <Fragment key={index}>
                    <span className="inline-block">{fact}{index < facts.length - 1 ? " ·" : null}</span>{" "}
                </Fragment>
            ))}
        </p>
    );
}
