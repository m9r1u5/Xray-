import json,numpy as np
o=json.load(open('/home/claude/ref/oa/oa.json'));b=open('/home/claude/ref/oa/oa.bin','rb').read()
def g(s,n):a,c,k=o[s][n];return np.frombuffer(b,'<f4',c*3,a).reshape(-1,3).astype(float),np.frombuffer(b,'<u4',k,a+c*12).reshape(-1,3)
