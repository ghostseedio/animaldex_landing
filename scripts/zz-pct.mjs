import sharp from "sharp";
for (const f of process.argv.slice(2)) {
  const {data, info} = await sharp(f).raw().toBuffer({resolveWithObject: true});
  const L = [], R = [], G = [], B = [];
  for (let y = Math.floor(info.height / 2); y < info.height; y++) for (let x = Math.floor(info.width*0.3); x < info.width; x++) { const i = (y * info.width + x) * info.channels; L.push([0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2], data[i], data[i+1], data[i+2]]); }
  L.sort((a, b) => a[0] - b[0]);
  const q = (p) => L[Math.floor(L.length * p)][0].toFixed(1);
  const top = L.slice(Math.floor(L.length * 0.8)); const avg = (k) => (top.reduce((s, v) => s + v[k], 0) / top.length).toFixed(1);
  console.log(f.split("/").slice(-3)[0], "p20", q(0.2), "p50", q(0.5), "p80", q(0.8), "p95", q(0.95), "top20 rgb", avg(1), avg(2), avg(3));
}
