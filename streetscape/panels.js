import * as THREE from 'three';
import { atlasRect, streetAtlas } from './atlas.js';
import { interiorShader } from './glazing.js';

// One indexed batch carries all storefronts and glazed apertures. Per-window
// night lighting is independent of roof and wall materials.
export function makePanels(root, city, dusk) {
  const vertices=[], uv=[], glow=[], normals=[], indices=[], rooms=[], panes=[], styles=[];
  function add(kind,id,p,y,w,h,yaw,illumination=0,room=null) {
    const [u,v,tw,th]=atlasRect(kind,id);
    const c=Math.cos(yaw), s=Math.sin(yaw), i=vertices.length/3;
    for (const [x,z] of [[0,0],[1,0],[1,1],[0,1]]) {
      vertices.push(p.x+(x-.5)*w*c,y+(z-.5)*h,p.z-(x-.5)*w*s);
      normals.push(s,0,c);
      // Room maps have a floor and their own horizontal origin, independent
      // of the window frame. One logical room may serve multiple apertures.
      const size=room?.width ?? 0;
      rooms.push((room?.u??0)+(x-.5)*w+size*.5,(room?.y??1.34)+(z-.5)*h,size,room?.height??3.26);
      panes.push(x,z,w,h);
      styles.push(room?.style??-1);
      glow.push(illumination);
      uv.push((u+3+x*(tw-6))/2048,1-(v+3+(1-z)*(th-6))/2048);
    }
    indices.push(i,i+1,i+2,i+2,i+3,i);
  }
  function finish() {
    if (!indices.length) return;
    const geometry=new THREE.BufferGeometry();
    geometry.setIndex(indices);
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    geometry.setAttribute('lightLevel',new THREE.Float32BufferAttribute(glow,1));
    geometry.setAttribute('roomSize',new THREE.Float32BufferAttribute(rooms,4));
    geometry.setAttribute('panelSize',new THREE.Float32BufferAttribute(panes,4));
    geometry.setAttribute('roomStyle',new THREE.Float32BufferAttribute(styles,1));
    // At the other end of Jinsong Road the 32 mm reveal is smaller than
    // a depth-buffer step. Give coplanar panes a small, slope-aware bias.
    const material=new THREE.MeshStandardMaterial({map:streetAtlas(city),roughness:.38,metalness:.12,
      polygonOffset:true,polygonOffsetFactor:-.18,polygonOffsetUnits:-1.75});
    const faces=typeof document==='undefined'?null:new THREE.TextureLoader().load('./streetscape/rooms.webp');
    if (faces) {
      faces.colorSpace=THREE.SRGBColorSpace;
      faces.anisotropy=6;
    }
    material.onBeforeCompile=shader=>{
      shader.uniforms.dusk=dusk;
      shader.uniforms.roomFaces={value:faces};
      shader.vertexShader=`
        attribute float lightLevel;
        attribute float roomStyle;
        varying float decor;
        attribute vec4 roomSize;
        attribute vec4 panelSize;
        varying float lamp;
        varying vec4 volume;
        varying vec4 pane;
        varying vec3 atriumRay;
      `+shader.vertexShader
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          lamp=lightLevel;
          decor=roomStyle;
          volume=roomSize;
          pane=panelSize;
          vec3 toPane=(modelMatrix*vec4(transformed,1.)).xyz-cameraPosition;
          vec3 facing=inverseTransformDirection(transformedNormal,viewMatrix);
          atriumRay=vec3(dot(toPane,vec3(facing.z,0.,-facing.x)),toPane.y,-dot(toPane,facing));
        `);
      shader.fragmentShader=interiorShader+shader.fragmentShader
        .replace('#include <map_fragment>',`
          #include <map_fragment>
          float lit=1.;
          if(volume.z>0.){
            diffuseColor.rgb=interiorSurface(volume.xy,normalize(atriumRay),decor,lit);
          }
        `)
        .replace('#include <emissivemap_fragment>',`
          #include <emissivemap_fragment>
          vec3 warm=vec3(1.,.71,.4), cool=vec3(.61,.84,1.);
          vec3 roomLight=lamp < 0. ? cool : warm;
          totalEmissiveRadiance+=diffuseColor.rgb*(.10+roomLight*abs(lamp)*dusk)*lit;
        `);
    };
    const mesh = new THREE.Mesh(geometry,material);
    mesh.name='street-fronts';
    mesh.receiveShadow=true;
    root.add(mesh);
    vertices.length=normals.length=uv.length=glow.length=indices.length=rooms.length=panes.length=styles.length=0;
  }
  return {add,finish};
}

// Object culling at the cell level. All visible fixtures share a single
// instance buffer per shape. Copy data only after crossing a cell boundary.
export function detailBatch(root,name,geometry,material,range,castShadow=true) {
  const cells=new Map(), tile=24;
  const obj=new THREE.Object3D(), color=new THREE.Color();
  let total=0,mesh,key;
  function add(x,y,z,w,h,d,yaw,tint,tilt=0,pitch=0) {
    const cx=Math.floor(x/tile), cz=Math.floor(z/tile), id=cx*1024+cz;
    let cell=cells.get(id);
    if(!cell) {
      cell={x:(cx+.5)*tile,z:(cz+.5)*tile,transforms:[],colors:[]};
      cells.set(id,cell);
    }
    obj.position.set(x,y,z); obj.rotation.set(pitch,yaw,tilt,'YXZ');
    obj.scale.set(w,h,d);obj.updateMatrix();
    obj.matrix.toArray(cell.transforms,cell.transforms.length);
    color.set(tint).toArray(cell.colors,cell.colors.length);
    total++;
  }
  function finish(){
    if(!total)return;
    mesh=new THREE.InstancedMesh(geometry,material,total);
    mesh.name=name;mesh.castShadow=castShadow;mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0,color);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    if (material.alphaTest) mesh.layers.set(3);
    for(const cell of cells.values()){
      cell.transforms=new Float32Array(cell.transforms);
      cell.colors=new Float32Array(cell.colors);
    }
    mesh.count=0;
    root.add(mesh);
  }
  function update(x,z) {
    if(!mesh)return;
    const cx=Math.floor(x/tile),cz=Math.floor(z/tile);
    if(key===cx*1024+cz)return;
    key=cx*1024+cz;
    let size=0;
    for(const cell of cells.values()){
      const dx=cell.x-(cx+.5)*tile, dz=cell.z-(cz+.5)*tile;
      if(dx*dx+dz*dz>range*range)continue;
      mesh.instanceMatrix.array.set(cell.transforms,size*16);
      mesh.instanceColor.array.set(cell.colors,size*3);
      size+=cell.colors.length/3;
    }
    mesh.count=size;
    for (const attr of [mesh.instanceMatrix,mesh.instanceColor]){
      attr.clearUpdateRanges();
      if(size)attr.addUpdateRange(0,size*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
  return {add,finish,update,get total(){return total},get visible(){return mesh?.count||0}};
}
