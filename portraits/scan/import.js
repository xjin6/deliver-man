import {examine} from './landmarks.js';
import {align,solve,apertures} from './registration.js';
import {bakeSkin} from './projection.js';
import {createScan} from './identity.js';
import { localRider } from '../local.js';

const yieldPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));

export async function fitPhotos(images,geometry,progress=()=>{}) {
  progress('定位五官…');await yieldPaint();
  const faces=await examine(images);
  const views=faces.map((found,index)=>{
    if(found.length!==1)throw Error('第 '+(index+1)+' 张照片需要清楚拍到一张脸。');
    const m=found[0],fit=align(m);
    return {image:images[index],m,fit,score:fit.weight};
  });
  const best=Math.max(...views.map(v=>v.fit.aperture));
  if(best<.052)throw Error('请提供一张睁眼、直视镜头的正面照。');
  progress('拟合头型和皮肤…');await yieldPaint();
  const field=solve(views.map(v=>v.fit));
  const skin=await bakeSkin(geometry,localRider.skin,views);
  if(!skin.startsWith('data:image/webp;base64,'))throw Error('请用支持 WebP 的桌面浏览器导入照片。');
  return createScan(field,skin,apertures(views.map(v=>v.fit)));
}

export async function readPhotos(files,geometry,progress) {
  if(!files.length||files.length>3)throw Error('请选择一至三张同一个人的照片。');
  const images=[];
  try{
    for(const file of files){
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>24000000)
        throw Error('请使用小于 24 MB 的 JPG、PNG 或 WebP 照片。');
      const src=URL.createObjectURL(file);
      try{
        const image=new Image();
        image.src=src;await image.decode();
        const s=Math.min(1,2048/Math.max(image.width,image.height));
        const canvas=document.createElement('canvas');
        canvas.width=Math.round(image.width*s);canvas.height=Math.round(image.height*s);
        canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
        images.push(canvas);
      }finally{URL.revokeObjectURL(src);}
    }
    return await fitPhotos(images,geometry,progress);
  }finally{for(const canvas of images)canvas.width=1;}
}
