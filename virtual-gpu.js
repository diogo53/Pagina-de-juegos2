/* CloudPlay Virtual GPU Engine
 * Uses the browser's real WebGPU/WebGL adapter when available.
 * The fallback is a software status/demo, not a fabricated hardware GPU.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const state = { mode: "not-started", device: null, gl: null, buffer: null, frames: 0, running: false };
  const setStatus = (text, tone = "neutral") => {
    $("gpu-status").textContent = text;
    $("gpu-status").dataset.tone = tone;
  };
  const setInfo = (id, value) => { $(id).textContent = value; };
  const drawWebGPU = async () => {
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) throw new Error("El navegador no encontró un adaptador WebGPU.");
    const device = await adapter.requestDevice();
    state.device = device;
    const canvas = $("gpu-canvas");
    const context = canvas.getContext("webgpu");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    const shader = device.createShaderModule({ code: `
      @vertex fn vertexMain(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        var p = array<vec2f, 3>(vec2f(0.0, 0.72), vec2f(-0.68, -0.55), vec2f(0.68, -0.55));
        return vec4f(p[i], 0.0, 1.0);
      }
      @fragment fn fragmentMain() -> @location(0) vec4f {
        return vec4f(0.22, 0.67, 1.0, 1.0);
      }` });
    const pipeline = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: shader, entryPoint: "vertexMain" },
      fragment: { module: shader, entryPoint: "fragmentMain", targets: [{ format }] },
      primitive: { topology: "triangle-list" }
    });
    const render = () => {
      if (!state.running) return;
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({ colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: { r: 0.025, g: 0.055, b: 0.11, a: 1 },
        loadOp: "clear", storeOp: "store"
      }]});
      pass.setPipeline(pipeline);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      state.frames++;
      setInfo("gpu-frames", String(state.frames));
      requestAnimationFrame(render);
    };
    state.mode = "WebGPU";
    state.running = true;
    render();
    let label = "Adaptador WebGPU disponible";
    try {
      if (adapter.requestAdapterInfo) {
        const info = await adapter.requestAdapterInfo();
        label = [info.vendor, info.architecture, info.device].filter(Boolean).join(" · ") || label;
      }
    } catch (_) {}
    setInfo("gpu-adapter", label);
    setInfo("gpu-limits", "Máx. buffer: " + Math.round(device.limits.maxBufferSize / 1048576) + " MB (límite API)");
    setStatus("WebGPU activo en este navegador", "good");
  };
  const drawWebGL = () => {
    const canvas = $("gpu-canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) throw new Error("WebGPU y WebGL no están disponibles en este navegador.");
    state.gl = gl;
    const vertex = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vertex, "attribute vec2 p; void main(){gl_Position=vec4(p,0.0,1.0);}");
    gl.compileShader(vertex);
    const fragment = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fragment, "precision mediump float; void main(){gl_FragColor=vec4(0.22,0.67,1.0,1.0);}");
    gl.compileShader(fragment);
    if (!gl.getShaderParameter(vertex, gl.COMPILE_STATUS) || !gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) throw new Error("No se pudieron compilar los shaders WebGL.");
    const program = gl.createProgram();
    gl.attachShader(program, vertex); gl.attachShader(program, fragment); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("No se pudo crear el programa WebGL.");
    gl.useProgram(program);
    const vertices = new Float32Array([0, .72, -.68, -.55, .68, -.55]);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const render = () => {
      if (!state.running) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(.025, .055, .11, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      state.frames++;
      setInfo("gpu-frames", String(state.frames));
      requestAnimationFrame(render);
    };
    state.mode = "WebGL";
    state.running = true;
    render();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    setInfo("gpu-adapter", ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "Adaptador WebGL (detalle no expuesto)");
    setInfo("gpu-limits", "Textura máx.: " + gl.getParameter(gl.MAX_TEXTURE_SIZE) + " px");
    setStatus("WebGL activo en este navegador", "good");
  };
  async function start() {
    $("gpu-start").disabled = true;
    state.running = false; state.frames = 0;
    setInfo("gpu-frames", "0");
    try {
      if ("gpu" in navigator) await drawWebGPU();
      else drawWebGL();
    } catch (err) {
      try {
        state.running = false;
        if (state.device) { state.device.destroy(); state.device = null; }
        drawWebGL();
        setStatus("WebGPU no inició; se está usando WebGL", "warn");
      } catch (fallbackError) {
        setStatus("No se pudo iniciar el motor gráfico", "bad");
        setInfo("gpu-adapter", fallbackError.message || err.message);
      }
    } finally { $("gpu-start").disabled = false; }
  }
  $("gpu-start").addEventListener("click", start);
  $("gpu-stop").addEventListener("click", () => {
    state.running = false;
    if (state.device) { state.device.destroy(); state.device = null; }
    setStatus("Motor detenido", "neutral");
  });
  $("memory-test").addEventListener("click", () => {
    try {
      const bytes = 8 * 1024 * 1024;
      state.buffer = new ArrayBuffer(bytes);
      const view = new Uint8Array(state.buffer);
      for (let i = 0; i < view.length; i += 4096) view[i] = (i / 4096) & 255;
      setInfo("memory-status", "Prueba correcta: 8 MB de RAM del navegador reservados (no es VRAM).");
    } catch (err) {
      setInfo("memory-status", "El navegador no pudo reservar el bloque de prueba.");
    }
  });
  setInfo("gpu-adapter", "Todavía no se inició");
  setInfo("gpu-limits", "—");

  // CloudPlay Arcade: juego 2D jugable, con controles táctiles y teclado.
  (() => {
    const canvas = document.getElementById("game-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const scoreEl = document.getElementById("game-score");
    const bestEl = document.getElementById("game-best");
    const fpsEl = document.getElementById("game-fps");
    const keys = new Set();
    let player, stars, orbs, score, running=false, paused=false, last=0, fpsFrames=0, fpsTime=0, fps=0, best=0, lastSpawn=0;
    try { best = Number(localStorage.getItem("cloudplay_arcade_best") || 0); } catch (_) {}
    bestEl.textContent = best;
    const W=960,H=540;
    function reset() {
      player={x:W/2,y:H-78,r:17,speed:300,shield:1};
      stars=Array.from({length:90},()=>({x:Math.random()*W,y:Math.random()*H,z:0.5+Math.random()*2}));
      orbs=[];score=0;lastSpawn=0;scoreEl.textContent="0";running=true;paused=false;last=0;
    }
    function spawn() {
      const r=12+Math.random()*15;
      orbs.push({x:35+Math.random()*(W-70),y:-r,r,v:90+Math.random()*100,phase:Math.random()*6.28});
    }
    function draw() {
      const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,"#07152b");g.addColorStop(1,"#101b35");ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
      ctx.fillStyle="#d7eaff";
      for(const s of stars){ctx.globalAlpha=.35+s.z*.25;ctx.fillRect(s.x,s.y,1.5*s.z,1.5*s.z);}ctx.globalAlpha=1;
      for(const o of orbs){ctx.save();ctx.shadowBlur=20;ctx.shadowColor="#61c7ff";ctx.fillStyle="#70d8ff";ctx.beginPath();ctx.arc(o.x,o.y,o.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#e5f8ff";ctx.lineWidth=2;ctx.stroke();ctx.restore();}
      if(player){ctx.save();ctx.translate(player.x,player.y);ctx.shadowBlur=22;ctx.shadowColor="#72baff";ctx.fillStyle="#8bc8ff";ctx.beginPath();ctx.moveTo(0,-23);ctx.lineTo(18,17);ctx.lineTo(0,10);ctx.lineTo(-18,17);ctx.closePath();ctx.fill();ctx.strokeStyle="#e8f6ff";ctx.stroke();ctx.restore();}
      if(!running||paused){ctx.fillStyle="rgba(3,8,20,.55)";ctx.fillRect(0,0,W,H);ctx.textAlign="center";ctx.fillStyle="#fff";ctx.font="bold 34px system-ui";ctx.fillText(paused?"PAUSADO": "CLOUDPLAY ARCADE",W/2,H/2-8);ctx.font="18px system-ui";ctx.fillStyle="#b9d6ff";ctx.fillText(paused?"Tocá continuar para seguir":"Evitá los orbes y sumá puntos",W/2,H/2+30);}
    }
    function tick(t) {
      requestAnimationFrame(tick);
      if(!running||paused){draw();return;}
      if(!last)last=t;const dt=Math.min((t-last)/1000,.04);last=t;
      fpsFrames++;fpsTime+=dt;if(fpsTime>=.5){fps=Math.round(fpsFrames/fpsTime);fpsFrames=0;fpsTime=0;fpsEl.textContent=fps;}
      const dx=(keys.has("ArrowRight")||keys.has("KeyD")?1:0)-(keys.has("ArrowLeft")||keys.has("KeyA")?1:0);
      const dy=(keys.has("ArrowDown")||keys.has("KeyS")?1:0)-(keys.has("ArrowUp")||keys.has("KeyW")?1:0);
      const boost=keys.has("Space")?1.65:1;
      player.x=Math.max(22,Math.min(W-22,player.x+dx*player.speed*boost*dt));
      player.y=Math.max(28,Math.min(H-28,player.y+dy*player.speed*boost*dt));
      lastSpawn+=dt;if(lastSpawn>Math.max(.28,1.05-score/500)){spawn();lastSpawn=0;}
      for(const o of orbs){o.y+=o.v*dt;o.x+=Math.sin(t/500+o.phase)*22*dt;}
      orbs=orbs.filter(o=>o.y<H+40);
      for(const o of orbs){if(Math.hypot(o.x-player.x,o.y-player.y)<o.r+13){running=false;best=Math.max(best,score);bestEl.textContent=best;try{localStorage.setItem("cloudplay_arcade_best",String(best));}catch(_){}break;}}
      score+=Math.round(dt*10);scoreEl.textContent=score;
      for(const s of stars){s.y+=35*s.z*dt;if(s.y>H){s.y=0;s.x=Math.random()*W;}}
      draw();
    }
    document.getElementById("game-start").addEventListener("click",reset);
    document.getElementById("game-pause").addEventListener("click",()=>{if(running)paused=!paused;else if(player){paused=false;running=true;last=0;}});
    document.getElementById("game-fullscreen").addEventListener("click",async()=>{try{if(canvas.requestFullscreen)await canvas.requestFullscreen();}catch(_){}});
    window.addEventListener("keydown",e=>{if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].includes(e.code))e.preventDefault();keys.add(e.code);});
    window.addEventListener("keyup",e=>keys.delete(e.code));
    window.addEventListener("blur",()=>keys.clear());
    document.querySelectorAll("#touch-controls [data-key]").forEach(b=>{
      const k=b.dataset.key;
      b.addEventListener("pointerdown",e=>{e.preventDefault();keys.add(k);b.setPointerCapture?.(e.pointerId);});
      for(const ev of ["pointerup","pointercancel","lostpointercapture"])b.addEventListener(ev,()=>keys.delete(k));
    });
    draw();requestAnimationFrame(tick);
  })();

})();