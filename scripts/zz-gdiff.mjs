import sharp from "sharp";
const [a, b] = process.argv.slice(2);
const A = await sharp(a).raw().ensureAlpha().toBuffer({resolveWithObject: true});
const B = await sharp(b).raw().ensureAlpha().toBuffer({resolveWithObject: true});
const {width: W, height: H} = A.info; const G = 8;
const rows = [];
for (let gy = 0; gy < G; gy++) { const r = [];
  for (let gx = 0; gx < G; gx++) { let s = [0,0,0], n = 0, l = 0;
    for (let y = Math.floor(gy*H/G); y < Math.floor((gy+1)*H/G); y += 2) for (let x = Math.floor(gx*W/G); x < Math.floor((gx+1)*W/G); x += 2) {
      const i = (y*W+x)*4; for (let c = 0; c < 3; c++) s[c] += B.data[i+c]-A.data[i+c]; l += A.data[i]+A.data[i+1]+A.data[i+2]; n++; }
    r.push(`${(s[0]/n).toFixed(0)},${(s[1]/n).toFixed(0)},${(s[2]/n).toFixed(0)}@${(l/n/3).toFixed(0)}`); }
  rows.push(r.join(" ")); }
console.log(W, H); console.log(rows.join("\n"));
