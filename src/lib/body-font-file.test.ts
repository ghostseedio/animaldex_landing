import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {brotliDecompressSync} from "node:zlib";

// The body font is fetched ahead of the first text on every page: it holds the weights the site sets, and no more.

const fonts = readFileSync(path.join(process.cwd(), "src/app/fonts.ts"), "utf8");
const declared = /path: "\.\/(font-files\/inter[^"]+)",\s*weight: "(\d+) (\d+)"/.exec(fonts);
assert.ok(declared, "src/app/fonts.ts declares the body font with its weights");
const file = readFileSync(path.join(process.cwd(), "src/app", declared[1]));

/** The tables of a WOFF2 file as stored (https://www.w3.org/TR/WOFF2/#table_dir_format); `cmap` and `fvar` are kept as they are. */
function tables(woff2: Buffer): Map<string, Buffer> {
    assert.equal(woff2.toString("latin1", 0, 4), "wOF2");
    let at = 48;
    const base128 = () => {
        let value = 0;
        for (;;) {
            const byte = woff2[at++];
            value = value * 128 + (byte & 127);
            if (byte < 128) return value;
        }
    };
    const known = "cmap,head,hhea,hmtx,maxp,name,OS/2,post,cvt ,fpgm,glyf,loca,prep,CFF ,VORG,EBDT,EBLC,gasp,hdmx,kern,LTSH,PCLT,VDMX,vhea,vmtx,BASE,GDEF,GPOS,GSUB,EBSC,JSTF,MATH,CBDT,CBLC,COLR,CPAL,SVG ,sbix,acnt,avar,bdat,bloc,bsln,cvar,fdsc,feat,fmtx,fvar,gvar,hsty,just,lcar,mort,morx,opbd,prop,trak,Zapf,Silf,Glat,Gloc,Feat,Sill".split(",");
    const directory = Array.from({length: woff2.readUInt16BE(12)}, () => {
        const flags = woff2[at++];
        const tag = (flags & 63) === 63 ? woff2.toString("latin1", at, (at += 4)) : known[flags & 63];
        const length = base128();
        const transformed = tag === "glyf" || tag === "loca" ? flags >> 6 !== 3 : flags >> 6 !== 0;
        return {tag, length: transformed ? base128() : length};
    });
    const data = brotliDecompressSync(woff2.subarray(at, at + woff2.readUInt32BE(20)));
    let offset = 0;
    return new Map(directory.map(({tag, length}) => [tag, data.subarray(offset, (offset += length))]));
}

test("the body font file carries the declared weights and no others", () => {
    const fvar = tables(file).get("fvar");
    assert.ok(fvar);
    assert.equal(fvar.readUInt16BE(8), 1, "one axis: the weight");
    const axis = fvar.readUInt16BE(4);
    assert.equal(fvar.toString("latin1", axis, axis + 4), "wght");
    assert.deepEqual([fvar.readInt32BE(axis + 4) / 65536, fvar.readInt32BE(axis + 12) / 65536], [Number(declared[2]), Number(declared[3])]);
    assert.ok(file.length < 34_000, `${file.length} bytes: every page waits beside this file`);
});

test("it still has every letter the site's Latin languages use", () => {
    const cmap = tables(file).get("cmap");
    assert.ok(cmap);
    const has = new Set<number>();
    for (let i = 0; i < cmap.readUInt16BE(2); i++) {
        const sub = cmap.subarray(cmap.readUInt32BE(4 + i * 8 + 4));
        if (sub.readUInt16BE(0) !== 4) continue;
        const twice = sub.readUInt16BE(6);
        for (let s = 0; s < twice; s += 2) {
            for (let code = sub.readUInt16BE(16 + twice + s); code <= sub.readUInt16BE(14 + s) && code < 0xffff; code++) has.add(code);
        }
    }
    const missing = Array.from("AZaz09 áàâãäåæçéèêëíìîïñóòôõöøœßúùûüýÿÁÉÍÑÓÚÇ¿¡«»“”‘’–—…•·€£©®™×°").filter((letter) => !has.has(letter.codePointAt(0)!));
    assert.deepEqual(missing, []);
});
