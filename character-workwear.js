import * as THREE from 'three';

const cache = new WeakMap();

// Each panel is cut on the actual jacket surface. It inherits the underlying
// triangle's skin weights, including at the armholes, so it travels with the
// wearer through riding, reaching and an arm swing.
export function courierVestGeometry(clothing) {
  if (cache.has(clothing)) return cache.get(clothing);
  const { position, skinIndex, skinWeight } = clothing.attributes;
  const triangles = [];
  for (let i = 0; i < clothing.index.count; i += 3) {
    const ids = [0,1,2].map(n => clothing.index.getX(i+n));
    const xyz = ids.map(v => new THREE.Vector3().fromBufferAttribute(position,v));
    if (xyz.every(p=>p.y < .91) || xyz.every(p=>p.y > 1.51) || xyz.every(p=>Math.abs(p.x) > .25)) continue;
    triangles.push({ ids, xyz, xmin:Math.min(...xyz.map(p=>p.x)), xmax:Math.max(...xyz.map(p=>p.x)) });
  }
  const positions=[], uvs=[], indices=[], joints=[], weights=[];
  function sample(x, y, direction) {
    const onTop = direction === 'up', second = onTop ? 'z':'y', depth = onTop ? 'y':'z';
    const outward = direction === 'front' ? -1 : 1;
    let best=null, nearest=-Infinity;
    for (const tri of triangles) {
      if (x < tri.xmin-.00001 || x > tri.xmax+.00001) continue;
      const [a,b,c]=tri.xyz;
      const dx1=b.x-a.x,dx2=c.x-a.x,dy1=b[second]-a[second],dy2=c[second]-a[second];
      const det=dx1*dy2-dx2*dy1;
      if (Math.abs(det)<1e-10) continue;
      const u=((x-a.x)*dy2-(y-a[second])*dx2)/det;
      const v=(dx1*(y-a[second])-dy1*(x-a.x))/det;
      if (u<-.00001 || v<-.00001 || u+v>1.00001) continue;
      const distance=(a[depth]*(1-u-v)+b[depth]*u+c[depth]*v)*outward;
      if (distance > nearest) { nearest=distance; best={ids:tri.ids,coeff:[1-u-v,u,v]}; }
    }
    if (!best) return null;
    const byBone = new Map();
    best.ids.forEach((v,i)=>{
      for (let col=0;col<4;col++) {
        const bone=skinIndex.getComponent(v,col), w=skinWeight.getComponent(v,col)*best.coeff[i];
        if (w>0) byBone.set(bone,(byBone.get(bone)||0)+w);
      }
    });
    const influences=[...byBone].sort((a,b)=>b[1]-a[1]).slice(0,4);
    return { point:onTop ? [x,nearest*outward,y] : [x,y,nearest*outward], influences };
  }
  function vertex(hit, uv, direction, offset) {
    if (!hit) return null;
    const p=hit.point;const total=hit.influences.reduce((sum,b)=>sum+b[1],0);
    p[direction==='up'?1:2] += offset*(direction==='front'?-1:1);
    const i=positions.length/3;positions.push(...p);uvs.push(...uv);
    for(let k=0;k<4;k++) {
      const b=hit.influences[k]; joints.push(b?.[0]??0);weights.push(b ? b[1]/total : 0);
    }
    return i;
  }
  function patch(cols, rows, evalPoint, flip) {
    const ids=[];
    for(let y=0;y<=rows;y++) for(let x=0;x<=cols;x++) ids.push(evalPoint(x/cols,y/rows));
    for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
      const i=y*(cols+1)+x, quad=[ids[i],ids[i+1],ids[i+cols+1],ids[i+cols+2]];
      if (quad.includes(null))continue;
      const [a,b,c,d]=quad;
      if (flip) indices.push(a,c,b,b,c,d);else indices.push(a,b,c,b,d,c);
    }
  }
  function panelXY(side,u,v,direction) {
    const top=1.351+.095*Math.sin(Math.PI*u*.89);
    const y=.957+v*(top-.957);
    const cut=THREE.MathUtils.smoothstep(y,1.235,1.415);
    const maxX=.17-.014*cut+.018*Math.sin(Math.PI*v);
    const minX=(direction==='back'?0:.002)+THREE.MathUtils.smoothstep(y,1.331,1.445)*.073;
    return [side*THREE.MathUtils.lerp(minX,maxX,u),y];
  }
  function panel(side,u,v,direction,extra=0) {
    const [x,y]=panelXY(side,u,v,direction);
    const globalU=.5+side*.5*u;
    const uv=[(direction==='front'?1-globalU:2+globalU)/3,(y-.94)/.535];
    // Ease gathered excess into the lower seam and the side of each pocket.
    const folds=.0022*Math.sin(u*24+1.6*Math.cos(v*13)+side)*Math.exp(-((v-.18)**2)/.052)
      +.0018*Math.sin(v*41+u*8+side*1.5)*u*u;
    const pad=.010+.005*Math.sin(Math.PI*u)*Math.sin(Math.PI*v)+folds;
    return vertex(sample(x,y,direction),uv,direction,pad+extra);
  }
  // Cut the actual texture extents of an ID card, clasp or badge onto the
  // curved chest. The perimeter folds back into its stitched frame. This
  // reuses the same sampled skin weights and the same single shell draw.
  function hardware(x0,y0,x1,y1,lift,cols=10,rows=8) {
    const side=x0>256?-1:1;
    patch(cols,rows,(u,v)=>{
      const texel=THREE.MathUtils.lerp(x0,x1,u);
      const along=Math.abs(1-texel/256);
      const height=.94+.535*(1-THREE.MathUtils.lerp(y1,y0,v)/896);
      const top=1.351+.095*Math.sin(Math.PI*along*.89);
      const seam=Math.min(u,1-u,v,1-v);
      return panel(side,along,(height-.957)/(top-.957),'front',
        .0008+lift*THREE.MathUtils.smoothstep(seam,0,.119));
    },false);
  }
  for(const direction of ['front','back']) for(const side of [-1,1]) {
    const flip=(direction==='front')===(side>0);
    patch(18,30,(u,v)=>panel(side,u,v,direction),flip);
    if (direction==='front') {
      // Real patch pockets with a projecting flap and a shallow bellows profile.
      patch(10,9,(u,v)=>panel(side,.18+.66*u,.12+.31*v,direction,
        .002+.011*Math.sin(u*Math.PI)*Math.sin(v*Math.PI*.85)),flip);
      patch(10,4,(u,v)=>panel(side,.15+.72*u,.38+.082*v,direction,.003+.011*(1-v)),flip);
    }
    // Narrow woven shoulders bridge both faces over the clavicle.
    if (direction==='back') patch(14,24,(u,v)=>{
      const [x,y]=panelXY(side,.26+.74*u,1,'front');
      const front=sample(x,y,'front'),back=sample(x,y,'back');
      if (!front || !back) return null;
      const uv=[(1.05+u*.88)/3,.06+.31*v];
      if (v===0) return vertex(front,uv,'front',.010);
      if (v===1) return vertex(back,uv,'back',.010);
      const z=THREE.MathUtils.lerp(front.point[2],back.point[2],v);
      const hit=sample(x,z,'up');
      if(hit)hit.point[2]+=(v*2-1)*.010;
      return vertex(hit,uv,'up',.0085*Math.sin(Math.PI*v));
    },side>0);
  }
  hardware(283,259,425,369,.0065,18,12);
  hardware(332,238,377,269,.0087);
  hardware(89,248,222,379,.0038,16,12);
  hardware(180,200,210,230,.005);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  mesh.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  mesh.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  mesh.setIndex(indices);mesh.computeVertexNormals();
  cache.set(clothing,mesh);return mesh;
}

