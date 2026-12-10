import {build} from "esbuild";
const r = await build({entryPoints:["src/app/[locale]/(composited)/ark/ark-view.tsx"],bundle:true,write:false,metafile:true,minify:true,format:"esm",platform:"browser",outdir:"/tmp/pwl",jsx:"automatic",external:["react","react-dom","next","next/*","@formatjs/*"],loader:{".json":"json",".svg":"empty",".css":"empty",".glsl":"text"},logLevel:"silent"});
const inputs=r.metafile.inputs; const out=Object.values(r.metafile.outputs).find(o=>o.entryPoint)!;
const start=Object.keys(inputs).find(p=>p.endsWith("ark-view.tsx"))!;
const seen=new Set([start]); const q=[start];
while(q.length){const p=q.shift()!; for(const i of inputs[p]?.imports??[]){ if(i.kind!=="import-statement"||i.external||seen.has(i.path))continue; seen.add(i.path); q.push(i.path);}}
for (const p of [...seen].map(p=>[out.inputs[p]?.bytesInOutput??0,p] as const).sort((a,b)=>b[0]-a[0]).slice(15,60)) console.log(p[0], p[1]);
