import * as T from 'three';

const locks=new Map();
const shades=new Map();

// A strip of thin, tapering fibres breaks up hard edges of the legacy caps.
// Grouped into one indexed mesh per short haircut. The hair is authored in
// rest-pose metres so seated helmets can still replace the entire cut.
function crop(shape,style) {
  const key=shape;
  if(locks.has(key))return locks.get(key);
  let s=(style+1)*28391;
  const rand=()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);
  const p=[],alpha=[],idx=[];
  const scale=shape==='kitchen' ? .907 : 1;
  const offset=shape==='security' ? .004 : 0;

  function strand(x,y,z,span,drop,push,width,hue,tilt) {
    const n=p.length/3;
    const count=6;
    for(let i=0;i<=count;i++){
      const t=i/count, arch=Math.sin(t*Math.PI),u=t*t;
      const xx=x+span*(.42*t+.58*u)+tilt*arch;
      const yy=y-drop*(t*.81+.19*u);
      const zz=z+arch*push+.0006*t;
      const taper=width*(1-.97*t*t);
      for(const sign of [-1,1]){
        p.push((xx+sign*taper)*scale,yy*scale,-(zz*scale+offset));
        const shade=hue*(.72+.43*arch-.08*t);
        alpha.push(shade,shade,shade);
      }
      const j=n+i*2;
      if(i<count)idx.push(j,j+1,j+2,j+1,j+3,j+2);
    }
  }
  const bundles=100;
  for(let i=0;i<bundles;i++){
    const x=.068-.136*i/(bundles-1);
    const a=Math.abs(x);
    const center=Math.sin(x*175);
    const baseZ=.111-Math.pow(a/.067,2.74)*.040;
    const y=.114+.003*center-.032*(a/.066)**3;
    const length=.022+.014*rand()+.003*center+.005*Math.sin(360*x);
    const lean=.008*Math.sin(x*110-.78)+x*.125;
    const shade=.67+rand()*.93;
    for(let k=0;k<11;k++){
      const span=lean+.005*(rand()-.5);
      const lift=(rand()-.5)*.005;
      const x0=x+lift;
      const z=baseZ-.0018+rand()*.003;
      const h=length+.006*(rand()-.55);
      const width=(.12+.37*rand())*.001;
      strand(x0,y+rand()*.003,z,span,h,.009+rand()*.006,width,shade*(.65+.54*rand()),(rand()-.5)*.004);
    }
    if(rand()>.31) {
      // A few longer individual escaped strands above and beside the cut.
      const sign=x<0?-1:1;
      strand(x,y+.019,baseZ-.012,lean+sign*.006,length+.021,.024,.00014,shade,.002);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(alpha,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  locks.set(key,geo);
  return geo;
}

export function addHairline(head,shape,style,dye) {
  if(style!==1)return;
  if(!shades.has(dye)) {
    const m=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,
      color:new T.Color(dye).multiplyScalar(1.02),roughness:.82});
    shades.set(dye,m);
  }
  const hair=new T.Mesh(crop(shape,style),shades.get(dye));
  hair.name='hairline-fibres';hair.receiveShadow=true;
  head.add(hair);
}
