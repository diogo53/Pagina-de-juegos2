/* CloudPlay GPU Core 0.9 — tile-binned CPU software rasterizer. */
(() => {
"use strict";
const $=id=>document.getElementById(id),canvas=$("core-canvas");
if(!canvas||!window.CloudPlayTextures||!window.CloudPlayShaders||!window.CloudPlayGeometry||!window.CloudPlayPipeline)return;
const ctx=canvas.getContext("2d",{alpha:false,desynchronized:true});if(!ctx)return;
const W=canvas.width,H=canvas.height,TILE=32,COLS=Math.ceil(W/TILE),ROWS=Math.ceil(H/TILE),status=$("core-status"),mesh=window.CloudPlayGeometry.get("cube");
if(!mesh)return;
let running=false,raf=0,last=0,angle=0,fb=null,depth=null,image=null,frames=0,tilesUsed=0,fpsFrames=0,fpsStart=0;
const set=(id,v)=>{const e=$(id);if(e)e.textContent=String(v);};
const colors=[[45,145,245],[65,185,255],[65,115,230],[90,155,245],[40,190,190],[65,220,205],[120,115,245],[155,140,255],[35,130,210],[75,175,235],[45,165,190],[80,205,220]],shade=new Float32Array(4),tex=window.CloudPlayTextures,sh=window.CloudPlayShaders,pipe=window.CloudPlayPipeline,sample=tex.sampleFast||tex.sample;
function uvAt(i){const p=i*2;return [mesh.uvs[p],mesh.uvs[p+1]];}
function allocate(){fb=new Uint8ClampedArray(W*H*4);depth=new Float32Array(W*H);image=new ImageData(fb,W,H);updateMemory();}
function updateMemory(){const g=window.CloudPlayGeometry.stats(),tb=tex.memoryBytes();set("core-memory",(((fb?.byteLength||0)+(depth?.byteLength||0)+tb+g.bytes)/1048576).toFixed(2)+" MB");set("texture-memory",(tb/1024).toFixed(1)+" KB");set("texture-count",tex.count());set("geometry-vertices",g.vertices);set("geometry-meshes",g.meshes);}
function edge(a,b,x,y){return (x-a.x)*(b.y-a.y)-(y-a.y)*(b.x-a.x);}
function normal(a,b,c){const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];return [uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];}
function rasterTile(t,x0,x1,y0,y1){
const {a,b,c,ua,ub,uc,base,n}=t,box=pipe.bounds(a,b,c,W,H);if(!box.visible)return;
const minX=Math.max(box.minX,x0),maxX=Math.min(box.maxX,x1),minY=Math.max(box.minY,y0),maxY=Math.min(box.maxY,y1);if(maxX<minX||maxY<minY)return;
const area=edge(a,b,c.x,c.y);if(Math.abs(area)<.001)return;const inv=1/area,e0dx=c.y-b.y,e0dy=b.x-c.x,e1dx=a.y-c.y,e1dy=c.x-a.x,e2dx=b.y-a.y,e2dy=a.x-b.x;
let r0=edge(b,c,minX+.5,minY+.5)*inv,r1=edge(c,a,minX+.5,minY+.5)*inv,r2=1-r0-r1;
for(let y=minY;y<=maxY;y++){let w0=r0,w1=r1,w2=r2;for(let x=minX;x<=maxX;x++){
if(w0>=0&&w1>=0&&w2>=0){const iz0=w0/a.z,iz1=w1/b.z,iz2=w2/c.z,iz=iz0+iz1+iz2;if(iz>0){const z=1/iz,idx=y*W+x;if(z<depth[idx]){depth[idx]=z;const u=(ua[0]*iz0+ub[0]*iz1+uc[0]*iz2)/iz,v=(ua[1]*iz0+ub[1]*iz1+uc[1]*iz2)/iz,p=idx*4;sh.fragmentInto(base,u,v,n[0],n[1],n[2],z,sample.call(tex,"main",u,v),shade);fb[p]=shade[0];fb[p+1]=shade[1];fb[p+2]=shade[2];fb[p+3]=255;}}}
w0+=e0dx*inv;w1+=e1dx*inv;w2+=e2dx*inv;}r0+=e0dy*inv;r1+=e1dy*inv;r2+=e2dy*inv;}
}
function render(ts){if(!running)return;if(!last)last=ts;const dt=Math.min((ts-last)/1000,.05);last=ts;angle+=dt*.65;
for(let p=0;p<fb.length;p+=4){fb[p]=7;fb[p+1]=12;fb[p+2]=24;fb[p+3]=255;}depth.fill(Infinity);
const projected=new Array(mesh.vertexCount);for(let i=0;i<mesh.vertexCount;i++){const p=i*3,o=sh.vertex([mesh.vertices[p],mesh.vertices[p+1],mesh.vertices[p+2]],angle);projected[i]={x:o.screen[0],y:o.screen[1],z:o.depth,view:o.view};}
const bins=Array.from({length:COLS*ROWS},()=>[]);let triCount=0;
for(let i=0;i<mesh.indices.length;i+=3){const ia=mesh.indices[i],ib=mesh.indices[i+1],ic=mesh.indices[i+2],clipped=pipe.clipTriangle(projected[ia],projected[ib],projected[ic],uvAt(ia),uvAt(ib),uvAt(ic));
for(const t of clipped){const p0=t[0],p1=t[1],p2=t[2],rec={a:p0.p,b:p1.p,c:p2.p,ua:p0.uv,ub:p1.uv,uc:p2.uv,base:colors[(i/3)%colors.length],n:normal(p0.p.view,p1.p.view,p2.p.view)},box=pipe.bounds(rec.a,rec.b,rec.c,W,H);if(!box.visible)continue;
for(let ty=Math.floor(box.minY/TILE);ty<=Math.floor(box.maxY/TILE);ty++)for(let tx=Math.floor(box.minX/TILE);tx<=Math.floor(box.maxX/TILE);tx++)bins[ty*COLS+tx].push(rec);triCount++;}}
let active=0;for(let ty=0;ty<ROWS;ty++)for(let tx=0;tx<COLS;tx++){const list=bins[ty*COLS+tx];if(!list.length)continue;active++;const x0=tx*TILE,y0=ty*TILE,x1=Math.min(W-1,x0+TILE-1),y1=Math.min(H-1,y0+TILE-1);for(const t of list)rasterTile(t,x0,x1,y0,y1);}
tilesUsed=active;ctx.putImageData(image,0,0);frames++;fpsFrames++;if(!fpsStart)fpsStart=ts;if(ts-fpsStart>=500){set("core-fps",(fpsFrames*1000/(ts-fpsStart)).toFixed(1)+" FPS");fpsFrames=0;fpsStart=ts;}set("core-triangles",triCount);set("core-frames",frames);set("core-tiles",tilesUsed);raf=requestAnimationFrame(render);}
const start=$("core-start"),stop=$("core-stop");if(start)start.addEventListener("click",()=>{if(running)return;if(!fb)allocate();running=true;last=0;if(status){status.textContent="Rasterizador por tiles activo";status.dataset.tone="good";}raf=requestAnimationFrame(render);});if(stop)stop.addEventListener("click",()=>{running=false;cancelAnimationFrame(raf);if(status){status.textContent="Núcleo detenido";status.dataset.tone="neutral";}});
window.addEventListener("cloudplay-texture-updated",updateMemory);ctx.fillStyle="#071020";ctx.fillRect(0,0,W,H);ctx.fillStyle="#9aabc7";ctx.font="16px system-ui";ctx.textAlign="center";ctx.fillText("Iniciá el núcleo para renderizar",W/2,H/2);
window.CloudPlayCore={updateMemory,version:"0.9",pipeline:pipe.version,renderer:"tile-binned-cpu-software-rasterizer",tileSize:TILE,capabilities:["indexed-meshes","near-plane-clipping","perspective-correct-uv","depth-buffer","texture-sampling","fragment-shading","tile-binning"],hardwareGpu:false};
})();