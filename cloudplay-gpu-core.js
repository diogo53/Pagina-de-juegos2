/* CloudPlay GPU Core 0.4 — perspective-correct indexed CPU software renderer.
 * Buffers and rasterization use browser RAM/CPU; not a hardware GPU or game driver.
 */
(() => {
  const $=id=>document.getElementById(id);
  const canvas=$("core-canvas");
  if(!canvas||!window.CloudPlayTextures||!window.CloudPlayShaders||!window.CloudPlayGeometry||!window.CloudPlayPipeline)return;
  const ctx=canvas.getContext("2d",{alpha:false}),W=canvas.width,H=canvas.height,status=$("core-status");
  let running=false,raf=0,last=0,angle=0,framebuffer=null,depth=null,image=null,frames=0,triangles=0,fpsFrames=0,fpsStart=0;
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=String(v);};
  const mesh=window.CloudPlayGeometry.get("cube");
  const colors=[[45,145,245],[65,185,255],[65,115,230],[90,155,245],[40,190,190],[65,220,205],[120,115,245],[155,140,255],[35,130,210],[75,175,235],[45,165,190],[80,205,220]];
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
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  }
  function raster(a,b,c,ua,ub,uc,base,normal){
    const box=window.CloudPlayPipeline.bounds(a,b,c,W,H);if(!box.visible)return;
    const {minX,maxX,minY,maxY}=box;
    const area=edge(a,b,c.x,c.y);if(Math.abs(area)<.001)return;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const px=x+.5,py=y+.5,w0=edge(b,c,px,py)/area,w1=edge(c,a,px,py)/area,w2=1-w0-w1;
      if(w0<0||w1<0||w2<0)continue;
      // Perspective-correct interpolation uses reciprocal depth for UV coordinates.
      const iz0=w0/a.z,iz1=w1/b.z,iz2=w2/c.z,invZ=iz0+iz1+iz2;
      if(invZ<=0)continue;
      const z=1/invZ,idx=y*W+x;if(z>=depth[idx])continue;depth[idx]=z;
      const u=(ua[0]*iz0+ub[0]*iz1+uc[0]*iz2)/invZ;
      const v=(ua[1]*iz0+ub[1]*iz1+uc[1]*iz2)/invZ;
      const texel=window.CloudPlayTextures.sample("main",u,v);
      const rgba=window.CloudPlayShaders.fragment({base,uv:[u,v],normal,depth:z,texel}),p=idx*4;
      framebuffer[p]=rgba[0];framebuffer[p+1]=rgba[1];framebuffer[p+2]=rgba[2];framebuffer[p+3]=255;
    }
    triangles++;
  }
  function render(t){
    if(!running)return;
    if(!last)last=t;const dt=Math.min((t-last)/1000,.05);last=t;angle+=dt*.65;
    for(let p=0;p<framebuffer.length;p+=4){framebuffer[p]=7;framebuffer[p+1]=12;framebuffer[p+2]=24;framebuffer[p+3]=255;}
    depth.fill(Infinity);triangles=0;
    const projected=Array.from({length:mesh.vertexCount},(_,i)=>transform(vertexAt(i),angle));
    for(let i=0;i<mesh.indices.length;i+=3){
      const ia=mesh.indices[i],ib=mesh.indices[i+1],ic=mesh.indices[i+2];
      const a=projected[ia],b=projected[ib],c=projected[ic];
      // Keep both face windings until clipping and culling are implemented.
      const clipped=window.CloudPlayPipeline.clipTriangle(a,b,c,uvAt(ia),uvAt(ib),uvAt(ic));
      for(const tri of clipped){
        const [v0,v1,v2]=tri;
        const normal=normalOf(v0.p.view,v1.p.view,v2.p.view);
        raster(v0.p,v1.p,v2.p,v0.uv,v1.uv,v2.uv,colors[(i/3)%colors.length],normal);
      }
    }
    ctx.putImageData(image,0,0);frames++;fpsFrames++;
    if(!fpsStart)fpsStart=t;
    if(t-fpsStart>=500){set("core-fps",(fpsFrames*1000/(t-fpsStart)).toFixed(1)+" FPS");fpsFrames=0;fpsStart=t;}
    set("core-triangles",triangles);set("core-frames",frames);
    raf=requestAnimationFrame(render);
  }
  $("core-start").addEventListener("click",()=>{if(running)return;if(!framebuffer)allocate();running=true;last=0;status.textContent="Núcleo ejecutándose";status.dataset.tone="good";raf=requestAnimationFrame(render);});
  $("core-stop").addEventListener("click",()=>{running=false;cancelAnimationFrame(raf);status.textContent="Núcleo detenido";status.dataset.tone="neutral";});
  window.addEventListener("cloudplay-texture-updated",updateMemory);
  ctx.fillStyle="#071020";ctx.fillRect(0,0,W,H);ctx.fillStyle="#9aabc7";ctx.font="16px system-ui";ctx.textAlign="center";ctx.fillText("Iniciá el núcleo para renderizar",W/2,H/2);
  window.CloudPlayCore={updateMemory,version:"0.5",pipeline:window.CloudPlayPipeline.version};
})();
