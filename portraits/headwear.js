import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const pi=Math.PI, tau=pi*2;
const objects=new Map();
const satin=new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.28,side:T.DoubleSide});
const textile=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide});

function builder() {
  const parts=[];
  function add(g,tint,at=[0,0,0],stretch=[1,1,1],rotation=[0,0,0]) {
    g.scale(...stretch);
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    g.translate(...at);
    if(!g.index) {
      const count=g.attributes.position.count;
      g.setIndex(Array.from({length:count},(_,i)=>i));
    }
    for(const k of Object.keys(g.attributes))if(!['position','normal'].includes(k))g.deleteAttribute(k);
    const count=g.attributes.position.count;
    const rgb=new T.Color(tint);
    const colors=new T.Float32BufferAttribute(new Float32Array(count*3),3);
    for(let j=0;j<count;j++)colors.setXYZ(j,rgb.r,rgb.g,rgb.b);
    g.setAttribute('color',colors);
    parts.push(g);
  }
  function bead(c,p,s,r) {add(new T.SphereGeometry(1,14,8),c,p,s,r);}
  function path(points,diameter,c,closed=false) {
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed);
    add(new T.TubeGeometry(curve,Math.max(8,points.length),diameter,6,closed),c);
  }
  function sheet(fn,cols,rows,c) {
    const p=[],indices=[];
    for (let j=0;j<=rows;j++)for(let i=0;i<=cols;i++) {
      p.push(...fn(i/cols,j/rows));
      if (j<rows&&i<cols) {
        const m=i+j*(1+cols);
        indices.push(m,m+1,m+cols+1,m+cols+1,m+1,m+cols+2);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setIndex(indices);g.computeVertexNormals();add(g,c);
  }
  function build(mat=satin) {
    const geo=mergeGeometries(parts);
    for(const p of parts)p.dispose();
    return new T.Mesh(geo,mat);
  }
  return {bead,path,sheet,add,build};
}
const line=(n,fn)=>Array.from({length:n+1},(_,i)=>fn(i/n));
const power=(x,r)=>Math.sign(x)*Math.pow(Math.abs(x),r);

function accessory(kind) {
  const {path,bead,add,build}=builder();
  const metal=kind===1?0x98704a:kind===2?0x322627:0x243036;
  const golden=0xe0bb83;
  const square=kind===2;
  for(const s of [-1,1]) {
    if (kind<=3) {
      const rim=line(48,t=>{
        const a=t*tau;
        const x=power(Math.cos(a),square?.56:kind===3?.71:1);
        const y=power(Math.sin(a),square?.61:kind===3?.83:1);
        return [s*(.035+.026*x),.042+y*(square?.016:.021),-.112+.008*x-.0014*y];
      });
      path(rim.slice(0,-1),kind===1?.00097:.00198,metal,true);
      path([[s*.009,.044,-.120],[s*.004,.048,-.120],[0,.048,-.120]],.00121,metal);
      path([[s*.061,.047,-.104],[s*.067,.045,-.101],[s*.078,.041,-.046],[s*.080,.042,-.006],
        [s*.080,.032,.014]],.00153,metal);
      bead(golden,[s*.063,.047,-.106],[.0026,.0012,.0016]);
      bead(0xbd9671,[s*.009,.036,-.112],[.0016,.0034,.0019]);
      if(kind===3) {
        const v=[s*.035,.042,-.112,...rim.flat()],idx=[];
        for(let i=0;i<48;i++)idx.push(0,i+1,i+2);
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(v,3));
        g.setIndex(idx);g.computeVertexNormals();
        add(g,0x192934);
      }
    } else if(kind===4) {
      bead(0xdde4d9,[s*.077,.017,-.006],[.008,.011,.008],[.2,.18,0]);
      bead(0x363e40,[s*.084,.018,-.006],[.0015,.004,.003]);
      add(new RoundedBoxGeometry(.006,.029,.007,2,.002),0xf8f6e9,
        [s*.081,.005,-.009],[1,1,1],[.29,0,0]);
      bead(0x717676,[s*.081,-.008,-.013],[.002,.0015,.002]);
    } else {
      bead(golden,[s*.076,-.002,.003],[.003,.003,.003]);
      add(new T.TorusGeometry(.0102,.00115,7,32),golden,[s*.077,-.013,.003],[1,1.20,1],[.13,s*.59,0]);
      bead(0xc47b36,[s*.077,-.024,.003],[.003,.004,.003]);
    }
  }
  return build(kind===3?new T.MeshPhysicalMaterial({side:T.DoubleSide,vertexColors:true,roughness:.28,metalness:.1,clearcoat:.67}):satin);
}

