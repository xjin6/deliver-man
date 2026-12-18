import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute,MathUtils,Vector3} from 'three';

const {clamp,smoothstep:step,lerp}=MathUtils;
const {sin,cos,abs,exp}=Math;
const bell=t=>exp(-t*t);
const tuck=(d,width)=>bell(d/width)-.57*bell((d+width*1.26)/(width*.84));

// Split long triangle edges shared by two panels exactly once. Search in
// bind space so changing pose or stature never changes the tessellation.
// The low-poly source has very few rings in the knees and ankle breaks.
function refine(source) {
  const {position:p,skinIndex:j,skinWeight:w,uv:t}=source.attributes;
  const pos=Array.from(p.array),uv=[],bones=Array.from(j.array),weights=[];
  for(let i=0;i<p.count;i++){
    uv.push(t.getX(i),t.getY(i));
    for(let k=0;k<4;k++)weights.push(w.getComponent(i,k));
  }
  const blends=new Float32Array(256),used=[];
  let triangles=source.index.array;
  for(let pass=0;pass<2;pass++) {
    const edges=new Map(),next=[];
    function split(a,b) {
      const A=3*a,B=3*b;
      const y=(pos[A+1]+pos[B+1])*.5;
      const radius=abs(pos[A]+pos[B])*.5;
      const limit=y<.28||abs(y-.48)<.16?.023:
        y<.87?.031:radius>.23?.023:.042;
      const d=(pos[A]-pos[B])**2+(pos[A+1]-pos[B+1])**2+(pos[A+2]-pos[B+2])**2;
      if(d<=limit*limit)return -1;
      const id=a<b?a*65536+b:b*65536+a;
      if(edges.has(id))return edges.get(id);
      const index=pos.length/3;
      edges.set(id,index);
      for(let k=0;k<3;k++)pos.push((pos[A+k]+pos[B+k])*.5);
      for(let k=0;k<2;k++)uv.push((uv[2*a+k]+uv[2*b+k])*.5);
      for(const v of [a,b])for(let k=0;k<4;k++) {
        const n=bones[4*v+k],bw=weights[4*v+k];
        if(!bw)continue;
        if(!blends[n])used.push(n);
        blends[n]+=bw;
      }
      used.sort((i,j)=>blends[j]-blends[i]);
      let total=0;
      for(let k=0;k<4&&k<used.length;k++)total+=blends[used[k]];
      for(let k=0;k<4;k++){
        bones.push(used[k]??0);
        weights.push(k<used.length?blends[used[k]]/total:0);
      }
      for(const n of used)blends[n]=0;
      used.length=0;
      return index;
    }
    function two(a,b,c,m,n){next.push(a,m,n,m,b,c,m,c,n);}
    for(let i=0;i<triangles.length;i+=3) {
      const a=triangles[i],b=triangles[i+1],c=triangles[i+2];
      const x=split(a,b),y=split(b,c),z=split(c,a);
      if(x>=0&&y>=0&&z>=0)next.push(a,x,z,x,b,y,z,y,c,x,y,z);
      else if(x>=0&&z>=0)two(a,b,c,x,z);
      else if(x>=0&&y>=0)two(b,c,a,y,x);
      else if(y>=0&&z>=0)two(c,a,b,z,y);
      else if(x>=0)next.push(a,x,c,x,b,c);
      else if(y>=0)next.push(b,y,a,y,c,a);
      else if(z>=0)next.push(c,z,b,z,a,b);
      else next.push(a,b,c);
    }
    triangles=next;
  }
  const g=new BufferGeometry();
  g.setIndex(triangles);
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('skinIndex',new Uint8BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  return g;
}

// The front is carried by the patella, the hollows on its two sides fold
// diagonally into the knee pit. The calf holds the rear seam out while the
// hem gathers over the shoe. All distances, including fold depth, are metres.
function trouserLeg(p,hip,knee,ankle,female) {
  const side=Math.sign(p.x),y=p.y;
  const a=y<knee.y?ankle:knee,b=y<knee.y?knee:hip;
  const t=clamp((y-a.y)/(b.y-a.y),0,1);
  const cx=lerp(a.x,b.x,t),cz=lerp(a.z,b.z,t);
  const deltaX=abs(p.x)-cx,deltaZ=p.z-cz;
  const distance=Math.max(.018,Math.hypot(deltaX,deltaZ));
  const x=deltaX/distance,z=deltaZ/distance;
  const v=y-knee.y;
  const u=y-ankle.y;
  const layer=1-step(y,hip.y-.19,hip.y-.054);
  const front=step(-z,0,.9),back=step(z,-.05,.88);
  const outer=step(x,.0,.9);
  // Taper to the ankle, allow for the gastrocnemius and keep the creased
  // ridge off the shinbone. Relax the inner side of the thigh into the crotch.
  const shin=bell((v+.167)/.107);
  let shape=-.0062*bell((v+.05)/.066)+.0045*shin*z;
  shape-=.013*(1-step(u,.018,.196));
  shape-=.004*bell((v-.037)/.065);
  shape+=.0046*front*bell((v-.006)/.06);
  shape+=.0032*outer*bell((v-.19)/.1);
  shape+=.0046*bell((v-.15)/.21)*cos(7*x+1.5*z+v*8);
  // Asymmetry comes from the two stance legs, not random frame jitter.
  const k=v+.009*side+.008*sin(3.4*x+.3*side);
  const breakline=u+.017*z+.008*side+.012*cos(3*x+z);
  const crinkle=.007*tuck(k-.077+.029*x+.016*z,.023)
    +.006*tuck(k+.045-.027*x+.012*z,.021)
    +.0057*tuck(k+.121+.025*x,.024)
    +(.0092*tuck(k+.009-.041*x,.019)+.006*tuck(k-.04+.023*x,.016))*back;
  const heel=.0079*tuck(breakline-.038-.011*x,.015)
    +.006*tuck(breakline-.113+.018*x,.019)
    +.0068*tuck(breakline-.079-.026*z+.011*x,.019);
  // Compression folds at hip meet the stitched fly only part way across.
  const seat=.006*tuck(y-hip.y+.142-.037*x+.011*z,.024)+
    .0049*tuck(y-hip.y+.087+.036*x,.021);
  const folds=crinkle*(1-.47*front)+heel*step(u,-.012,.026);
  const ease=female?.89:1;
  const offset=(shape+folds)*layer*ease+seat*(1-step(y,hip.y-.079,hip.y-.02))*step(y,hip.y-.214,hip.y-.164);
  p.x+=side*x*offset;
  p.z+=z*offset;
  p.y+=.007*step(-z,-.3,.82)*(1-step(u,.01,.085));
  return folds+seat*.5;
}

function jacketSleeve(p,shoulder,elbow,wrist,shape) {
  const x=abs(p.x),y=p.y,z=p.z,side=Math.sign(p.x);
  const q=new Vector3(x,y,z);
  const onLine=(a,b)=> {
    const ab=b.clone().sub(a);
    const ratio=clamp(q.clone().sub(a).dot(ab)/ab.lengthSq(),0,1);
    const axis=a.clone().lerp(b,ratio);
    return {ratio,axis,distance:q.distanceTo(axis)};
  };
  const upper=onLine(shoulder,elbow),lower=onLine(elbow,wrist);
  const arm=upper.distance<lower.distance?upper:lower;
  const t=arm===upper?arm.ratio*.5:.5+arm.ratio*.5;
  const attach=step(x,shoulder.x-.004,shoulder.x+.084)*step(y,.959,1.017);
  const dir=q.sub(arm.axis).normalize();
  const fold=t-.494+.021*side*dir.x;
  const sleeveEase=shape==='courier'?1:shape==='security'?.63:.39;
  const creases=.0068*tuck(fold-.02+.043*dir.y,.046)+
    .004*tuck(fold+.065-.053*dir.z,.036)+
    .0071*tuck(fold-.094-.024*dir.x,.039)+
    .005*tuck(fold-.331+.027*dir.z,.045)+
    .004*tuck(fold-.202-.044*dir.x,.042);
  const cap=step(y,shoulder.y-.065,shoulder.y+.07)*(1-step(t,.1,.28));
  const seam=.0017*sin(dir.x*8+dir.z*5+9*t);
  const drape=attach*sleeveEase*(creases+seam-.010-.004*cap-.004*step(t,.6,.94))
    *(1-step(t,.82,.955))*(shape==='kitchen'?1-step(t,.10,.23):1);
  p.x+=side*dir.x*drape;
  p.y+=dir.y*drape;
  p.z+=dir.z*drape;
  return creases*attach*sleeveEase;
}

function coat(p,hip,sh,shape) {
  const x=abs(p.x),side=Math.sign(p.x),z=p.z,y=p.y;
  const f=(y-hip.y)/(sh.y-hip.y);
  const a=Math.atan2(x,.004-z);
  const sideSeam=step(x,.07,.16);
  const collar=1-step(f,.91,1.14);
  const gather=tuck(f-.235+.23*x+.025*cos(5*a),.046)*.0044+
    tuck(f-.338-.15*x-.041*sin(4*a),.045)*.0048+
    tuck(f-.458+.15*x+.019*cos(5*a),.039)*.0037;
  const folds=(.0029*sin(9*a+.41*side+f*4)+gather+.0036*sideSeam*sin(f*33+side*1.3+2.5*a))
     *collar*step(f,-.17,.08);
  const ease=(shape==='courier'?.99:shape==='security'?.74:.58);
  const underarm=step(f,-.13,.02)*(1-step(f,.71,1.04));
  const depth=shape==='courier'?-.013:-.004;
  const chest=bell((f-.75)/.19);
  const waist=bell((f-.376)/.32);
  const sideWidth=shape==='courier'?-.023:-.008;
  const keep=(1-step(x,sh.x-.002,sh.x+.052))*
    (1-step(y,1.12,1.25)*(1-step(x,.106,.17)));
  const shift=folds*ease;
  p.x+=side*(shift*sin(a)+sideWidth*underarm*sideSeam*(1+.22*waist))*keep;
  p.z+=(shift+depth*underarm-.003*waist+.004*chest)*(-cos(a))*keep;
  if(shape==='courier'){
    // Compress the boxy excess of both outer panels into a doubled hem.
    const hem=1-step(y,.853,.976);
    p.y+=hem*(.040+.006*sin(6*a+side*.9)+.011*cos(a));
    p.z-=.006*hem*cos(a);
    p.x-=.023*hem*side*sideSeam;
  }
  return shift;
}

export function drapeUniform(source,shape,joints,bones) {
  const joint=name=>new Vector3().fromArray(joints[bones.indexOf(name)]);
  const hip=joint('upperleg01.R'),knee=joint('lowerleg01.R'),ankle=joint('foot.R');
  const shoulder=joint('upperarm01.R'),elbow=joint('lowerarm01.R'),wrist=joint('wrist.R');
  const g=refine(source),{position:p,uv}=g.attributes;
  const wear=new Float32Array(p.count), point=new Vector3();
  for(let i=0;i<p.count;i++){
    point.fromBufferAttribute(p,i);
    const y=point.y,u=uv.getX(i),v=uv.getY(i);
    const leg=shape==='kitchen'?y<.896:shape==='courier'?u<.59&&v<.44:y<1.005&&v>.41;
    let ridge=0;
    if(leg)ridge=trouserLeg(point,hip,knee,ankle,shape==='kitchen');
    else {
      if(abs(point.x)<shoulder.x+.054)ridge=coat(point,hip,shoulder,shape);
      if(abs(point.x)>shoulder.x-.004)ridge+=jacketSleeve(point,shoulder,elbow,wrist,shape);
      if(shape==='kitchen'&&u>.325&&u<.671&&v>.67&&y<1.249&&abs(point.x)>.185){
        point.x+=Math.sign(point.x)*.0035;
        point.z-=.0035;
      }
      // Fold the lower tips of the two lapels behind the zipper facing.
      // Left and right collars occupy distinct islands of the jacket UV.
      if(shape==='courier' && ((u>.71&&u<.80&&v>.70)||(u>.31&&u<.4&&v>.73)))
        point.z+=.037*(1-step(y,1.30,1.397));
    }
    wear[i]=clamp(1+ridge*23,.68,1.15);
    p.setXYZ(i,point.x,point.y,point.z);
  }
  g.setAttribute('drapeShade',new Float32BufferAttribute(wear,1));
  g.computeVertexNormals();
  return g;
}
