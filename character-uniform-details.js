import * as THREE from 'three';

const cache=new WeakMap();
const fabricHardware=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.09,side:THREE.DoubleSide});

// Waistbands fit a horizontal cut of the source garment. A mesh sewn to this
// cut picks up its skinning; a rigid ring parented to the pelvis can cut through
// the coat when the spine turns independently.
export function uniformWaist(role, clothes) {
  if(cache.has(clothes)) return cache.get(clothes);
  const y=role==='guard' ? .964 : .936, position=clothes.attributes.position;
  const j=clothes.attributes.skinIndex,w=clothes.attributes.skinWeight;
  const sections=[];
  for(let i=0;i<clothes.index.count;i+=3){
    const tri=[0,1,2].map(n=>clothes.index.getX(i+n));
    const cuts=[];
    for(let k=0;k<3;k++){
      const a=tri[k],b=tri[(k+1)%3],ya=position.getY(a),yb=position.getY(b);
      if((ya>y)===(yb>y))continue;
      const t=(y-ya)/(yb-ya);
      cuts.push(new THREE.Vector2(THREE.MathUtils.lerp(position.getX(a),position.getX(b),t),
        THREE.MathUtils.lerp(position.getZ(a),position.getZ(b),t)));
    }
    if(cuts.length===2)sections.push(cuts);
  }
  const center=role==='guard' ? -.02 : -.038;
  const points=[],color=[],skin=[],weights=[],indices=[];
  const materialColor=new THREE.Color();
  function weightsAt(x,z) {
    let best=Infinity,at=0;
    for(let i=0;i<position.count;i++){
      const d=(position.getX(i)-x)**2+(position.getY(i)-y)**2+(position.getZ(i)-z)**2;
      if(d<best){best=d;at=i;}
    }
    return {j:[0,1,2,3].map(k=>j.getComponent(at,k)),w:[0,1,2,3].map(k=>w.getComponent(at,k))};
  }
  function around(a){
    const nx=Math.sin(a),nz=-Math.cos(a);
    let distance=0;
    for(const [a,b] of sections){
      const dx=b.x-a.x,dz=b.y-a.y,det=nx*dz-nz*dx;
      if(Math.abs(det)<1e-8)continue;
      const t=(a.x*dz-(a.y-center)*dx)/det, u=(nz*a.x-nx*(a.y-center))/det;
      if(u>=0&&u<=1&&t>distance&&t<.239)distance=t;
    }
    const x=(distance+.005)*nx,z=center+(distance+.005)*nz;
    return {x,z,nx,nz,attachment:weightsAt(x,z)};
  }
  function vertex(x,y,z,c,influence){
    const index=points.length/3;
    points.push(x,y,z);materialColor.set(c).toArray(color,color.length);
    skin.push(...influence.j);weights.push(...influence.w);return index;
  }
  const ring=Array.from({length:64},(_,i)=>around(i*2*Math.PI/64));
  const rows=role==='guard'?[[-.021,0,'#262e2e'],[-.016,.002,'#4e5550'],[-.013,.002,'#313b3b'],[.015,.002,'#313b3b'],[.018,.002,'#646759'],[.021,0,'#293331']]
    :[[-.018,0,'#5b5141'],[-.013,.001,'#ac9978'],[-.010,.001,'#8e8067'],[.012,.001,'#7f715a'],[.017,0,'#b1a181']];
  rows.forEach(([level,pad,shade],k)=>ring.forEach((v,i)=>{
    vertex(v.x+v.nx*pad,y+level,v.z+v.nz*pad,shade,v.attachment);
    if(k){
      const a=(k-1)*64+i,b=(k-1)*64+(i+1)%64;
      indices.push(a,b,a+64,b,b+64,a+64);
    }
  }));
  function piece(geo,site,offset,scale,shade,tilt=0) {
    const a=around(site), matrix=new THREE.Matrix4().compose(
      new THREE.Vector3(a.x+Math.cos(site)*offset[0]+a.nx*offset[2],y+offset[1],a.z+Math.sin(site)*offset[0]+a.nz*offset[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0,-site,tilt,'YXZ')),new THREE.Vector3(...scale));
    geo.applyMatrix4(matrix);
    const p=geo.attributes.position,first=points.length/3;
    for(let k=0;k<p.count;k++)vertex(p.getX(k),p.getY(k),p.getZ(k),shade,a.attachment);
    if(geo.index) for(const n of geo.index.array)indices.push(first+n);
    else for(let n=0;n<p.count;n++)indices.push(first+n);
    geo.dispose();
  }
  if(role==='guard'){
    const box=(site,offset,size,c)=>piece(new THREE.BoxGeometry(1,1,1),site,offset,size,c);
    box(0,[0,0,.005],[.065,.044,.008],'#a2a192');box(0,[0,0,.010],[.049,.030,.005],'#39413c');
    box(0,[0,.005,.014],[.037,.005,.003],'#a4a497');
    for(const site of [-1.24,2.1]) {
      box(site,[0,-.013,.016],[.053,.081,.027],'#29302e');
      box(site,[0,.009,.031],[.055,.031,.009],'#464d43');
      piece(new THREE.SphereGeometry(1,8,6),site,[0,.004,.036],[.004,.004,.0015],'#a29e89');
    }
    piece(new THREE.TorusGeometry(.016,.002,5,20),.97,[0,-.036,.013],[1,1,1],'#a8a397');
    for(let i=0;i<2;i++){
      piece(new THREE.BoxGeometry(.007,.033,.003),.97,[i*.009-.005,-.059-i*.006,.014],[1,1,1],'#aaad9f',.10+i*.18);
      box(.97,[i*.009+.001,-.07-i*.006,.014],[.008,.005,.003],'#b4b1a3');
    }
  } else {
    const site=around(2.40);
    const cols=12,rows=18,first=points.length/3;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const t=i/cols,v=j/rows,flute=Math.sin(t*Math.PI*5+v*.85);
      const along=(t-.5)*(.055+.02*v), out=.003+.011*v+.004*flute;
      const c=(v>.76&&v<.80)||(v>.835&&v<.855)?'#799288':flute>.22?'#d9d2b8':'#c3bca4';
      vertex(site.x+Math.cos(2.40)*along+out*site.nx,y+.012-v*(.138+.015*Math.sin(t*5)),site.z+Math.sin(2.40)*along+out*site.nz,c,site.attachment);
      if(i<cols&&j<rows){const q=first+j*(cols+1)+i;indices.push(q,q+1,q+cols+1,q+1,q+cols+2,q+cols+1);}
    }
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skin,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));g.computeVertexNormals();
  const result={geometry:g,material:fabricHardware};cache.set(clothes,result);return result;
}
