// Local recording only: the Deno standard library's base64, in Node.
export const decodeBase64 = (text: string): Uint8Array => new Uint8Array(Buffer.from(text, "base64"));
export const encodeBase64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");
