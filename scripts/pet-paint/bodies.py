import json,sys,os,shutil
H='/Users/lennybeadle/AnimalDex-work/pet-look/'; W='/Users/lennybeadle/AnimalDex-work/wt/pet-look-web/'
slugs=sys.argv[1:] or sorted(f[:-5] for f in os.listdir(H+'maps') if f.endswith('.webp'))
M=json.load(open(H+'live/manifest.json'))['models']; import hashlib
from PIL import Image
o=W+'public/ark/assets/v1/paint/'; shutil.rmtree(o,ignore_errors=True); os.makedirs(o); rows=[]
for s in slugs:
    b=open(H+f'maps/{s}.webp','rb').read(); h=hashlib.sha256(b).hexdigest()[:12]; shutil.copy(H+f'maps/{s}.webp',o+f'{s}.{h}.webp'); rows.append(f'    "{s}": {{model: "{M[s]}", map: "{h}"}}')
open(W+'src/ark-scene/pet-paint-bodies.ts','w').write('''/**
 * The cat and dog bodies a pet can be painted on (`pet-paint.ts`): the published model version each paint map was made from
 * (`scripts/pet-paint/bake.py`), and the map's own hash in its file name (`public/ark/assets/v1/paint/<slug>.<map>.webp`).
 * A body whose model is published again draws its own skin until its map is made again. No three.js here: the decoder reads it.
 */
export const PAINT_BODIES: Readonly<Record<string, {model: string; map: string}>> = {
'''+',\n'.join(rows)+'\n};\n')
print(len(rows),sum(os.path.getsize(o+f) for f in os.listdir(o))/1e6,'MB')
