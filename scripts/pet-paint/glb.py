import json,struct,io,numpy as np
from PIL import Image
CT={5126:np.float32,5125:np.uint32,5123:np.uint16,5121:np.uint8}
class G:
    def __init__(s,f):
        b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; s.j=json.loads(b[20:20+n]); s.B=b[28+n:]
        p=s.j['meshes'][0]['primitives'][0]; a=p['attributes']; s.P=s.acc(a['POSITION']).astype(float); s.N=s.acc(a['NORMAL']).astype(float); s.UV=s.acc(a['TEXCOORD_0']).astype(float)
        s.I=s.acc(p['indices']).reshape(-1,3).astype(int)
        if 'JOINTS_0' in a:
            s.J=s.acc(a['JOINTS_0']).astype(int); s.W=s.acc(a['WEIGHTS_0']).astype(float); s.names=[s.j['nodes'][i]['name'] for i in s.j['skins'][0]['joints']]
            o=np.zeros((len(s.P),len(s.names)))
            for k in range(4): np.add.at(o,(np.arange(len(s.P)),s.J[:,k]),s.W[:,k])
            s.bw=o
    def acc(s,i):
        a=s.j['accessors'][i]; v=s.j['bufferViews'][a['bufferView']]; d=np.dtype(CT[a['componentType']]); n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0); it=d.itemsize*n; st=v.get('byteStride',0) or it
        r=np.frombuffer(s.B,np.uint8,count=st*(a['count']-1)+it,offset=o)
        ix=np.arange(a['count'])[:,None]*st+np.arange(it); return np.frombuffer(r[ix].tobytes(),d).reshape(a['count'],n)
    def img(s):
        v=s.j['bufferViews'][s.j['images'][0]['bufferView']]; o=v.get('byteOffset',0); return Image.open(io.BytesIO(s.B[o:o+v['byteLength']])).convert('RGB')
