/* Tiny ONNX reader + runner for the cut-out model (U2-Net-small, Apache-2.0).
 * Reads the .onnx file itself and runs the few operations this model uses on the TensorFlow.js
 * engine that ships inside face-api. Nothing is downloaded; it all runs on this computer. */
(function(){
  function rd(buf){ // minimal protobuf reader
    const u8=new Uint8Array(buf), dv=new DataView(u8.buffer,u8.byteOffset,u8.byteLength);
    let p=0;
    function varint(){ let r=0,s=0,b; do{ b=u8[p++]; r+= (b&127)*Math.pow(2,s); s+=7; }while(b&128); return r; }
    function fields(start,end){
      const out=[]; p=start;
      while(p<end){
        const key=varint(), f=Math.floor(key/8), t=key&7; let v;
        if(t===0) v=varint();
        else if(t===1){ v=[p,8]; p+=8; }
        else if(t===5){ v=[p,4]; p+=4; }
        else if(t===2){ const n=varint(); v=[p,n]; p+=n; }
        else throw new Error("bad wire type "+t);
        out.push([f,t,v]);
      }
      return out;
    }
    return {u8,dv,fields,varint,pos:()=>p,set:x=>{p=x}};
  }
  function str(R,v){ let s=""; for(let i=0;i<v[1];i++) s+=String.fromCharCode(R.u8[v[0]+i]); return s; }
  function parse(buf){
    const R=rd(buf); const top=R.fields(0,buf.byteLength);
    const g=top.find(x=>x[0]===7)[2];
    const G=R.fields(g[0],g[0]+g[1]);
    const nodes=[], inits={}, outputs=[], inputs=[];
    const tensor=(v)=>{
      const F=R.fields(v[0],v[0]+v[1]); let dims=[],dt=1,name="",raw=null,fd=null,i64=null;
      for(const [f,t,x] of F){
        if(f===1){ if(t===0) dims.push(x); else { const e=x[0]+x[1]; let q=x[0]; R.set(q); while(R.pos()<e) dims.push(R.varint()); } }
        else if(f===2) dt=x;
        else if(f===8) name=str(R,x);
        else if(f===9) raw=x;
        else if(f===4){ fd=new Float32Array(x[1]/4); for(let i=0;i<fd.length;i++) fd[i]=R.dv.getFloat32(x[0]+i*4,true); }
        else if(f===7){ i64=[]; const e=x[0]+x[1]; R.set(x[0]); while(R.pos()<e) i64.push(R.varint()); }
      }
      let data;
      if(dt===1){
        if(raw){ data=new Float32Array(raw[1]/4); for(let i=0;i<data.length;i++) data[i]=R.dv.getFloat32(raw[0]+i*4,true); }
        else data=fd;
      } else if(dt===7){
        if(raw){ data=[]; for(let i=0;i<raw[1]/8;i++){ data.push(Number(R.dv.getBigInt64(raw[0]+i*8,true))); } }
        else data=i64;
      } else data=null;
      return {name,dims,dt,data};
    };
    for(const [f,t,x] of G){
      if(f===1){ // node
        const N={in:[],out:[],op:"",attr:{}};
        for(const [ff,tt,xx] of R.fields(x[0],x[0]+x[1])){
          if(ff===1) N.in.push(str(R,xx)); else if(ff===2) N.out.push(str(R,xx)); else if(ff===4) N.op=str(R,xx);
          else if(ff===5){
            let name="",ty=0,a={};
            for(const [f3,t3,x3] of R.fields(xx[0],xx[0]+xx[1])){
              if(f3===1) name=str(R,x3);
              else if(f3===2) a.f=R.dv.getFloat32(x3[0],true);
              else if(f3===3) a.i=x3;
              else if(f3===4) a.s=str(R,x3);
              else if(f3===5) a.t=tensor(x3);
              else if(f3===7){ a.floats=a.floats||[]; if(t3===2){ for(let i=0;i<x3[1]/4;i++) a.floats.push(R.dv.getFloat32(x3[0]+i*4,true)); } else a.floats.push(R.dv.getFloat32(x3[0],true)); }
              else if(f3===8){ a.ints=a.ints||[]; if(t3===2){ const e=x3[0]+x3[1]; R.set(x3[0]); while(R.pos()<e) a.ints.push(R.varint()); } else a.ints.push(x3); }
              else if(f3===20) ty=x3;
            }
            N.attr[name]=a;
          }
        }
        nodes.push(N);
      } else if(f===5){ const T=tensor(x); inits[T.name]=T; }
      else if(f===12){ for(const [f2,t2,x2] of R.fields(x[0],x[0]+x[1])) if(f2===1) outputs.push(str(R,x2)); }
      else if(f===11){ for(const [f2,t2,x2] of R.fields(x[0],x[0]+x[1])) if(f2===1) inputs.push(str(R,x2)); }
    }
    return {nodes,inits,outputs,inputs};
  }
  (typeof window!=="undefined"?window:globalThis).OnnxLite={parse};
  if(typeof module!=="undefined") module.exports={parse};
})();