const gloves=new WeakMap();
// Cut the mitts from the actual hand topology, copying the same weights
// for every finger. Palm contact still follows the articulated handlebar IK.
export function courierGloves(skin, wrist, knuckle) {
  if (gloves.has(skin)) return gloves.get(skin);
  const {position,normal,skinIndex,skinWeight}=skin.attributes;
  const axis=knuckle.clone().sub(wrist).normalize();
  const coords=[],normals=[],index=[],indices=[],weights=[],colors=[];
  const p=new THREE.Vector3(), n=new THREE.Vector3(), offset=new THREE.Vector3(), color=new THREE.Color();
  const ids=new Map();
  for(let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i);
    if(Math.abs(p.x)<.40 || p.y>1.12)continue;
    n.fromBufferAttribute(normal,i);
    offset.copy(p);offset.x=Math.abs(offset.x);offset.sub(wrist);
    const t=offset.dot(axis);
    if (t<-.019 || t>.121 || (t>.063 && offset.x<-.006)) continue;
    ids.set(i,coords.length/3);
    const cuff=t<.011, trim=t>.014&&t<.022;
    p.addScaledVector(n,cuff?.005:.0026).toArray(coords,coords.length);
    n.toArray(normals,normals.length);
    color.set(cuff ? 0x192628 : trim ? 0xefab53 : t>.092 ? 0x1b272b : 0x344446).toArray(colors,colors.length);
    for(let k=0;k<4;k++){
      indices.push(skinIndex.getComponent(i,k));
      weights.push(skinWeight.getComponent(i,k));
    }
  }
  for(let i=0;i<skin.index.count;i+=3) {
    const a=ids.get(skin.index.getX(i)), b=ids.get(skin.index.getX(i+1)), c=ids.get(skin.index.getX(i+2));
    if(a!==undefined && b!==undefined && c!==undefined)index.push(a,b,c);
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  mesh.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  mesh.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  mesh.setAttribute('skinIndex',new THREE.Uint8BufferAttribute(indices,4));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(index);
  gloves.set(skin,mesh);
  return mesh;
}
