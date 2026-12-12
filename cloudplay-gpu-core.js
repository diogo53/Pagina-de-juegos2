/* CloudPlay GPU Core 0.6 — optimized CPU software rasterizer.
 * Browser CPU/RAM renderer; not a hardware GPU, native driver, or game-compatible API.
 */
(() => {
  const $=id=>document.getElementById(id);
  const canvas=$("core-canvas");
  if(!canvas||!window.CloudPlayTextures||!window.CloudPlayShaders||!window.CloudPlayGeometry||!window.CloudPlayPipeline)return;
  const ctx=canvas.getContext("2d",{alpha:false,desynchronized:true});
  const W=canvas.width,H=canvas.height,status=$("core-status");
  let running=false,raf=0,last=0,angle=0,framebuffer=null,depth=null,image=null,frames=0,triangles=0,fpsFrames=0,fpsStart=0;
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=String(v);};
  const mesh=window.CloudPlayGeometry.get("cube");
  const colors=[[45,145,245],[65,185,255],[65,115,230],[90,155,245],[40,190,190],[65,220,205],[120,115,245],[155,140,255],[35,130,210],[75,175,235],[45,165,190],[80,205,220]];
  const bgR=7,bgG=12,bgB=24;\n  const shaded=[0,0,0,255];
  function vertexAt(i){const p=i*3;return [mesh.vertices[p],mesh.vertices[p+1],mesh.vertices[p+2]];}
  function uvAt(i){const p=i*2;return [mesh.uvs[p],mesh.uvs[p+1]];}
  function allocate(){framebuffer=new Uint8ClampedArray(W*H*4);depth=new Float32Array(W*H);image=new ImageData(framebuffer,W,H);updateMemory();}
  function updateMemory(){
    const gs=window.CloudPlayGeometry.stats(),tb=window.CloudPlayTextures.memoryBytes();
    const bytes=(framebuffer?.byteLength||0)+(depth?.byteLength||0)+tb+gs.bytes;
    set("core-memory",(bytes/1048576).toFixed(2)+" MB");
    set("texture-memory",(tb/1024).toFixed(1)+" KB");set("texture-count",window.CloudPlayTextures.count());
    set("geometry-memory",(gs.bytes/1024).toFixed(1)+" KB");set("geometry-vertices",gs.vertices);set("geometry-meshes",gs.meshes);
  }
  function transform(v,a){const p=window.CloudPlayShaders.vertex(v,a);return {x:p.screen[0],y:p.screen[1],z:p.depth,view:p.view};}
  function edge(a,b,x,y){return (x-a.x)*(b.y-a.y)-(y-a.y)*(b.x-a.x);}
  function normalOf(a,b,c){
    const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    return [uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx];
  }
  // Incremental edge equations avoid recalculating three full edge products per pixel.
  function raster(a,b,c,ua,ub,uc,base,normal){
    const box=window.CloudPlayPipeline.bounds(a,b,c,W,H);if(!box.visible)return;
    const {minX,maxX,minY,maxY}=box;
    const area=edge(a,b,c.x,c.y);if(Math.abs(area)<.001)return;
    const invArea=1/area;
    const e0dx=c.y-b.y,e0dy=b.x-c.x,e1dx=a.y-c.y,e1dy=c.x-a.x,e2dx=b.y-a.y,e2dy=a.x-b.x;
    const px=minX+.5,py=minY+.5;
    let row0=edge(b,c,px,py)*invArea,row1=edge(c,a,px,py)*invArea,row2=1-row0-row1;
    const dz0=(1/a.z-1/c.z)*e0dx*invArea+(1/b.z-1/c.z)*e1dx*invArea;
    const dzdy=(1/a.z-1/c.z)*e0dy*invArea+(1/b.z-1/c.z)*e1dy*invArea;
    const tex=window.CloudPlayTextures;
    for(let y=minY;y<=maxY;y++){
      let w0=row0,w1=row1,w2=row2;
      for(let x=minX;x<=maxX;x++){
        if(w0>=0&&w1>=0&&w2>=0){
          const iz0=w0/a.z,iz1=w1/b.z,iz2=w2/c.z,invZ=iz0+iz1+iz2;
          if(invZ>0){
            const z=1/invZ,idx=y*W+x;
            if(z<depth[idx]){
              depth[idx]=z;
              const u=(ua[0]*iz0+ub[0]*iz1+uc[0]*iz2)/invZ;
              const v=(ua[1]*iz0+ub[1]*iz1+uc[1]*iz2)/invZ;
              // Nearest sampling is allocation-free and substantially cheaper than bilinear sampling.
              const sample=tex.sampleFast?tex.sampleFast("main",u,v):tex.sample("main",u,v);
              const rgba=window.CloudPlayShaders.fragment({base,uv:[u,v],normal,depth:z,texel:sample}),p=idx*4;
              framebuffer[p]=rgba[0];framebuffer[p+1]=rgba[1];framebuffer[p+2]=rgba[2];framebuffer[p+3]=255;
            }
          }
        }
        w0+=e0dx*invArea;w1+=e1dx*invArea;w2+=e2dx*invArea;
      }
      row0+=e0dy*invArea;row1+=e1dy*invArea;row2+=e2dy*invArea;
    }
    triangles++;
  }
  function clearBuffers(){
    for(let p=0;p<framebuffer.length;p+=4){framebuffer[p]=bgR;framebuffer[p+1]=bgG;framebuffer[p+2]=bgB;framebuffer[p+3]=255;}
    depth.fill(Infinity);
  }
  function render(t){
    if(!running)return;
    if(!last)last=t;const dt=Math.min((t-last)/1000,.05);last=t;angle+=dt*.65;
    clearBuffers();triangles=0;
    const projected=new Array(mesh.vertexCount);
    for(let i=0;i<mesh.vertexCount;i++)projected[i]=transform(vertexAt(i),angle);
    for(let i=0;i<mesh.indices.length;i+=3){
      const ia=mesh.indices[i],ib=mesh.indices[i+1],ic=mesh.indices[i+2];
      const clipped=window.CloudPlayPipeline.clipTriangle(projected[ia],projected[ib],projected[ic],uvAt(ia),uvAt(ib),uvAt(ic));
      for(const tri of clipped){
        const [v0,v1,v2]=tri;
        raster(v0.p,v1.p,v2.p,v0.uv,v1.uv,v2.uv,colors[(i/3)%colors.length],normalOf(v0.p.view,v1.p.view,v2.p.view));
      }
    }
    ctx.putImageData(image,0,0);frames++;fpsFrames++;
    if(!fpsStart)fpsStart=t;
    if(t-fpsStart>=500){set("core-fps",(fpsFrames*1000/(t-fpsStart)).toFixed(1)+" FPS");fpsFrames=0;fpsStart=t;}
    set("core-triangles",triangles);set("core-frames",frames);
    raf=requestAnimationFrame(render);
  }
  $("core-start").addEventListener("click",()=>{if(running)return;if(!framebuffer)allocate();running=true;last=0;status.textContent="Núcleo optimizado ejecutándose";status.dataset.tone="good";raf=requestAnimationFrame(render);});
  $("core-stop").addEventListener("click",()=>{running=false;cancelAnimationFrame(raf);status.textContent="Núcleo detenido";status.dataset.tone="neutral";});
  window.addEventListener("cloudplay-texture-updated",updateMemory);
  ctx.fillStyle="#071020";ctx.fillRect(0,0,W,H);ctx.fillStyle="#9aabc7";ctx.font="16px system-ui";ctx.textAlign="center";ctx.fillText("Iniciá el núcleo para renderizar",W/2,H/2);
  window.CloudPlayCore={updateMemory,version:"0.7",pipeline:window.CloudPlayPipeline.version,renderer:"optimized-cpu"};
})();
