import {points, triangles, project, fade} from './registration.js';

const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));
function pixels(canvas,w,h){
  canvas.width=w;canvas.height=h;
  return canvas.getContext('2d',{willReadFrequently:true});
}
function raster(a,b,c,width,height,paint){
  const u=b[0]-a[0],v=b[1]-a[1],s=c[0]-a[0],t=c[1]-a[1],area=u*t-v*s;
  if(Math.abs(area)<1e-6)return;
  const xmin=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
  const xmax=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
  const ymin=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
  const ymax=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
  for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
    const dx=x+.5-a[0],dy=y+.5-a[1],j=(t*dx-s*dy)/area,k=(u*dy-v*dx)/area;
    if(j>=-1e-4&&k>=-1e-4&&j+k<=1.0001)paint(y*width+x,1-j-k,j,k);
  }
}
function rgb(data,w,h,x,y,out){
  x=clamp(x-.5,0,w-1.001);y=clamp(y-.5,0,h-1.001);
  const i=x|0,j=y|0,dx=x-i,dy=y-j,k=(w*j+i)*4;
  for(let c=0;c<3;c++){
    const p=k+c,r=k+c+w*4;
    out[c]=((1-dx)*data[p]+dx*data[p+4])*(1-dy)+((1-dx)*data[r]+dx*data[r+4])*dy;
  }
}
const canvas=()=>document.createElement('canvas');
function warp(image,m){
  const size=1000;
  const src=pixels(canvas(),image.width,image.height);
  src.drawImage(image,0,0);
  const bytes=src.getImageData(0,0,image.width,image.height).data;
  const warped=pixels(canvas(),size,size), dest=warped.createImageData(size,size);
  const col=[0,0,0];
  for(const [a,b,c] of triangles){
    const A=m[a],B=m[b],C=m[c];
    raster(points[a],points[b],points[c],size,size,(idx,s,t,u)=>{
      rgb(bytes,image.width,image.height,A[0]*s+B[0]*t+C[0]*u,A[1]*s+B[1]*t+C[1]*u,col);
      for(let k=0;k<3;k++)dest.data[idx*4+k]=col[k];
      dest.data[idx*4+3]=255;
    });
  }
  warped.putImageData(dest,0,0);
  const diffuse=pixels(canvas(),size,size);
  diffuse.filter='blur(32px)';diffuse.drawImage(warped.canvas,0,0);
  const smooth=diffuse.getImageData(0,0,size,size).data;
  const mean=[0,0,0];
  for(const [x,y] of [[392,467],[604,467],[467,412],[529,412]]){
    for(let k=0;k<3;k++)mean[k]+=smooth[(y*size+x)*4+k]/4;
  }
  src.canvas.width=warped.canvas.width=diffuse.canvas.width=1;
  return {smooth,mean,data:dest.data};
}

// UV coordinates live on the animated skin. The incoming landmarks are
// collected in a frontal reference, then projected through each triangle
// into that UV space, leaving ears, eyes, eyelashes and teeth independent.
export async function bakeSkin(geometry,atlas,views){
  const tex=new Image();tex.src=atlas;await tex.decode();
  const width=tex.naturalWidth,height=tex.naturalHeight;
  const ctx=pixels(canvas(),width,height);
  ctx.drawImage(tex,0,0);
  const base=ctx.getImageData(0,0,width,height);
  const projected=views.map(({image,m,score})=>({...warp(image,m),score})).sort((a,b)=>b.score-a.score);
  const {position:p,uv}=geometry.attributes,ix=geometry.index;
  const rgb1=[0,0,0],rgb2=[0,0,0],avg=[0,0,0];
  const tmpl=[195,147,127];
  const vertices=Array.from({length:p.count},(_,i)=>({xy:project(p.getX(i),p.getY(i)),
    z:p.getZ(i),uv:[uv.getX(i)*width,(1-uv.getY(i))*height]}));
  for(let f=0;f<ix.count;f+=3){
    const A=vertices[ix.getX(f)],B=vertices[ix.getX(f+1)],C=vertices[ix.getX(f+2)];
    if(A.z>-.052||A.uv[0]>1093||A.xy[1]>815)continue;
    raster(A.uv,B.uv,C.uv,width,height,(idx,s,t,u)=>{
      const x=A.xy[0]*s+B.xy[0]*t+C.xy[0]*u,y=A.xy[1]*s+B.xy[1]*t+C.xy[1]*u;
      const z=A.z*s+B.z*t+C.z*u;
      const X=Math.abs(x-500);
      const eyeDist=Math.hypot((X-101)/53,(y-364)/19);
      const alpha=fade(.054,.105,-z)*fade(240,188,X)*fade(230,307,y)*fade(740,662,y)*
        fade(.70,1.14,eyeDist)*fade(1.02,.80,Math.hypot((x-500)/256,(y-451)/312));
      if(alpha<.001)return;
      let sum=0;
      avg.fill(0);
      for(const [j,pic] of projected.entries()){
        const k=4*(Math.floor(x)+1000*Math.floor(y));
        if(!pic.data[k+3])continue;
        // An occluder in one frame (phone, hand, stray hair) should not
        // become a permanent mark. Reject inconsistent colour at that texel.
        const first=projected[0].data;
        const err=Math.abs(pic.data[k]-first[k])+Math.abs(pic.data[k+1]-first[k+1])+Math.abs(pic.data[k+2]-first[k+2]);
        const weight=pic.score*(j===0?1.9:.61*fade(1.35,2.4,eyeDist)*fade(150,70,err));
        if(weight<.001)continue;
        rgb(pic.data,1000,1000,x,y,rgb1);rgb(pic.smooth,1000,1000,x,y,rgb2);
        const light=(rgb2[0]+rgb2[1]+rgb2[2])/3;
        for(let q=0;q<3;q++){
          const restore=clamp((tmpl[q]-pic.mean[q])*.60,-33,42);
          const detail=rgb1[q]-rgb2[q];
          const remove=clamp((light-(pic.mean[0]+pic.mean[1]+pic.mean[2])/3)*.28,-20,18);
          avg[q]+=weight*(rgb2[q]+restore+detail*.96-remove);
        }
        sum+=weight;
      }
      if(sum<.001)return;
      for(let q=0;q<3;q++){
        const k=idx*4+q;
        base.data[k]+=(avg[q]/sum-base.data[k])*(.93*alpha);
      }
    });
  }
  ctx.putImageData(base,0,0);
  const url=ctx.canvas.toDataURL('image/webp',.963);
  ctx.canvas.width=1;
  return url;
}
