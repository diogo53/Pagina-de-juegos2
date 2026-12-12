/* CloudPlay GPU Core 0.1
 * Software reference implementation: command queue, VRAM-like RAM buffer,
 * vertex transform, triangle rasterizer and depth buffer. CPU execution only.
 */
(() => {
  const $ = id => document.getElementById(id);
  const canvas = $("core-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  const W=canvas.width,H=canvas.height;
  const status=$("core-status");
  const stats={frames:0,triangles:0};
  let running=false, raf=0, last=0, angle=0, framebuffer=null, depth=null, vram=null, image=null;
  const set=(id,value)=>$(id).textContent=String(value);
  // VRAM 0.1: software-managed color/depth buffers in browser RAM.
  function allocateMemory(){
    framebuffer=new Uint8ClampedArray(W*H*4);
    depth=new Float32Array(W*H);
    image=new ImageData(framebuffer,W,H);
    vram={color:framebuffer.byteLength,depth:depth.byteLength};
    set("core-memory",((vram.color+vram.depth)/1048576).toFixed(2)+" MB");\n    set("core-shader",window.CloudPlayShaders.version);
  }
  const vertices=[
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]
  ];
  const faces=[
    [0,1,2],[0,2,3],[4,6,5],[4,7,6],
    [0,4,5],[0,5,1],[3,2,6],[3,6,7],
    [1,5,6],[1,6,2],[0,3,7],[0,7,4]
  ];
  const colors=[
    [45,145,245],[65,185,255],[65,115,230],[90,155,245],
    [40,190,190],[65,220,205],[120,115,245],[155,140,255],
    [35,130,210],[75,175,235],[45,165,190],[80,205,220]
  ];
  function transform(v,a){
    const out=window.CloudPlayShaders.vertex(v,a);
    return [out.screen[0],out.screen[1],out.depth];
  }
  function faceNormal(a,b,c){
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
    return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  }
  function edge(a,b,x,y){return (x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]);}
  // Raster stage: barycentric coverage + per-pixel depth test.
  function rasterTriangle(a,b,c,color,normal){
    const minX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
    const maxX=Math.min(W-1,Math.ceil(Math.max(a[0],b[0],c[0])));
    const minY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
    const maxY=Math.min(H-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    const area=edge(a,b,c[0],c[1]); if(Math.abs(area)<.001)return;
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const px=x+.5,py=y+.5;
      const w0=edge(b,c,px,py)/area,w1=edge(c,a,px,py)/area,w2=1-w0-w1;
      if(w0<0||w1<0||w2<0)continue;
      const z=w0*a[2]+w1*b[2]+w2*c[2],idx=y*W+x;
      if(z>=depth[idx])continue;
      depth[idx]=z;
      const uv=[(x+.5)/W,(y+.5)/H];
      const shaded=window.CloudPlayShaders.fragment({base:color,uv,normal,depth:z});
      const p=idx*4;framebuffer[p]=shaded[0];framebuffer[p+1]=shaded[1];framebuffer[p+2]=shaded[2];framebuffer[p+3]=shaded[3];
    }
    stats.triangles++;
  }
  function frame(t){
    if(!running)return;
    if(!last)last=t;const dt=Math.min((t-last)/1000,.05);last=t;angle+=dt*.8;
    framebuffer.fill(7);depth.fill(Infinity);stats.triangles=0;
    const projected=vertices.map(v=>transform(v,angle));
    for(let i=0;i<faces.length;i++){
      const f=faces[i],a=projected[f[0]],b=projected[f[1]],c=projected[f[2]];
      // Back-face culling: only front-facing triangles enter the rasterizer.
      if(edge(a,b,c[0],c[1])<0)continue;
      const sourceFace=faces[i];\n      const normal=faceNormal(vertices[sourceFace[0]],vertices[sourceFace[1]],vertices[sourceFace[2]]);\n      rasterTriangle(a,b,c,colors[i],normal);
    }
    ctx.putImageData(image,0,0);
    stats.frames++;set("core-triangles",stats.triangles);set("core-frames",stats.frames);
    raf=requestAnimationFrame(frame);
  }
  $("core-start").addEventListener("click",()=>{
    if(running)return;
    if(!framebuffer)allocateMemory();
    running=true;last=0;status.textContent="Núcleo ejecutándose";status.dataset.tone="good";
    raf=requestAnimationFrame(frame);
  });
  $("core-stop").addEventListener("click",()=>{
    running=false;cancelAnimationFrame(raf);
    status.textContent="Núcleo detenido";status.dataset.tone="neutral";
  });
  ctx.fillStyle="#071020";ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#9aabc7";ctx.font="16px system-ui";ctx.textAlign="center";
  ctx.fillText("Iniciá el núcleo para renderizar la escena",W/2,H/2);
})();
