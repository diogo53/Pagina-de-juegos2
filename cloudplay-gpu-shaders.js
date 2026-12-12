/* CloudPlay GPU Shader Library 0.1
 * Small programmable software shader stages. CPU only.
 */
(() => {
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const normalize=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
  const vertex=(position,angle)=>{
    const [x,y,z]=position,c=Math.cos(angle),s=Math.sin(angle);
    const x1=x*c-z*s,z1=x*s+z*c;
    const tilt=angle*.73, y2=y*Math.cos(tilt)-z1*Math.sin(tilt);
    const z2=y*Math.sin(tilt)+z1*Math.cos(tilt)+4.2;
    const f=310/z2;
    return {screen:[320+x1*f,180-y2*f],depth:z2,view:[x1,y2,z2]};
  };
  // Fragment shader: checker texture + Lambert diffuse + subtle ambient light.
  const fragment=({base,uv,normal,depth,texel=[255,255,255,255]})=>{
    const light=normalize([-.45,.75,1]);
    const n=normalize(normal);
    const diffuse=Math.max(0,n[0]*light[0]+n[1]*light[1]+n[2]*light[2]);
    const tile=((Math.floor(uv[0]*10)+Math.floor(uv[1]*10))&1) ? 1 : .78;
    const distance=clamp(1-(depth-3.0)*.075,.58,1);
    const intensity=(.24+.76*diffuse)*tile*distance;
    return [base[0]*texel[0]/255*intensity,base[1]*texel[1]/255*intensity,base[2]*texel[2]/255*intensity,255];
  };
  window.CloudPlayShaders={vertex,fragment,version:"CloudPlay Fragment v0.1"};
})();