function cap(color) {
  const {path,sheet,bead,build}=builder();
  const seam=new T.Color(color).lerp(new T.Color(0xbcb6ac),.18);
  const dome=(u,v,k=1)=>{
    const a=u*tau,t=.004+v*(1.47+.37*(1-Math.cos(a))*.5);
    const p=k*(1+.008*Math.cos(6*a));
    return [.094*p*Math.sin(t)*Math.sin(a),.067+.117*k*Math.cos(t),-.116*p*Math.sin(t)*Math.cos(a)+.002];
  };
  sheet(dome,60,15,color);
  for(let i=0;i<6;i++){
    path(line(15,t=>dome(i/6,t,1.005)),.0007,seam);
    const p=dome((i+.5)/6,.58,1.003);
    bead(seam,p,[.003,.0025,.003]);bead(0x232326,p,[.0018,.0028,.0018]);
  }
  for (const t of [.94,.982])path(line(48,u=>dome(u,t,1.01)),.00068,seam);
  bead(color,[0,.185,.002],[.008,.0037,.008]);
  const bill=(u,v)=>{
    const t=u*2-1,a=t*1.025;
    return [.091*Math.sin(a)*(1+.168*v),.079-.012*t*t-.016*v,
      -.110*Math.cos(a)-(.063-.02*t*t)*v];
  };
  sheet(bill,40,5,color);
  for(const k of [.88,1]) path(line(36,t=>bill(t,k)),k===1?.00185:.00076,seam);
  for(const i of [-1,0,1]) {
    path([[i*.008-.005,.112,-.106],[i*.008,.103,-.110],[i*.008+.005,.110,-.108]],.002,0xe4d2b7);
  }
  return build(textile);
}

function knot(tone) {
  const {path,bead,build}=builder();
  const deeper = new T.Color(tone).multiplyScalar(.57);
  bead(deeper,[0,.094,.122],[.048,.045,.046]);
  for(let j=0;j<24;j++) {
    const a=j*tau/24;
    const paint=new T.Color(tone).multiplyScalar(.60+.065*(j%6));
    path(line(10,t=>{
      const r=.047*Math.sin(2.97*t+.1);
      return [r*Math.cos(a+t*1.84),.094+r*Math.sin(a+t*1.84),.121-.05*Math.cos(t*3.14)];
    }),.0051,paint);
  }
  path(line(30,t=>[.034*Math.cos(t*tau),.094+.031*Math.sin(t*tau),.082]),.004,0x422837);
  return build(textile);
}

export function headAttachment(head,shape,kind,color,tint) {
  const key=kind+'/'+(kind==='cap'?color:kind==='knot'?tint:'all');
  if(!objects.has(key))objects.set(key,kind==='cap'?cap(color):kind==='knot'?knot(tint):accessory(kind));
  const item=objects.get(key).clone();
  item.name='portrait-'+kind;
  if(shape==='kitchen') {
    item.scale.set(.937,.927,.939);
    item.position.y=-.007;
  }
  if(shape==='security')item.position.z=-.0039;
  item.castShadow=true;item.receiveShadow=true;
  head.add(item);
  return item;
}
