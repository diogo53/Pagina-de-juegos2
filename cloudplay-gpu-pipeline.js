/* CloudPlay Graphics Pipeline 0.2
 * CPU-side primitive assembly and near-plane clipping.
 * This is a software graphics stage, not a native GPU driver.
 */
(() => {
  const NEAR = 0.12;
  const mix = (a,b,t) => ({
    x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:a.z+(b.z-a.z)*t,
    view:a.view.map((v,i)=>v+(b.view[i]-v)*t)
  });
  const mixUV = (a,b,t) => [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
  function clipTriangle(a,b,c,ua,ub,uc,near=NEAR) {
    let polygon=[{p:a,uv:ua},{p:b,uv:ub},{p:c,uv:uc}],out=[];
    for(let i=0;i<polygon.length;i++){
      const cur=polygon[i],prev=polygon[(i+polygon.length-1)%polygon.length];
      const ci=cur.p.z>=near, pi=prev.p.z>=near;
      if(ci!==pi){
        const t=(near-prev.p.z)/(cur.p.z-prev.p.z);
        out.push({p:mix(prev.p,cur.p,t),uv:mixUV(prev.uv,cur.uv,t)});
      }
      if(ci)out.push(cur);
    }
    if(out.length<3)return [];
    const tris=[];
    for(let i=1;i<out.length-1;i++)tris.push([out[0],out[i],out[i+1]]);
    return tris;
  }
  function bounds(a,b,c,width,height){
    const minX=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)));
    const maxX=Math.min(width-1,Math.ceil(Math.max(a.x,b.x,c.x)));
    const minY=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y)));
    const maxY=Math.min(height-1,Math.ceil(Math.max(a.y,b.y,c.y)));
    return {minX,maxX,minY,maxY,visible:maxX>=minX&&maxY>=minY};
  }
  window.CloudPlayPipeline={clipTriangle,bounds,nearPlane:NEAR,version:"0.2"};
})();