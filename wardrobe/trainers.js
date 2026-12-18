import {BufferGeometry,Float32BufferAttribute,Uint8BufferAttribute} from 'three';

// Wrap a tongue, lace stays, raised eyelets and woven laces on each original
// vamp. The upper's skin influences are sampled at the attachment point,
// so these details bend with the foot without another rigid draw or rig.
export function laceTrainers(source,shape,zones){
  const attrs=source.attributes;
  const {position:p,uv,skinIndex:bones,skinWeight:weights}=attrs;
  const vertices=Array.from(p.array),index=Array.from(source.index.array);
  const joints=Array.from(bones.array),normals=[],coords=[],skin=[],zone=Array.from(zones);
  const female=shape==='kitchen',off=shape==='security'?.006:female?-.009:0;
  const centre=shape==='courier'?.196:shape==='security'?.187:.173;
  for(let i=0;i<p.count;i++){
    coords.push(uv.getX(i),uv.getY(i));
    for(let k=0;k<4;k++)skin.push(weights.getComponent(i,k));
    normals.push(attrs.normal.getX(i),attrs.normal.getY(i),attrs.normal.getZ(i));
  }
  function foot(s){
    const tris=[];
    for(let i=0;i<source.index.count;i+=3){
      const [a,b,c]=source.index.array.subarray(i,i+3);
      if(p.getX(a)*s<0||p.getY(a)<.022)continue;
      const x=p.getX(a),z=p.getZ(a);
      const dx=p.getX(b)-x,dz=p.getZ(b)-z,ex=p.getX(c)-x,ez=p.getZ(c)-z;
      const det=dx*ez-dz*ex;
      if(det>=-1e-9)continue;
      tris.push({x,z,a,b,c,dx,dz,ex,ez,det});
    }
    function vertex(x,z,lift,kind,shade=1){
      x=(centre+x)*s;
      z+=off;
      let top=0,base,f,g;
      for(const t of tris){
        const d=x-t.x,e=z-t.z;
        const u=(d*t.ez-e*t.ex)/t.det,v=(t.dx*e-t.dz*d)/t.det;
        if(u<-.0001||v<-.0001||u+v>1.0001)continue;
        const y=p.getY(t.a)*(1-u-v)+p.getY(t.b)*u+p.getY(t.c)*v;
        if(y>top){top=y;base=t;f=u;g=v;}
      }
      if(!base)return null;
      const total=new Map();
      for(const [i,h] of [[base.a,1-f-g],[base.b,f],[base.c,g]]){
        for(let k=0;k<4;k++){
          const b=bones.getComponent(i,k),weight=weights.getComponent(i,k)*h;
          if(weight>0)total.set(b,(total.get(b)??0)+weight);
        }
      }
      const ranked=[...total].sort((a,b)=>b[1]-a[1]).slice(0,4);
      const sum=ranked.reduce((sum,x)=>sum+x[1],0);
      const i=vertices.length/3;
      vertices.push(x,top+lift,z);zone.push(kind,shade,0);
      coords.push(.15,.65);
      for(let k=0;k<4;k++){joints.push(ranked[k]?.[0]??0);skin.push((ranked[k]?.[1]??0)/sum);}
      return i;
    }
    function sheet(cols,rows,fn){
      const rowsOfIds=[];
      for(let i=0;i<=rows;i++){
        const row=[];
        for(let j=0;j<=cols;j++){
          const d=fn(j/cols,i/rows);row.push(d);
          if(i&&j){
            const [a,b,c]=[rowsOfIds[i-1][j-1],rowsOfIds[i-1][j],row[j-1]];
            if([a,b,c,d].includes(null))continue;
            if(s===1)index.push(a,c,b,b,c,d);else index.push(a,b,c,b,d,c);
          }
        }
        rowsOfIds.push(row);
      }
    }
    const r=t=>.023-.006*t;
    const z=t=>-.147+.065*t;
    sheet(10,11,(u,v)=>vertex((u-.5)*.048,z(v)-.004,.002,.5,.65+.3*Math.sin(Math.PI*u)));
    for(const side of [-1,1]){
      sheet(5,12,(u,v)=>vertex(side*r(v)+(u-.5)*.014,z(v)-.002,.003,.5,1.28-.35*Math.cos(2*Math.PI*u)));
      for(let row=0;row<5;row++){
        const t=(row+.5)/5;
        sheet(8,2,(u,v)=>{
          const angle=u*Math.PI*2,dist=.0026+v*.002;
          return vertex(side*r(t)+dist*Math.cos(angle),z(t)+dist*Math.sin(angle),.0045+.001*Math.sin(v*Math.PI),.75,.8);
        });
        if(row===4)continue;
        sheet(4,6,(u,v)=>{
          const x=side*((1-v)*r(t)-v*r(t+.2));
          const y=.0042+(.0023+(side>0?.002:0))*Math.sin(Math.PI*v)+Math.sin(Math.PI*u)*.001;
          return vertex(x,z(t+.2*v)+(u-.5)*.0055,y,1,.57+.42*Math.sin(Math.PI*u));
        });
      }
    }
  }
  foot(-1);foot(1);
  const g=new BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position',new Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new Float32BufferAttribute(coords,2));
  g.setAttribute('skinIndex',new Uint8BufferAttribute(joints,4));
  g.setAttribute('skinWeight',new Float32BufferAttribute(skin,4));
  g.setAttribute('zone',new Float32BufferAttribute(zone,3));
  g.computeVertexNormals();
  g.attributes.normal.array.set(normals);
  return g;
}
