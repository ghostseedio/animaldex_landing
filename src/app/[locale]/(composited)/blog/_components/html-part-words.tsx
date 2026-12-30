import {htmlPartInWords} from "@/lib/html-part-words";

/** A part that a script draws in a frame, in words, for readers that run no scripts. A browser that runs them shows the frame alone. */
export default function HtmlPartWords({title, html}: {title: string; html: string}) {
    const part = htmlPartInWords(title, html);
    if (part.words.length === 0) return null;

    return (
        <noscript>
            <div className="flex flex-col gap-3 p-6 text-base leading-7 text-white">
                {part.title ? <h2 className="text-2xl font-bold">{part.title}</h2> : null}
                {part.words.map((words, index) => {
                    if (words.kind === "heading") return <h3 key={index} className="text-xl font-semibold">{words.text}</h3>;
                    if (words.kind === "text") return <p key={index}>{words.text}</p>;
                    if (words.kind === "list") return <ul key={index}>{words.items.map((item) => <li key={item}>{item}</li>)}</ul>;
                    return (
                        <table key={index} className="text-start">
                            {words.columns.length > 0 ? <thead><tr>{words.columns.map((column) => column ? <th key={column} scope="col">{column}</th> : <td key="corner" />)}</tr></thead> : null}
                            <tbody>{words.rows.map((row) => <tr key={row.join("|")}>{row.map((cell, place) => <td key={place}>{cell}</td>)}</tr>)}</tbody>
                        </table>
                    );
                })}
            </div>
        </noscript>
    );
}
