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
  // Sample the uniform front once per pattern. Keep the apron and pocket
  // facings attached to the same weighted triangles as the fabric below.
  function applique() {
    const faces=[];
    for(let i=0;i<clothes.index.count;i+=3) {
      const a=clothes.index.getX(i),b=clothes.index.getX(i+1),c=clothes.index.getX(i+2);
      const ax=position.getX(a),ay=position.getY(a),az=position.getZ(a);
      const bx=position.getX(b),by=position.getY(b),cx=position.getX(c),cy=position.getY(c);
      const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
      if(Math.abs(det)<1e-10||az>0||ay<.60||Math.abs(ax)>.216)continue;
      faces.push({a,b,c,ax,ay,az,dx:bx-ax,dy:by-ay,du:cx-ax,dv:cy-ay,det,
        min:Math.min(ax,bx,cx),max:Math.max(ax,bx,cx)});
    }
    function stitch(x,y,relief,c) {
      let closest=0,tri=null,f=0,g=0;
      for(const t of faces){
        if(x<t.min||x>t.max)continue;
        const dx=x-t.ax,dy=y-t.ay;
        const u=(dx*t.dv-dy*t.du)/t.det,v=(t.dx*dy-t.dy*dx)/t.det;
        if(u<-.00001||v<-.00001||u+v>1.00001)continue;
        const z=t.az*(1-u-v)+u*position.getZ(t.b)+v*position.getZ(t.c);
        if(z<closest){closest=z;tri=t;f=u;g=v;}
      }
      if(!tri)return null;
      const links=new Map();
      for(const [id,b] of [[tri.a,1-f-g],[tri.b,f],[tri.c,g]])for(let k=0;k<4;k++) {
        const n=j.getComponent(id,k);
        links.set(n,(links.get(n)??0)+Math.max(0,b*w.getComponent(id,k)));
      }
      const sorted=[...links].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const total=sorted.reduce((sum,p)=>sum+p[1],0);
      const influence={j:[0,0,0,0],w:[0,0,0,0]};
      sorted.forEach(([id,weight],i)=>{
        influence.j[i]=id;
        influence.w[i]=weight/total;
      });
      return vertex(x,y,closest-relief,c,influence);
    }
    function panel(x,y,width,height,c,depth,columns=12,rows=6) {
      let previous=[];
      for(let v=0;v<=rows;v++) {
        const row=[];
        for(let u=0;u<=columns;u++){
          const a=u/columns,b=v/rows;
          const d=stitch(x+width*(a-.5),y+height*b,
            typeof depth==='function'?depth(a,b):depth,typeof c==='function'?c(a,b):c);
          row.push(d);
          if(u&&v&&d!=null) {
            const a=previous[u-1],b=previous[u],c=row[u-1];
            if(a!=null&&b!=null&&c!=null) indices.push(a,c,b,b,c,d);
          }
        }
        previous=row;
      }
    }
    if(role==='guard') {
      panel(0,1.001,.021,.316,'#26313c',.003,3,18);
      for(let n=0;n<5;n++) {
        const y=1.055+n*.061;
        panel(0,y,.009,.009,'#738281',.006,2,2);
        panel(0,y+.002,.006,.005,'#b8b7a5',.007,2,2);
      }
      const box=(u,v)=>.0024+.006*Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
      for(const s of [-1,1]){
        panel(s*.087,1.193,.096,.092,'#263642',box);
        panel(s*.087,1.26,.101,.026,'#374f60',(u,v)=>.006+.0065*(1-v));
        panel(s*.087,1.264,.096,.002,'#81949b',.014,12,1);
        panel(s*.087,1.269,.008,.008,'#c7bc98',.015,2,2);
      }
      panel(.087,1.301,.093,.028,'#202a35',.005,10,4);
      panel(.087,1.303,.088,.002,'#abab9e',.006,8,1);
      for(let n=0;n<5;n++)panel(.063+.011*n,1.312,.007,.01,'#c8d0bb',.006,1,1);
      // Outward facing collar points and shoulder tabs.
      for(const s of [-1,1]){
        panel(s*.141,1.386,.048,.019,'#344656',.004,6,3);
        for(let i=0;i<2;i++)panel(s*(.126+.009*i),1.386,.004,.019,'#cabb93',.005,2,3);
      }
    } else {
      // A doubled canvas pocket and a cloth nametag cover the worn bib.
      const patch=(u,v)=>.004+.008*Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
      panel(0,.992,.157,.106,'#5a4333',patch,16,10);
      panel(0,1.067,.156,.029,'#6e5140',(u,v)=>.011+.006*(1-v));
      panel(0,1.071,.153,.002,'#c2a488',.017,16,1);
      for(const s of [-1,1])panel(s*.074,.996,.0016,.070,'#c6ad94',.006,1,8);
      panel(0,.996,.149,.002,'#ac927a',.008,12,1);
      panel(.047,1.091,.012,.034,'#4b5153',.018,2,3);
      panel(.047,1.106,.008,.019,'#bdb8a6',.021,2,3);
      const tag=(u,v)=>.005+.0018*Math.sin(Math.PI*u);
      panel(0,1.155,.119,.052,'#694c3b',tag,20,7);
      panel(0,1.16,.107,.041,'#ece2cc',.008,20,5);
      panel(-.033,1.165,.03,.031,'#aa543a',.010,4,4);
      for(let i=0;i<3;i++)panel(.015,1.17+i*.009,.050-i*.007,.003,'#67533d',.01,6,1);
      for(const s of [-1,1]) {
        panel(s*.071,1.208,.012,.012,'#cfab6f',.009,3,3);
        panel(s*.071,1.211,.006,.006,'#714938',.011,2,2);
      }
    }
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
  applique();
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
