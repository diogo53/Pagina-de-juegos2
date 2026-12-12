/* CloudPlay Geometry Engine 0.1 — indexed mesh buffers in browser RAM. */
(() => {
  const meshes=new Map();
  function createMesh(name,positions,indices,uvs){
    if(!Array.isArray(positions)||!Array.isArray(indices)||positions.length%3!==0||indices.length%3!==0)throw new Error("Geometría inválida.");
    const vertexCount=positions.length/3;
    if(indices.some(i=>!Number.isInteger(i)||i<0||i>=vertexCount))throw new Error("Índice de vértice fuera de rango.");
    if(uvs&&uvs.length!==vertexCount*2)throw new Error("Coordenadas UV inválidas.");
    const mesh={name,vertices:new Float32Array(positions),indices:new Uint16Array(indices),uvs:new Float32Array(uvs||Array(vertexCount*2).fill(0)),vertexCount,triangleCount:indices.length/3};
    meshes.set(name,mesh);return mesh;
  }
  function get(name){return meshes.get(name)||null;}
  function memoryBytes(){let n=0;for(const m of meshes.values())n+=m.vertices.byteLength+m.indices.byteLength+m.uvs.byteLength;return n;}
  function stats(){let vertices=0,triangles=0;for(const m of meshes.values()){vertices+=m.vertexCount;triangles+=m.triangleCount;}return {meshes:meshes.size,vertices,triangles,bytes:memoryBytes()};}
  const positions=[
    -1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1,
    -1,-1,1, 1,-1,1, 1,1,1, -1,1,1
  ];
  const indices=[0,1,2,0,2,3,4,6,5,4,7,6,0,4,5,0,5,1,3,2,6,3,6,7,1,5,6,1,6,2,0,3,7,0,7,4];
  const uvs=[0,0,1,0,1,1,0,1,0,0,1,0,1,1,0,1];
  createMesh("cube",positions,indices,uvs);
  window.CloudPlayGeometry={createMesh,get,stats,memoryBytes,version:"0.1"};
})();
