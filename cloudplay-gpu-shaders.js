/* CloudPlay Shader Library 0.2 — reusable-output CPU shader stages. */
(() => {
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const lightX=-.45/Math.hypot(-.45,.75,1),lightY=.75/Math.hypot(-.45,.75,1),lightZ=1/Math.hypot(-.45,.75,1);
  const vertex=(position,angle)=>{
    const [x,y,z]=position,c=Math.cos(angle),s=Math.sin(angle);
    const x1=x*c-z*s,z1=x*s+z*c;
    const tilt=angle*.73,ct=Math.cos(tilt),st=Math.sin(tilt);
    const y2=y*ct-z1*st,z2=y*st+z1*ct+4.2;
    const f=310/z2;
    return {screen:[320+x1*f,180-y2*f],depth:z2,view:[x1,y2,z2]};
  };
  // Hot-path shader: writes into a caller-owned buffer and creates no result array.
  function fragmentInto(base,u,v,nx,ny,nz,depth,texel,out){
    const nl=Math.hypot(nx,ny,nz)||1;
    const diffuse=Math.max(0,(nx*lightX+ny*lightY+nz*lightZ)/nl);
    const tile=((Math.floor(u*10)+Math.floor(v*10))&1)?1:.78;
    const distance=clamp(1-(depth-3)*.075,.58,1);
    const intensity=(.24+.76*diffuse)*tile*distance;
    out[0]=base[0]*texel[0]/255*intensity;
    out[1]=base[1]*texel[1]/255*intensity;
    out[2]=base[2]*texel[2]/255*intensity;
    out[3]=255;
    return out;
  }
  const fragment=({base,uv,normal,depth,texel=[255,255,255,255]})=>{
    const out=[0,0,0,255];
    return fragmentInto(base,uv[0],uv[1],normal[0],normal[1],normal[2],depth,texel,out);
  };
  window.CloudPlayShaders={vertex,fragment,fragmentInto,version:"CloudPlay Fragment v0.2"};
})();
