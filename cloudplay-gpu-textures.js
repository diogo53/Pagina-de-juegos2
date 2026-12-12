/* CloudPlay Texture Memory 0.1 — CPU/RAM-backed texture store. */
(() => {
  const textures=new Map();
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  function add(name,width,height,pixels){
    if(!(pixels instanceof Uint8ClampedArray)||pixels.length!==width*height*4)throw new Error("Datos de textura inválidos.");
    textures.set(name,{width,height,pixels});
    window.dispatchEvent(new Event("cloudplay-texture-updated"));
    drawPreview();
  }
  function checker(size=128){
    const p=new Uint8ClampedArray(size*size*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const check=((Math.floor(x/16)+Math.floor(y/16))%2)===0;
      const stripe=(x%32<3||y%32<3);
      const k=(y*size+x)*4;
      p[k]=stripe?235:(check?48:20);p[k+1]=stripe?245:(check?150:70);p[k+2]=stripe?255:(check?235:135);p[k+3]=255;
    }
    add("main",size,size,p);
  }
  function sample(name,u,v){
    const tex=textures.get(name);if(!tex)return [255,255,255,255];
    // Bilinear filtering, repeat addressing.
    u=((u%1)+1)%1;v=((v%1)+1)%1;
    const fx=u*(tex.width-1),fy=(1-v)*(tex.height-1),x0=Math.floor(fx),y0=Math.floor(fy),x1=Math.min(tex.width-1,x0+1),y1=Math.min(tex.height-1,y0+1);
    const tx=fx-x0,ty=fy-y0,out=[];
    for(let c=0;c<4;c++){
      const at=(x,y)=>tex.pixels[(y*tex.width+x)*4+c];
      const top=at(x0,y0)*(1-tx)+at(x1,y0)*tx,bottom=at(x0,y1)*(1-tx)+at(x1,y1)*tx;
      out[c]=Math.round(top*(1-ty)+bottom*ty);
    }
    return out;
  }
  // Reusable result buffer: avoids allocating a new RGBA array for every shaded pixel.
  const fastSample=[255,255,255,255];
  function sampleFast(name,u,v){
    const tex=textures.get(name);if(!tex)return fastSample;
    u=((u%1)+1)%1;v=((v%1)+1)%1;
    const x=Math.min(tex.width-1,Math.floor(u*tex.width));
    const y=Math.min(tex.height-1,Math.floor((1-v)*tex.height));
    const k=(y*tex.width+x)*4,p=tex.pixels;
    fastSample[0]=p[k];fastSample[1]=p[k+1];fastSample[2]=p[k+2];fastSample[3]=p[k+3];
    return fastSample;
  }
  function memoryBytes(){let n=0;for(const t of textures.values())n+=t.pixels.byteLength;return n;}
  function count(){return textures.size;}
  function drawPreview(){
    const canvas=document.getElementById("texture-preview");if(!canvas)return;
    const t=textures.get("main");if(!t)return;
    const c=canvas.getContext("2d");const frame=new ImageData(new Uint8ClampedArray(t.pixels),t.width,t.height);
    const temp=document.createElement("canvas");temp.width=t.width;temp.height=t.height;temp.getContext("2d").putImageData(frame,0,0);
    c.clearRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=false;c.drawImage(temp,0,0,canvas.width,canvas.height);
  }
  function loadImage(file){
    return new Promise((resolve,reject)=>{
      if(!file||!file.type.startsWith("image/"))return reject(new Error("Elegí un archivo de imagen."));
      const url=URL.createObjectURL(file),img=new Image();
      img.onload=()=>{
        const max=512,scale=Math.min(1,max/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale));
        const c=document.createElement("canvas");c.width=w;c.height=h;const cx=c.getContext("2d",{willReadFrequently:true});cx.drawImage(img,0,0,w,h);
        const pixels=cx.getImageData(0,0,w,h).data;add("main",w,h,new Uint8ClampedArray(pixels));URL.revokeObjectURL(url);resolve({width:w,height:h});
      };
      img.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("No se pudo leer esa imagen."));};
      img.src=url;
    });
  }
  window.CloudPlayTextures={add,checker,sample,sampleFast,memoryBytes,count,loadImage,version:"0.2"};
  checker();
  const input=document.getElementById("texture-upload"),message=document.getElementById("texture-message");
  if(input)input.addEventListener("change",async()=>{
    try{const result=await loadImage(input.files[0]);if(message)message.textContent="Textura cargada: "+result.width+" × "+result.height+" px.";}
    catch(e){if(message)message.textContent=e.message;}
    input.value="";
  });
  drawPreview();
})();
