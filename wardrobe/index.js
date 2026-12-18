import { BufferGeometry } from 'three';
import { localRider,cardigan } from '../portraits/local.js';
import { tailoring } from './tailoring.js';
import { makeFabric, dyeFabric, shoeShell, coloredMaterial } from './materials.js';

export const outfitNames=[
  ['格纹衬衫','Plaid shirt'],['棒球夹克','Varsity jacket'],['连帽衫','Hoodie'],
  ['西装','Suit'],['短袖印花','Graphic tee'],['冲锋衣','Shell jacket'],
  ['牛仔外套','Denim jacket'],['运动球衣','Jersey'],['工装马甲','Utility vest'],
  ['针织衫','Knit pullover'],['风衣','Trench coat'],['中式立领','Mandarin collar'],
  ...localRider?[['针织开衫','Cardigan']]:[],
].map(([zh,en])=>({zh,en}));
const trims=[0xf7e5bc,0xd18b54,0x98b29e,0xf2ddcc,0xa54d2e,0x3f4557,0x96b9c9];
const runners=[0xdac8a8,0x414552,0x865335,0x383636,0x9d4542,0xe1decc];
const defaults=[2,0,0,4,0,0,0,0,0,7,0,0,0];
const cuts=new Map();
const guardPosts = new Map();
// Independent trouser cuts reuse the same upper-body buffers. Each pair
// has a fitted position stream so shadow and colour passes agree.
const legCuts=new WeakMap();
function fitLegs(source,cut,joints,byName) {
  if (!cut) return source;
  if (!legCuts.has(source)) legCuts.set(source,new Map());
  const variants=legCuts.get(source);
  if(variants.has(cut))return variants.get(cut);
  const geo=new BufferGeometry();
  for(const [name,a] of Object.entries(source.attributes))geo.setAttribute(name,a);
  geo.setIndex(source.index);
  const {position,swatch}=source.attributes;
  const dst=position.clone();
  const ankle=joints[byName.get('foot.R')], knee=joints[byName.get('lowerleg01.R')];
  const hip=joints[byName.get('upperleg01.R')];
  for(let i=0;i<position.count;i++) {
    if(swatch.getX(i)!==1) continue;
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
    const a=y<knee.y?ankle:knee,b=y<knee.y?knee:hip;
    const t=Math.max(0,Math.min(1,(y-a.y)/(b.y-a.y)));
    const cx=Math.sign(x)*Math.abs(a.x+(b.x-a.x)*t),cz=a.z+(b.z-a.z)*t;
    const below=Math.max(0,Math.min(1,(hip.y-.055-y)/.31));
    const hem=Math.max(0,Math.min(1,(ankle.y+.16-y)/.15));
    const adjustment=[0,-.092,.025,.1-.155*hem,.17-.16*hem,.15+.17*hem][cut]*below;
    dst.setXYZ(i,x+(x-cx)*adjustment,y,z+(z-cz)*adjustment);
  }
  geo.setAttribute('position',dst);
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  variants.set(cut,geo);
  return geo;
}

// Each actor gets a dye recipe. All actors in the same cut share the
// garment mesh, including its bind-pose sleeves, trim and fastenings.
const tailoredBase=new WeakMap();
function neckAndHands(source,joints,byName) {
  if(tailoredBase.has(source))return tailoredBase.get(source);
  const geometry=new BufferGeometry();
  for(const [name,attr] of Object.entries(source.attributes))geometry.setAttribute(name,attr);
  geometry.morphAttributes=source.morphAttributes;
  geometry.morphTargetsRelative=source.morphTargetsRelative;
  const neck=joints[byName.get('neck01')], wr=joints[byName.get('wrist.R')];
  const out=[],p=source.attributes.position;
  function keep(i) {
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    if(x>.16 || y<neck.y-.18)return Math.hypot(x-wr.x,y-wr.y,z-wr.z)<.207;
    return y>neck.y+.011||x<.056;
  }
  // The source base includes standalone shoulder flaps for open-neck
  // uniforms. A closed collar covers them; retaining them in an unrelated
  // cut made their unstitched outer edge visible over the new shoulder.
  for(let i=0;i<source.index.count;i+=3) {
    const a=source.index.getX(i),b=source.index.getX(i+1),c=source.index.getX(i+2);
    if(keep(a)&&keep(b)&&keep(c))out.push(a,b,c);
  }
  geometry.setIndex(out);
  tailoredBase.set(source,geometry);
  return geometry;
}

