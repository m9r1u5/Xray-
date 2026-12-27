import fs from 'fs';import {MeshoptSimplifier as Z} from 'meshoptimizer';await Z.ready;
const f=n=>{const b=fs.readFileSync(n);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};
const [r]=Z.simplify(new Uint32Array(f('s.i')),new Float32Array(f('s.v')),3,+process.argv[2]*3,1,['ErrorAbsolute']);fs.writeFileSync('s.o',Buffer.from(r.buffer,r.byteOffset,r.byteLength));
