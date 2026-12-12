/* CloudPlay GPU Runtime 0.1
 * Resource handles and a validated CPU command queue.
 * Prototype API layer; it does not implement Vulkan/OpenGL or execute game binaries.
 */
(() => {
  "use strict";
  const resources = new Map();
  let nextId = 1;
  let submitted = 0, drawCalls = 0, triangles = 0, rejected = 0;
  const MAX_COMMANDS = 4096;

  function createBuffer(data, usage = "vertex") {
    if (!ArrayBuffer.isView(data) || data instanceof DataView) {
      throw new TypeError("El buffer debe ser un TypedArray.");
    }
    const copy = new data.constructor(data);
    const id = nextId++;
    resources.set(id, { id, kind: "buffer", usage, data: copy, bytes: copy.byteLength });
    return id;
  }
  function createTexture(width, height, pixels) {
    if (!Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1 || width > 4096 || height > 4096 ||
        !(pixels instanceof Uint8Array || pixels instanceof Uint8ClampedArray) ||
        pixels.byteLength !== width * height * 4) {
      throw new TypeError("Textura RGBA inválida o demasiado grande.");
    }
    const id = nextId++;
    resources.set(id, { id, kind: "texture", width, height, data: new Uint8Array(pixels), bytes: pixels.byteLength });
    return id;
  }
  function destroy(id) { return resources.delete(id); }
  function get(id) { return resources.get(id) || null; }
  function memoryBytes() {
    let bytes = 0;
    for (const r of resources.values()) bytes += r.bytes;
    return bytes;
  }
  function stats() {
    let buffers = 0, textures = 0;
    for (const r of resources.values()) r.kind === "buffer" ? buffers++ : textures++;
    return { resources: resources.size, buffers, textures, memoryBytes: memoryBytes(),
      submitted, drawCalls, triangles, rejected };
  }
  function createCommandEncoder(label = "CloudPlay command buffer") {
    const commands = [];
    let finished = false;
    function push(command) {
      if (finished) throw new Error("El command buffer ya fue cerrado.");
      if (commands.length >= MAX_COMMANDS) throw new Error("Límite de comandos alcanzado.");
      commands.push(command);
    }
    return {
      clearColor(r, g, b, a = 1) {
        for (const v of [r,g,b,a]) if (!Number.isFinite(v) || v < 0 || v > 1) throw new RangeError("Color fuera de rango.");
        push({ op: "clear", color: [r,g,b,a] });
      },
      drawIndexed({ indexBuffer, vertexBuffer, indexCount, firstIndex = 0 }) {
        if (!Number.isInteger(indexCount) || indexCount < 3 || indexCount % 3 !== 0 ||
            !Number.isInteger(firstIndex) || firstIndex < 0) throw new RangeError("Rango de índices inválido.");
        push({ op: "drawIndexed", indexBuffer, vertexBuffer, indexCount, firstIndex });
      },
      finish() {
        if (finished) throw new Error("El command buffer ya fue cerrado.");
        finished = true;
        return Object.freeze({ label: String(label), commands: commands.slice() });
      }
    };
  }
  function submit(commandBuffers) {
    if (!Array.isArray(commandBuffers) || commandBuffers.length > 64) throw new TypeError("Lista de command buffers inválida.");
    let localDraws = 0, localTriangles = 0, localClears = 0;
    for (const buffer of commandBuffers) {
      if (!buffer || !Array.isArray(buffer.commands) || buffer.commands.length > MAX_COMMANDS) {
        rejected++; throw new TypeError("Command buffer inválido.");
      }
      for (const cmd of buffer.commands) {
        if (cmd.op === "clear") { localClears++; continue; }
        if (cmd.op !== "drawIndexed") { rejected++; throw new Error("Comando desconocido."); }
        const ib = get(cmd.indexBuffer), vb = get(cmd.vertexBuffer);
        if (!ib || ib.kind !== "buffer" || ib.usage !== "index" ||
            !vb || vb.kind !== "buffer" || vb.usage !== "vertex" ||
            cmd.firstIndex + cmd.indexCount > ib.data.length) {
          rejected++; throw new Error("Recursos o índices no válidos para drawIndexed.");
        }
        localDraws++;
        localTriangles += cmd.indexCount / 3;
      }
    }
    submitted += commandBuffers.length;
    drawCalls += localDraws;
    triangles += localTriangles;
    return { commandBuffers: commandBuffers.length, clears: localClears,
      drawCalls: localDraws, triangles: localTriangles, accepted: true };
  }
  window.CloudPlayRuntime = {
    createBuffer, createTexture, destroy, get, memoryBytes, stats,
    createCommandEncoder, submit, version: "0.1",
    backend: "validated-cpu-command-queue"
  };
})();