export function createWardrobe({role,shape,variant=0,palette,profile,clothes,shoes,skin,vest,joints,byName,seated=false}) {
  const original = {
    geometry:clothes.geometry, material:clothes.material, skin:skin.geometry,
    shoeShape:shoes.geometry, shoeMaterial:shoes.material,
  };
  let style=-1, fabric, footwear, uniform, shell;
  const priorVestMaterial=vest?.material;
  const civilian=role==='civilian';
  function restore(){
    clothes.geometry=original.geometry;
    clothes.material=original.material;
    shoes.geometry=original.shoeShape;
    shoes.material=original.shoeMaterial;
    skin.geometry=original.skin;
    if(vest){vest.material=priorVestMaterial;vest.visible=true;}
  }
  function setProfile(p) {
    restore();
    style=Number.isInteger(p?.style) && p.style>=0 && p.style<outfitNames.length && (p.style!==cardigan || role==='player') ? p.style : -1;
    if (!p) return;
    const shirt=p.shirt ?? palette?.shirt;
    const pants=p.pants ?? palette?.pants;
    const accent=p.accent ?? trims[variant%trims.length];
    const shoe=p.shoe ?? runners[variant%runners.length];
    if(style>=0) {
      if (vest) vest.visible=false;
      skin.geometry=neckAndHands(original.skin,joints,byName);
      const key=shape+':'+style+(seated?'/ride':'');
      if(!cuts.has(key)) cuts.set(key,tailoring({shape,style,joints,byName,source:original.geometry,seated}));
      const bottom=Number.isInteger(p.bottom)&&p.bottom>=0&&p.bottom<=5?p.bottom:0;
      clothes.geometry=fitLegs(cuts.get(key),bottom,joints,byName);
      fabric??=makeFabric();
      dyeFabric(fabric,{
        style,shirt:shirt??0x3f6f70,pants:pants??0x3e4247,accent,skin:p.skin??palette?.skin??0xd8a17a,
        pattern:p.pattern??defaults[style],bottom,
      });
      clothes.material=fabric;
    } else if (!civilian && (shirt!=null || pants!=null)) {
      // Work roles keep the game-specific embroidered uniform, its collision
      // mesh and the actual cloth solver. Dye only its textile sections.
      if(!guardPosts.has(shape))guardPosts.set(shape,shoeShell(original.geometry,shape,true));
      clothes.geometry=guardPosts.get(shape);
      uniform??=coloredMaterial(original.material,'work');
      uniform.userData.base.value.set(shirt??0x4b5a61);
      uniform.userData.second.value.set(pants??0x313640);
      uniform.userData.safety.value.set(accent);
      clothes.material=uniform;
      if(vest) {
        shell??=coloredMaterial(priorVestMaterial,'shell',role==='rider'?11+variant%40:7);
        shell.userData.base.value.set(shirt??0x326966);
        shell.userData.safety.value.set(accent);
        vest.material=shell;
      }
    }
    if (style>=0 || p.shoe!=null){
      shoes.geometry=shoeShell(original.shoeShape,shape,false);
      footwear??=coloredMaterial(original.shoeMaterial,'shoe');
      footwear.userData.base.value.set(shoe);
      footwear.userData.second.value.set(accent);
      shoes.material=footwear;
    }
  }
  function dispose() {
    restore();
    for (const material of [fabric,footwear,uniform,shell]) material?.dispose();
    fabric=footwear=uniform=shell=null;
  }
  setProfile(profile);
  return {setProfile,dispose,get style(){return style;}};
}