/* Runner: executes the parsed graph with TensorFlow.js (NHWC inside). Shape arithmetic is folded to plain numbers. */
(function(){
  const G=typeof window!=="undefined"?window:globalThis;
  G.OnnxLite.build=function(model,tf){
    const W={}; // weights as tf tensors
    for(const k in model.inits){ const t=model.inits[k]; if(t.dt===1&&t.data) W[k]={dims:t.dims,data:t.data}; else if(t.data) W[k]={stat:t.data}; }
    const convW={};
    function cw(name){ if(convW[name]) return convW[name]; const w=W[name]; const [O,I,kh,kw]=w.dims; const a=new Float32Array(O*I*kh*kw);
      for(let o=0;o<O;o++)for(let i=0;i<I;i++)for(let y=0;y<kh;y++)for(let x=0;x<kw;x++) a[((y*kw+x)*I+i)*O+o]=w.data[((o*I+i)*kh+y)*kw+x];
      const t=convW[name]=tf.keep(tf.tensor4d(a,[kh,kw,I,O]));w.data=null;return t; }
    const biasT={}; function bias(name){ return biasT[name]||(biasT[name]=tf.keep(tf.tensor1d(W[name].data))); }
    const sv=(env,name)=>{ if(name in env) return env[name]; const t=model.inits[name]; if(t&&t.data) return Array.from(t.data); throw new Error("missing "+name); };
    function run(inp){ // inp: tf NHWC tensor [1,H,W,3]
      const env={}; env[model.inputs[0]]=inp; const keep=[];
      const isT=v=>v&&v.shape&&v.dataSync;
      for(const n of model.nodes){
        const A=n.attr; let r;
        switch(n.op){
          case "Constant": r=A.value.t.data; break;
          case "Shape": { const s=env[n.in[0]].shape; r=[s[0],s[3],s[1],s[2]]; break; }
          case "Gather": { const d=sv(env,n.in[0]), ix=sv(env,n.in[1]); r=Array.isArray(ix)&&ix.length!==undefined?ix.map(i=>d[i<0?d.length+i:i]):d[ix]; if(!A.axis||!A.axis.i){} break; }
          case "Unsqueeze": { const d=sv(env,n.in[0]); r=Array.isArray(d)?d:[d]; break; }
          case "Cast": r=sv(env,n.in[0]); break;
          case "Slice": { const d=sv(env,n.in[0]),st=sv(env,n.in[1]),en=sv(env,n.in[2]); const s0=st[0],e0=Math.min(en[0],d.length); r=d.slice(s0<0?d.length+s0:s0,e0); break; }
          case "Concat": {
            const xs=n.in.map(k=>env[k]!==undefined?env[k]:sv(env,k));
            if(isT(xs[0])) r=tf.concat(xs,3); else r=[].concat(...xs.map(x=>Array.isArray(x)?x:[x]));
            break; }
          case "Conv": { const x=env[n.in[0]]; const d=(A.dilations&&A.dilations.ints)||[1,1]; r=tf.conv2d(x,cw(n.in[1]),1,"same","NHWC",d[0]>1||d[1]>1?d:1);
            if(n.in[2]) r=r.add(bias(n.in[2])); break; }
          case "Relu": r=tf.relu(env[n.in[0]]); break;
          case "Sigmoid": r=tf.sigmoid(env[n.in[0]]); break;
          case "Add": r=env[n.in[0]].add(env[n.in[1]]); break;
          case "MaxPool": r=tf.maxPool(env[n.in[0]],2,2,"same"); break;
          case "Resize": { const sz=sv(env,n.in[3]); r=tf.image.resizeBilinear(env[n.in[0]],[sz[2],sz[3]],false,true); break; }
          default: throw new Error("op "+n.op);
        }
        env[n.out[0]]=r;
      }
      return model.outputs.map(k=>env[k]);
    }
    return {run};
  };
})();

/* packed model: [u32 header length][JSON header][float16 weights] (made from the .onnx by the project; half the size, same result) */
(function(){
  const G=typeof window!=="undefined"?window:globalThis;
  function h2f(h){const s=(h&0x8000)?-1:1,e=(h>>10)&31,f=h&1023;if(e===0)return s*Math.pow(2,-14)*(f/1024);if(e===31)return f?NaN:s*Infinity;return s*Math.pow(2,e-15)*(1+f/1024);}
  G.OnnxLite.parsePacked=function(buf){
    const dv=new DataView(buf),hl=dv.getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,hl))),base=4+hl;
    const lut=new Float32Array(65536);for(let i=0;i<65536;i++)lut[i]=h2f(i);
    const inits={};
    for(const k in head.inits){const t=head.inits[k];
      if(t.o!==undefined){const h=new Uint16Array(buf.slice(base+t.o,base+t.o+t.n*2)),d=new Float32Array(t.n);for(let i=0;i<t.n;i++)d[i]=lut[h[i]];inits[k]={name:k,dims:t.d,dt:1,data:d};}
      else inits[k]={name:k,dims:t.d,dt:t.dt,data:t.v};}
    for(const n of head.nodes)for(const a in n.attr)if(n.attr[a].t){const t=n.attr[a].t;n.attr[a].t={name:"",dims:t.dims,dt:t.dt,data:t.dt===1?Float32Array.from(t.data):t.data};}
    return {nodes:head.nodes,inits,inputs:head.inputs,outputs:head.outputs};
  };
})();
