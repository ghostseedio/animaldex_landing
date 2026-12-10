import sharp from "sharp";
const [a, b, out, la, lb] = process.argv.slice(2);
const W = 1280, H = 720, s = 0.5;
const label = (t) => Buffer.from(`<svg width="${W * s}" height="34" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="rgba(0,0,0,.7)"/><text x="8" y="23" font-family="Helvetica" font-size="17" fill="#fff">${t}</text></svg>`);
const A = await sharp(a).resize(W * s, H * s).toBuffer();
const B = await sharp(b).resize(W * s, H * s).toBuffer();
await sharp({create: {width: W, height: H * s, channels: 3, background: "#000"}}).composite([{input: A, left: 0, top: 0}, {input: B, left: W * s, top: 0}, {input: label(la), left: 0, top: 0}, {input: label(lb), left: W * s, top: 0}]).png().toFile(out);
console.log("ok");
