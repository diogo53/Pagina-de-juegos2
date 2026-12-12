/* CloudPlay GPU Core 0.8 — deterministic CPU software rasterizer.
 * Executes on the browser CPU/RAM. It is not silicon, a native driver,
 * Vulkan/OpenGL implementation, or a drop-in GPU for commercial games.
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canvas = $("core-canvas");
  if (!canvas || !window.CloudPlayTextures || !window.CloudPlayShaders ||
      !window.CloudPlayGeometry || !window.CloudPlayPipeline) return;

  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const status = $("core-status");
  const mesh = window.CloudPlayGeometry.get("cube");
  if (!mesh) return;

  let running = false, raf = 0, last = 0, angle = 0;
  let framebuffer = null, depth = null, image = null;
  let frames = 0, triangles = 0, fpsFrames = 0, fpsStart = 0;
  const set = (id, value) => { const el = $(id); if (el) el.textContent = String(value); };
  const colors = [
    [45,145,245],[65,185,255],[65,115,230],[90,155,245],
    [40,190,190],[65,220,205],[120,115,245],[155,140,255],
    [35,130,210],[75,175,235],[45,165,190],[80,205,220]
  ];
  const bgR = 7, bgG = 12, bgB = 24;
  const shaded = new Float32Array(4);

  function vertexAt(i) {
    const p = i * 3;
    return [mesh.vertices[p], mesh.vertices[p+1], mesh.vertices[p+2]];
  }
  function uvAt(i) {
    const p = i * 2;
    return [mesh.uvs[p], mesh.uvs[p+1]];
  }
  function allocate() {
    framebuffer = new Uint8ClampedArray(W * H * 4);
    depth = new Float32Array(W * H);
    image = new ImageData(framebuffer, W, H);
    updateMemory();
  }
  function updateMemory() {
    const gs = window.CloudPlayGeometry.stats();
    const tb = window.CloudPlayTextures.memoryBytes();
    const bytes = (framebuffer?.byteLength || 0) + (depth?.byteLength || 0) + tb + gs.bytes;
    set("core-memory", (bytes / 1048576).toFixed(2) + " MB");
    set("texture-memory", (tb / 1024).toFixed(1) + " KB");
    set("texture-count", window.CloudPlayTextures.count());
    set("geometry-memory", (gs.bytes / 1024).toFixed(1) + " KB");
    set("geometry-vertices", gs.vertices);
    set("geometry-meshes", gs.meshes);
  }
  function transform(vertex, rotation) {
    const p = window.CloudPlayShaders.vertex(vertex, rotation);
    return { x:p.screen[0], y:p.screen[1], z:p.depth, view:p.view };
  }
  function edge(a,b,x,y) {
    return (x-a.x)*(b.y-a.y) - (y-a.y)*(b.x-a.x);
  }
  function normalOf(a,b,c) {
    const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2];
    const vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
    return [uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx];
  }

  // Perspective-correct interpolation, depth test, texture lookup and shader.
  function raster(a,b,c,ua,ub,uc,base,normal) {
    const box = window.CloudPlayPipeline.bounds(a,b,c,W,H);
    if (!box.visible) return;
    const {minX,maxX,minY,maxY} = box;
    const area = edge(a,b,c.x,c.y);
    if (Math.abs(area) < 0.001) return;
    const invArea = 1 / area;
    const e0dx=c.y-b.y, e0dy=b.x-c.x;
    const e1dx=a.y-c.y, e1dy=c.x-a.x;
    const e2dx=b.y-a.y, e2dy=a.x-b.x;
    const px=minX+0.5, py=minY+0.5;
    let row0=edge(b,c,px,py)*invArea;
    let row1=edge(c,a,px,py)*invArea;
    let row2=1-row0-row1;
    const tex=window.CloudPlayTextures;
    const shade=window.CloudPlayShaders.fragmentInto;
    const sample=tex.sampleFast || tex.sample;

    for(let y=minY;y<=maxY;y++) {
      let w0=row0, w1=row1, w2=row2;
      for(let x=minX;x<=maxX;x++) {
        if(w0>=0 && w1>=0 && w2>=0) {
          const iz0=w0/a.z, iz1=w1/b.z, iz2=w2/c.z;
          const invZ=iz0+iz1+iz2;
          if(invZ>0) {
            const z=1/invZ, idx=y*W+x;
            if(z<depth[idx]) {
              depth[idx]=z;
              const u=(ua[0]*iz0+ub[0]*iz1+uc[0]*iz2)/invZ;
              const v=(ua[1]*iz0+ub[1]*iz1+uc[1]*iz2)/invZ;
              const texel=sample.call(tex,"main",u,v);
              shade(base,u,v,normal[0],normal[1],normal[2],z,texel,shaded);
              const p=idx*4;
              framebuffer[p]=shaded[0];
              framebuffer[p+1]=shaded[1];
              framebuffer[p+2]=shaded[2];
              framebuffer[p+3]=255;
            }
          }
        }
        w0+=e0dx*invArea; w1+=e1dx*invArea; w2+=e2dx*invArea;
      }
      row0+=e0dy*invArea; row1+=e1dy*invArea; row2+=e2dy*invArea;
    }
    triangles++;
  }

  function clearBuffers() {
    for(let p=0;p<framebuffer.length;p+=4) {
      framebuffer[p]=bgR; framebuffer[p+1]=bgG;
      framebuffer[p+2]=bgB; framebuffer[p+3]=255;
    }
    depth.fill(Infinity);
  }
  function render(timestamp) {
    if(!running) return;
    if(!last) last=timestamp;
    const dt=Math.min((timestamp-last)/1000,0.05);
    last=timestamp;
    angle+=dt*0.65;
    clearBuffers();
    triangles=0;
    const projected=new Array(mesh.vertexCount);
    for(let i=0;i<mesh.vertexCount;i++) projected[i]=transform(vertexAt(i),angle);
    for(let i=0;i<mesh.indices.length;i+=3) {
      const ia=mesh.indices[i], ib=mesh.indices[i+1], ic=mesh.indices[i+2];
      const clipped=window.CloudPlayPipeline.clipTriangle(
        projected[ia],projected[ib],projected[ic],
        uvAt(ia),uvAt(ib),uvAt(ic)
      );
      for(const tri of clipped) {
        const v0=tri[0],v1=tri[1],v2=tri[2];
        raster(v0.p,v1.p,v2.p,v0.uv,v1.uv,v2.uv,
          colors[(i/3)%colors.length],
          normalOf(v0.p.view,v1.p.view,v2.p.view));
      }
    }
    ctx.putImageData(image,0,0);
    frames++; fpsFrames++;
    if(!fpsStart) fpsStart=timestamp;
    if(timestamp-fpsStart>=500) {
      set("core-fps",(fpsFrames*1000/(timestamp-fpsStart)).toFixed(1)+" FPS");
      fpsFrames=0; fpsStart=timestamp;
    }
    set("core-triangles",triangles);
    set("core-frames",frames);
    raf=requestAnimationFrame(render);
  }

  const start=$("core-start"), stop=$("core-stop");
  if(start) start.addEventListener("click",()=>{
    if(running) return;
    if(!framebuffer) allocate();
    running=true; last=0;
    if(status) { status.textContent="Núcleo software ejecutándose"; status.dataset.tone="good"; }
    raf=requestAnimationFrame(render);
  });
  if(stop) stop.addEventListener("click",()=>{
    running=false; cancelAnimationFrame(raf);
    if(status) { status.textContent="Núcleo detenido"; status.dataset.tone="neutral"; }
  });
  window.addEventListener("cloudplay-texture-updated",updateMemory);
  ctx.fillStyle="#071020"; ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#9aabc7"; ctx.font="16px system-ui"; ctx.textAlign="center";
  ctx.fillText("Iniciá el núcleo para renderizar",W/2,H/2);
  window.CloudPlayCore={
    updateMemory,
    version:"0.8",
    pipeline:window.CloudPlayPipeline.version,
    renderer:"cpu-software-rasterizer",
    capabilities:["indexed-meshes","near-plane-clipping","perspective-correct-uv",
      "depth-buffer","texture-sampling","fragment-shading"],
    hardwareGpu:false
  };
})();
