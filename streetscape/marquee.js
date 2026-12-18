import * as T from 'three';
import {isEnglish} from './atlas.js';

const paint=['#792c20','#185040','#774333','#235152'];
const ink=['#f7d7a0','#e2dba8','#f6cc99','#d3dec8'];
const sub=['HAND-PULLED NOODLES','FRESH TEA','NEIGHBOURHOOD BAKERY','COMMUNITY GATE'];
const icons=['麵','茶','烘','里'];
const towns={beijing:['北京','BEIJING'],guangzhou:['广州','GUANGZHOU'],shanghai:['上海','SHANGHAI'],qinghe:['青禾','QINGHE']};

// Name, gilt border, cut letters, ribbed timber and lacquer. Only the seven
// named establishments receive unique boards. Other shops share the atlas.
function face(site,id,city,ratio) {
  const width=1536,height=Math.round(width/ratio);
  const board=document.createElement('canvas'),relief=document.createElement('canvas');
  for(const canvas of [board,relief]) { canvas.width=width;canvas.height=height; }
  const g=board.getContext('2d'),r=relief.getContext('2d');
  const en=isEnglish();
  const fill=(ctx,color,x,y,w,h)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
  const town=towns[city]??towns.qinghe;
  const serif='"Songti SC","STSong","SimSun",Georgia,serif';
  const font='"PingFang SC","Microsoft YaHei",sans-serif';
  const center=height*.5;
  function label(ctx,s,x,y,px,span,color,style=font,weight=650){
    ctx.fillStyle=color;
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=weight+' '+px+'px '+style;ctx.fillText(s,x,y,span);
  }
  let seed=id*1243+183;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  fill(g,paint[id],0,0,width,height);
  fill(r,'#565656',0,0,width,height);
  for (let i=0;i<1380;i++) {
    const x=random()*width;
    fill(g,random()<.5?'#fff0d411':'#130c0c1c',x,0,random()*1.6,height);
  }
  for(let x=8;x<width;x+=19){
    fill(g,'#100b0b44',x,0,2,height);
    fill(g,'#fce4a72e',x+2,0,1.5,height);
    fill(r,'#1c1c1c',x,0,3,height);
  }
  const shade=g.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,'#150b0660');shade.addColorStop(.16,'#ffe59b20');shade.addColorStop(.68,'#00000014');shade.addColorStop(1,'#00000060');
  fill(g,shade,0,0,width,height);
  for(const ctx of [g,r]){
    ctx.strokeStyle=ctx===g?ink[id]:'#ababab';
    ctx.lineWidth=4;
    ctx.strokeRect(15,13,width-30,height-26);
    ctx.lineWidth=1.4;
    ctx.strokeRect(23,21,width-46,height-42);
    ctx.lineWidth=5;
    ctx.beginPath();ctx.arc(152,center,height*.32,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(152,center,height*.287,0,Math.PI*2);ctx.lineWidth=1.3;ctx.stroke();
    for(const x of [292,1166])fill(ctx,ctx===g?ink[id]:'#979797',x,height*.216,2,height*.568);
    const title=en?site.name:site.name.split('').join(' ');
    if(ctx===g){ctx.shadowColor='#150904d9';ctx.shadowBlur=5;ctx.shadowOffsetY=6;ctx.shadowOffsetX=4;}
    label(ctx,en?site.name[0]:icons[id],152,center,height*.424,height*.56,ctx===g?ink[id]:'#ececec',serif);
    label(ctx,title,728,center*.99,height*(en?.43:.575),785,ctx===g?'#fff3cf':'#ffffff',id===1||id===0?serif:font,720);
    if(ctx===g){ctx.shadowColor='transparent';}
    label(ctx,sub[id],1338,height*.371,Math.min(32,height*.168),279,ctx===g?ink[id]:'#cacaca',serif);
    label(ctx,town[en?1:0]+'   /   '+(10+Number(site.id[1])),1338,height*.675,Math.min(34,height*.137),270,ctx===g?ink[id]:'#e8e8e8');
  }
  const map=new T.CanvasTexture(board),bumpMap=new T.CanvasTexture(relief);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=bumpMap.anisotropy=8;
  return new T.MeshStandardMaterial({map,bumpMap,bumpScale:.019,metalness:.14,roughness:.42,
    emissiveMap:map,emissive:0xffffff,emissiveIntensity:.16});
}

export function addMarquee(layers,frame,site,id) {
  const grid=layers.city==='qinghe',porch=layers.city==='guangzhou'&&id!==3;
  const {box,at,yaw}=frame;
  const w=porch?3.83:grid?(id===3?7.45:8.89):id===3?5.76:6.75;
  const h=porch?.625:grid?1.31:.985;
  const y=porch?3.48:grid?(id===3?3.62:4.116):3.57;
  const out=porch?1.84:grid?.248:.411;
  const gilt='#a77b43';
  box(0,y,out-.119,w+.15,h+.136,.236,'#402b21');
  for (const s of [-1,1]) {
    box(0,y+s*h*.5,out-.012,w+.084,.046,.061,gilt);
    box(s*w*.5,y,out-.01,.045,h+.032,.061,gilt);
  }
  if (!porch) {
    for (const t of [-.39,-.13,.13,.39]){
      box(t*w,y+h*.5+.064,out+.148,.034,.04,.497,'#302f2b');
      box(t*w,y+h*.5+.015,out+.358,.36,.067,.12,'#363b36',0,-.32);
      const p=at(t*w,out+.335);
      layers.stripLights.add(p.x,y+h*.5-.018,p.z,.295,.019,.096,yaw,'#ffdc96',0,-.32);
    }
  }
  if(typeof document==='undefined') return;
  const p=at(0,out+.01);
  const plaque=new T.Mesh(new T.PlaneGeometry(w,h),face(site,id,layers.city,w/h));
  plaque.name='lacquered-sign-'+site.id;
  plaque.position.set(p.x,y,p.z);
  plaque.rotation.y=yaw;
  plaque.receiveShadow=true;
  layers.root.add(plaque);
}
