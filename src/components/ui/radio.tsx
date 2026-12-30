"use client";

import {useEffect, useRef, type InputHTMLAttributes} from "react";

/**
 * The browser's own radio button.
 *
 * As it takes over a page from the server, the React inside this Next (13.5) ticks and unticks every button of a group
 * in turn, and that takes the mark off the chosen one: the group then looks, and reads to a screen reader, as if nothing
 * were chosen. The chosen one is ticked again here.
 */
export default function Radio({checked, ...props}: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
    const button = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (checked && button.current) button.current.checked = true;
    }, [checked]);
    return <input {...props} ref={button} type="radio" checked={checked} />;
}
