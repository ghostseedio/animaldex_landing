/**
 * A copy of an answer never closes the answer it was made of.
 *
 * When one page asks the same question twice, React keeps the answer and hands each asker a copy (`response.clone()`). Node 22.13.0
 * ties the KEPT answer to its newest copy: once that copy is read and thrown away, the next clean-up of the memory closes the kept
 * one too, and the next copy fails ("Response.clone: Body has already been consumed"). Hardly any reader says so: it goes on with
 * nothing. A page asks several times who is signed in, so now and then the answer was "nobody", and people saw their own profile
 * without "This week" and "Profile views", or "Follow" on somebody they follow already (found on 30 December 2026).
 *
 * So an answer holds its newest copy for as long as it is there itself. Installed once, when the server starts
 * (src/instrumentation.ts). Next 15 goes around the same fault with a way of its own to copy; newer versions of Node do not have it.
 */

type Clone = Response["clone"];

/** `clone`, with the newest copy held by its answer. (The one before it needs no holding: a new copy gives the answer a new stream.) */
export function holdsItsCopy(clone: Clone): Clone {
    const newest = new WeakMap<Response, Response>();
    return function (this: Response) {
        const copy = clone.call(this);
        newest.set(this, copy);
        return copy;
    };
}

type Installed = typeof globalThis & {__adexResponseCopies?: true};

/** Every answer the server reads from now on, once per process. */
export function installResponseCopies(): void {
    const scope = globalThis as Installed;
    if (scope.__adexResponseCopies) return;
    scope.__adexResponseCopies = true;
    Response.prototype.clone = holdsItsCopy(Response.prototype.clone);
}
