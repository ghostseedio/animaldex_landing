import sharp from "sharp";
const f = process.argv[2];
const {data, info} = await sharp(f).raw().toBuffer({resolveWithObject: true});
let sum = 0, n = 0;
for (let y = Math.floor(info.height / 2); y < info.height; y++) for (let x = 0; x < info.width; x++) { const i = (y * info.width + x) * info.channels; sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]; n++; }
console.log(f.split("/").slice(-3).join("/"), "lower-half luminance", (sum / n).toFixed(1));
