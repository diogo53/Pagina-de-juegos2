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

  // Linux desktop mode: start both the adapter diagnostic and CPU software core.
  if (new URLSearchParams(location.search).get("cloudplay_linux") === "1") {
    window.addEventListener("load", () => {
      $("gpu-start")?.click();
      $("core-start")?.click();
    }, { once: true });
  }
})();