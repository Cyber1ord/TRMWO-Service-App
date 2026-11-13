/* QR code maker (own small encoder: byte mode, error level M, versions 1-10).
   window.TRMWO_QR(text) -> array of rows of true/false, or null if the text is too long (about 210 characters). */
(function(){
"use strict";
const EC=[null,[10,1,16,0,0],[16,1,28,0,0],[26,1,44,0,0],[18,2,32,0,0],[24,2,43,0,0],[16,4,27,0,0],[18,4,31,0,0],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]]; /* ecc per block, blocks A, data A, blocks B, data B */
const ALIGN=[null,[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
const EXP=new Array(512),LOG=new Array(256);
(function(){let x=1;for(let i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x<<=1;if(x&256)x^=0x11d;}for(let i=255;i<512;i++)EXP[i]=EXP[i-255];})();
const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
function rsGen(n){let g=[1];for(let i=0;i<n;i++){const ng=new Array(g.length+1).fill(0);for(let j=0;j<g.length;j++){ng[j]^=g[j];ng[j+1]^=mul(g[j],EXP[i]);}g=ng;}return g;}
function rsEcc(data,n){const g=rsGen(n),r=new Array(n).fill(0);for(const d of data){const f=d^r.shift();r.push(0);if(f)for(let i=0;i<n;i++)r[i]^=mul(g[i+1],f);}return r;}
function utf8(s){return Array.from(new TextEncoder().encode(s));}
function bch(v,poly,top){let r=v;const tl=Math.floor(Math.log2(poly));while(Math.floor(Math.log2(r||1))>=tl&&r)r^=poly<<(Math.floor(Math.log2(r))-tl);return r;}
function make(text){
  const bytes=utf8(String(text||""));
  let ver=0;for(let v=1;v<=10;v++){const e=EC[v],cap=e[1]*e[2]+e[3]*e[4];if(bytes.length+2+(v>9?1:0)<=cap){ver=v;break;}}
  if(!ver)return null;
  const e=EC[ver],cap=e[1]*e[2]+e[3]*e[4],bits=[];
  const put=(val,n)=>{for(let i=n-1;i>=0;i--)bits.push((val>>>i)&1);};
  put(4,4);put(bytes.length,ver>9?16:8);bytes.forEach(b=>put(b,8));
  put(0,Math.min(4,cap*8-bits.length));while(bits.length%8)bits.push(0);
  const data=[];for(let i=0;i<bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=b<<1|bits[i+j];data.push(b);}
  for(let p=0;data.length<cap;p++)data.push(p%2?17:236);
  const blocks=[];let k=0;
  for(let i=0;i<e[1]+e[3];i++){const n=i<e[1]?e[2]:e[4];blocks.push(data.slice(k,k+n));k+=n;}
  const eccs=blocks.map(b=>rsEcc(b,e[0])),out=[];
  const maxd=Math.max(e[2],e[4]);
  for(let i=0;i<maxd;i++)blocks.forEach(b=>{if(i<b.length)out.push(b[i]);});
  for(let i=0;i<e[0];i++)eccs.forEach(c=>out.push(c[i]));
  const N=17+4*ver,M=[],F=[];
  for(let i=0;i<N;i++){M.push(new Array(N).fill(false));F.push(new Array(N).fill(false));}
  const set=(r,c,v)=>{if(r>=0&&c>=0&&r<N&&c<N){M[r][c]=v;F[r][c]=true;}};
  const finder=(r,c)=>{for(let dy=-1;dy<=7;dy++)for(let dx=-1;dx<=7;dx++){const d=Math.max(Math.abs(dy-3),Math.abs(dx-3));set(r+dy,c+dx,d!==2&&d!==4);}};
  finder(0,0);finder(0,N-7);finder(N-7,0);
  for(let i=8;i<N-8;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  const al=ALIGN[ver];
  for(const r of al)for(const c of al){if((r===6&&c===6)||(r===6&&c===al[al.length-1])||(c===6&&r===al[al.length-1]))continue;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(r+dy,c+dx,Math.max(Math.abs(dy),Math.abs(dx))!==1);}
  /* reserve format + version areas */
  for(let i=0;i<9;i++){F[8][i]=true;F[i][8]=true;}
  for(let i=0;i<8;i++){F[8][N-1-i]=true;F[N-1-i][8]=true;}
  set(N-8,8,true);
  if(ver>=7){let v=ver,r=v<<12;for(let i=17;i>=0;i--){if(r>>>i&1&&i>=12)r^=0x1f25<<(i-12);}const vi=ver<<12|r;
    for(let i=0;i<18;i++){const b=(vi>>i&1)===1,a=N-11+i%3,c=Math.floor(i/3);set(c,a,b);set(a,c,b);}}
  /* data placement */
  const dbits=[];out.forEach(b=>{for(let i=7;i>=0;i--)dbits.push(b>>i&1);});
  let bi=0,up=true;
  for(let x=N-1;x>0;x-=2){if(x===6)x=5;
    for(let t=0;t<N;t++){const y=up?N-1-t:t;
      for(let dx=0;dx<2;dx++){const c=x-dx;if(F[y][c])continue;M[y][c]=bi<dbits.length?dbits[bi]===1:false;bi++;}}
    up=!up;}
  const masks=[(r,c)=>(r+c)%2===0,(r,c)=>r%2===0,(r,c)=>c%3===0,(r,c)=>(r+c)%3===0,(r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0,(r,c)=>r*c%2+r*c%3===0,(r,c)=>(r*c%2+r*c%3)%2===0,(r,c)=>((r+c)%2+r*c%3)%2===0];
  function build(m){
    const G=M.map(r=>r.slice());
    for(let r=0;r<N;r++)for(let c=0;c<N;c++)if(!F[r][c]&&masks[m](r,c))G[r][c]=!G[r][c];
    /* format bits: level M = 00 */
    let f=(0<<3|m),rem=f<<10;for(let i=14;i>=10;i--)if(rem>>>i&1)rem^=0x537<<(i-10);
    const fb=((f<<10|rem)^0x5412);
    const bit=i=>(fb>>i&1)===1;
    for(let i=0;i<=5;i++)G[i][8]=bit(i);G[7][8]=bit(6);G[8][8]=bit(7);G[8][7]=bit(8);
    for(let i=9;i<15;i++)G[8][14-i]=bit(i);
    for(let i=0;i<8;i++)G[8][N-1-i]=bit(i);
    for(let i=8;i<15;i++)G[N-15+i][8]=bit(i);
    G[N-8][8]=true;
    return G;}
  function penalty(G){let p=0;
    for(let pass=0;pass<2;pass++){for(let a=0;a<N;a++){let run=1;for(let b=1;b<N;b++){const cur=pass?G[b][a]:G[a][b],prv=pass?G[b-1][a]:G[a][b-1];if(cur===prv){run++;if(run===5)p+=3;else if(run>5)p++;}else run=1;}}}
    for(let r=0;r<N-1;r++)for(let c=0;c<N-1;c++){const v=G[r][c];if(v===G[r][c+1]&&v===G[r+1][c]&&v===G[r+1][c+1])p+=3;}
    let dark=0;for(const r of G)for(const v of r)if(v)dark++;
    p+=Math.floor(Math.abs(dark*20-N*N*10)/(N*N))*10;
    return p;}
  let best=null,bp=1e9;
  for(let m=0;m<8;m++){const G=build(m),p=penalty(G);if(p<bp){bp=p;best=G;}}
  return best;
}
window.TRMWO_QR=function(text){try{return make(text);}catch(e){return null;}};
})();
