# CloudPlay Virtual GPU — arquitectura y referencias

## Estado real del proyecto
CloudPlay es un prototipo de rasterizador por software. El núcleo actual transforma vértices, recorta triángulos contra el plano cercano, interpola UV con corrección de perspectiva, consulta texturas, prueba profundidad y escribe un framebuffer. Todo esto usa CPU y RAM.

La nueva capa Runtime 0.1 agrega:
- identificadores de recursos y memoria administrada;
- buffers tipados de vértices e índices;
- recursos de textura RGBA;
- encoder de comandos con validación;
- cola de envío con contadores de draw calls y triángulos;
- límites para tamaños y cantidad de comandos.

La cola todavía valida y contabiliza comandos; no es una implementación Vulkan/OpenGL ni ejecuta comandos de juegos comerciales.

## Arquitectura objetivo
```
Juego / aplicación
       |
       v
API compatible (futuro: Vulkan/OpenGL; DXVK/Wine serían capas aparte)
       |
       v
Traductor de API y shaders (pendiente)
       |
       v
CloudPlay Runtime: recursos + command buffers
       |
       v
Pipeline: vertex -> clipping -> raster -> fragment -> depth/blend
       |
       v
Framebuffer en RAM
       |
       v
Codificador de vídeo y streaming de baja latencia (pendiente)
       |
       v
Cliente Android / navegador
```

## Ideas técnicas tomadas de documentación pública
1. **Mesa / Gallium:** separar frontends de API, drivers y winsys permite reutilizar componentes. CloudPlay adopta la separación modular como guía, sin copiar el código de Mesa.
2. **LLVMpipe:** Mesa documenta un rasterizador software que compila etapas de shaders a código nativo y distribuye trabajo en múltiples hilos. Es una referencia de rendimiento para una futura versión nativa; el JavaScript actual no hace JIT LLVM ni paralelismo de ese tipo.
3. **Lavapipe:** Mesa mantiene un driver Vulkan software que se apoya en LLVMpipe. Es una ruta realista para ofrecer Vulkan en Linux sin GPU dedicada, aunque el rendimiento depende de la CPU y no garantiza compatibilidad/performance de juegos.
4. **Command buffers:** las APIs gráficas modernas agrupan comandos y recursos antes de enviarlos. CloudPlay Runtime empieza con una cola propia pequeña; no declara compatibilidad Vulkan.

## Renderizador por tiles 0.9
El núcleo agrupa triángulos en tiles de 32×32 píxeles y procesa cada bloque por separado. La versión web sigue en un solo hilo; aún no usa Web Workers ni LLVM/JIT.

## Camino de compatibilidad para videojuegos
- Wine/Proton: compatibilidad para ejecutar juegos Windows en Linux.
- DXVK: traduce Direct3D 8/9/10/11 a Vulkan; Direct3D 12 usa vkd3d-proton.
- Mesa Lavapipe: Vulkan por software en CPU; permite compatibilidad de API, no rendimiento equivalente a una GPU dedicada.
- Sunshine/Moonlight: streaming; requiere un host que renderice y codifique vídeo.
- Anti-cheat: compatibilidad depende de cada juego y proveedor.

## Próximas etapas
- [x] Rasterizador software inicial.
- [x] Geometría indexada y texturas.
- [x] Clipping y depth buffer.
- [x] Gestor de recursos y command queue experimental.
- [ ] Tests automatizados de clipping, profundidad, textura y validación de comandos.
- [ ] Renderizado por tiles y ejecución paralela segura.
- [ ] Proceso de render en servidor y API autenticada.
- [ ] Framebuffer remoto, compresión y streaming.
- [ ] Evaluar integración nativa con Mesa/Lavapipe en un host Linux con recursos suficientes.
- [ ] Compatibilidad de juegos y anti-cheat: pruebas por juego, sin prometer compatibilidad universal.

## Límites
Software GPU no crea capacidad de cómputo gratis. El trabajo se ejecuta en CPU; renderizado de juegos 3D complejos puede ser demasiado lento. El servidor gratuito de hosting web no debe considerarse una máquina de gaming. La fase remota requiere un proceso persistente con CPU/RAM asignadas, almacenamiento y límites de uso, y el streaming requiere ancho de banda.

## Referencias públicas
- Mesa project: https://mesa3d.org/
- LLVMpipe official docs: https://docs.mesa3d.org/drivers/llvmpipe.html
- Mesa source tree / Gallium / Lavapipe: https://docs.mesa3d.org/sourcetree.html
- Vulkan command submission background: https://docs.mesa3d.org/drivers/radv.html


## Fuentes técnicas consultadas
- LLVMpipe: https://docs.mesa3d.org/drivers/llvmpipe.html
- Mesa drivers: https://docs.mesa3d.org/systems.html
- Lavapipe: https://docs.mesa3d.org/drivers/lavapipe.html
- DXVK: https://github.com/doitsujin/DXVK
- Proton: https://github.com/ValveSoftware/Proton
- Sunshine: https://docs.lizardbyte.dev/projects/sunshine/latest/
