/* CloudPlay GPU Core 0.2 — software reference renderer (CPU).
 * Implements a tiny command loop, depth buffer, UV interpolation and texture sampling.
 * All buffers live in browser RAM; this is not a hardware GPU or PC-game driver.
 */
(() => {
  const $=id=>document.getElementById(id);
  const canvas=$("core-canvas");
  if(!canvas||!window.CloudPlayTextures||!window.CloudPlayShaders)return;
  const ctx=canvas.getContext("2d",{alpha:false});
  const W=canvas.width,H=canvas.height,status=$("core-status");
  let running=false,raf=0,last=0,angle=0,framebuffer=null,depth=null,image=null,frames=0,triangles=0;
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=String(v);};
  const mesh=window.CloudPlayGeometry.get("cube");
  const colors=[[45,145,245],[65,185,255],[65,115,230],[90,155,245],[40,190,190],[65,220,205],[120,115,245],[155,140,255],[35,130,210],[75,175,235],[45,165,190],[80,205,220]];
  function vertexAt(index){
    const p=index*3;return [mesh.vertices[p],mesh.vertices[p+1],mesh.vertices[p+2]];
  }
  function uvAt(index){
    const p=index*2;return [mesh.uvs[p],mesh.uvs[p+1]];
  }
  function allocate(){
    framebuffer=new Uint8ClampedArray(W*H*4);depth=new Float32Array(W*H);image=new ImageData(framebuffer,W,H);
    updateMemory();
  }
  function updateMemory(){
    const bytes=(framebuffer?.byteLength||0)+(depth?.byteLength||0)+window.CloudPlayTextures.memoryBytes();
    set("core-memory",(bytes/1048576).toFixed(2)+" MB");
    set("texture-memory",(window.CloudPlayTextures.memoryBytes()/1024).toFixed(1)+" KB");
    set("texture-count",window.CloudPlayTextures.count());\n    const gs=window.CloudPlayGeometry.stats();set("geometry-memory",(gs.bytes/1024).toFixed(1)+" KB");set("geometry-vertices",gs.vertices);set("geometry-meshes",gs.meshes);
  }
  function transform(v,a){
    const p=window.CloudPlayShaders.vertex(v,a);
    return {x:p.screen[0],y:p.screen[1],z:p.depth,view:p.view};
  }
  function edge(a,b,x,y){return (x-a.x)*(b.y-a.y)-(y-a.y)*(b.x-a.x);}
  function normalOf(a,b,c){
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  }
  function raster(a,b,c,uvA,uvB,uvC,base,normal){
    const minX=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))),maxX=Math.min(W-1,Math.ceil(Math.max(a.x,b.x,c.x)));
    const minY=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))),maxY=Math.min(H-1,Math.ceil(Math.max(a.y,b.y,c.y)));
    const area=edge(a,b,c.x,c.y);if(Math.abs(area)<.001)return;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const px=x+.5,py=y+.5;
      const w0=edge(b,c,px,py)/area,w1=edge(c,a,px,py)/area,w2=1-w0-w1;
      if(w0<0||w1<0||w2<0)continue;
      const z=w0*a.z+w1*b.z+w2*c.z,idx=y*W+x;if(z>=depth[idx])continue;
      depth[idx]=z;
      const u=uvA[0]*w0+uvB[0]*w1+uvC[0]*w2,v=uvA[1]*w0+uvB[1]*w1+uvC[1]*w2;
      const texel=window.CloudPlayTextures.sample("main",u,v);
      const rgba=window.CloudPlayShaders.fragment({base,uv:[u,v],normal,depth:z,texel});
      const p=idx*4;framebuffer[p]=rgba[0];framebuffer[p+1]=rgba[1];framebuffer[p+2]=rgba[2];framebuffer[p+3]=255;
    }
    triangles++;
  }
  function render(t){
    if(!running)return;
    if(!last)last=t;const dt=Math.min((t-last)/1000,.05);last=t;angle+=dt*.65;
    framebuffer.fill(7);depth.fill(Infinity);triangles=0;
    const projected=vertices.map(v=>transform(v,angle));
    for(let i=0;i<faces.length;i++){
      const f=faces[i],ia=f[0],ib=f[1],ic=f[2],a=projected[ia],b=projected[ib],c=projected[ic];
      if(edge(a,b,c.x,c.y)<0)continue;
      raster(a,b,c,uvFor(vertices[ia]),uvFor(vertices[ib]),uvFor(vertices[ic]),colors[i],normalOf(vertices[ia],vertices[ib],vertices[ic]));
    }
    ctx.putImageData(image,0,0);frames++;
    set("core-triangles",triangles);set("core-frames",frames);
    raf=requestAnimationFrame(render);
  }
  $("core-start").addEventListener("click",()=>{
    if(running)return;if(!framebuffer)allocate();running=true;last=0;
    status.textContent="Núcleo ejecutándose";status.dataset.tone="good";raf=requestAnimationFrame(render);
  });
  $("core-stop").addEventListener("click",()=>{
    running=false;cancelAnimationFrame(raf);status.textContent="Núcleo detenido";status.dataset.tone="neutral";
  });
  window.addEventListener("cloudplay-texture-updated",updateMemory);
  ctx.fillStyle="#071020";ctx.fillRect(0,0,W,H);ctx.fillStyle="#9aabc7";ctx.font="16px system-ui";ctx.textAlign="center";ctx.fillText("Iniciá el núcleo para renderizar",W/2,H/2);
  window.CloudPlayCore={updateMemory,version:"0.3"};
})();
