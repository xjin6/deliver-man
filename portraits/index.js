import * as T from 'three';
import { headAttachment } from './headwear.js';
import { unpack } from './sculpts.js';
import {setResidentFeatures} from './resident.js';
import {addHairline} from './strands.js';
import { localRider, hasPersonalFace, personalHair } from './local.js';
import { fitShape, scanFor } from './scan/identity.js';
import atlas from './features.json' with {type:'json'};

export const hairColors=[0x211d1e,0x362522,0x623b28,0x834331,0xb58851,0x28364b,0x788284,0xbbb8ab];
const velvet=[0x273644,0xb55942,0x284d45,0x806647,0x3a3651,0xaf9364];
const styles=['natural','short02','short03','afro01','bob02','short04','short04','bob01'];

// Six independent, anatomically fitted MPFB sculpt channels, in addition to
// the existing cheek, jaw, soft-tissue and bridge controls. Each row combines
// them only once so expressions and speech never erase personal features.
const channels=['age','fullness','contour','taper','alae','lipBow','angular','soft','mandible','nasalBridge'];
const faces=[
  [.04,.04,.15,.21,.06,.09,.46,.17,.02,.20],
  [.11,.37,-.23,.06,.08,.48,.04,.58,-.18,-.24],
  [.24,-.15,.76,.18,-.19,-.04,.52,.04,.31,.61],
  [.30,.24,.04,.71,.45,.66,.16,.24,-.34,-.04],
  [.02,-.14,-.16,.65,-.26,.75,.21,.59,-.48,.36],
  [.11,.61,.11,.01,.57,.16,.39,.28,.11,-.44],
  [.39,-.1,.72,.28,.07,-.46,.78,.0,.24,.5],
  [.47,.15,.43,-.55,.46,.42,.14,.21,.25,-.27],
  [.63,.53,.19,-.05,.86,.06,.21,.32,.25,.09],
  [.04,.08,-.49,.82,-.55,.18,.10,.88,-.25,.05],
  [.14,-.25,.87,-.12,-.12,.14,.35,.02,.38,-.34],
  [.22,.18,-.44,-.37,.66,-.31,.62,.16,-.12,.10],
  [.32,.71,-.25,.28,.31,.49,.02,.31,-.1,.32],
  [.54,-.2,.65,.08,.35,.05,.76,.04,.02,.02],
  [.79,-.23,.56,.62,.25,-.40,.06,.26,-.34,.65],
  [.85,.40,.65,-.38,.48,-.04,.17,.14,.14,.11],
  [.06,-.18,-.48,.55,-.26,.36,.38,.33,-.23,.47],
  [.17,.23,.26,-.11,-.25,.51,.22,.32,-.31,-.57],
  [.33,-.21,.52,.86,.25,-.32,.14,.06,-.63,.12],
  [.49,.69,.04,-.26,.81,.46,.2,.27,.05,-.15],
  [.64,.45,-.39,.05,.29,.34,.29,.59,-.13,-.24],
  [.78,-.26,.85,.07,.21,-.23,.58,.05,.09,.63],
  [.89,.28,.21,.75,.76,-.2,.34,.14,-.3,.22],
  [.97,.73,.35,-.41,.44,-.08,.16,.02,.05,.01],
];

const meshes=new Map(), textures=new Map(), hairMaterials=new Map(), featureMaterials=new Map();
const bounded=(n,count,fallback=0)=>Number.isInteger(n) && n>=0 && n<count?n:fallback;
function map(key,src) {
  if(typeof document==='undefined')return null;
  if(!textures.has(key)) {
    const texture=new T.TextureLoader().load(src);
    texture.name='portrait-'+key;
    texture.anisotropy=key==='residents'?8:4;
    texture.colorSpace=key==='mask'?T.NoColorSpace:T.SRGBColorSpace;
    textures.set(key,texture);
  }
  return textures.get(key);
}

// Each packed row is [vertex, dx, dy, dz] in 0.04 mm steps. Keep the
// courier's joint weights, UV seams and expression names intact. A separate
// cached geometry isolates the player from every NPC using the same rig.
function applyOffsets(attribute,raw) {
  const rows=unpack(raw,Int16Array), dst=attribute.clone();
  for(let i=0;i<rows.length;i+=4) {
    const index=rows[i]*3;
    for(let j=0;j<3;j++)dst.array[index+j]+=rows[i+1+j]*.00004;
  }
  return dst;
}
const fittedParts=new WeakMap();
export function fitLocalPart(source,name,profile) {
  const scan=scanFor(profile);
  if(scan&&localRider.mesh[name])return fitShape(fitLocalPart(source,name),scan,name);
  const data=localRider?.mesh[name];
  if(!data || data.count!==source.attributes.position.count)return source;
  if(fittedParts.has(source))return fittedParts.get(source);
  const geo=new T.BufferGeometry();
  geo.setIndex(source.index);
  for(const [key,attr] of Object.entries(source.attributes))geo.setAttribute(key,attr);
  geo.setAttribute('position',applyOffsets(source.attributes.position,data.offset));
  if(name==='skin') {
    geo.deleteAttribute('normal');
    geo.computeVertexNormals();
    // Avoid a discontinuity at the UV splits under the jaw and behind the ears.
    const next=geo.attributes.normal, base=source.attributes.normal;
    const normal=new T.Vector3(),prev=new T.Vector3();
    for(let i=0;i<next.count;i++) {
      normal.fromBufferAttribute(next,i);prev.fromBufferAttribute(base,i);
      const weight=T.MathUtils.smoothstep(normal.dot(prev),.62,.93);
      prev.lerp(normal,weight).normalize().toArray(next.array,3*i);
    }
  }
  geo.morphTargetsRelative=source.morphTargetsRelative;
  if(source.morphAttributes.position) {
    geo.morphAttributes.position=source.morphAttributes.position.map(attr=>
      data[attr.name]?applyOffsets(attr,data[attr.name]):attr);
  }
  fittedParts.set(source,geo);
  return geo;
}

// The registration template must remain in the same rest pose as the
// landmark table, including after clothes or a different face were loaded.
export function scanTemplate(actor){
  const geom=actor.group.getObjectByName('player-skin').geometry;
  return geom.userData.captureBase??geom;
}

function cut(name,shape) {
  const key=name+'/'+shape;
  if(meshes.has(key))return meshes.get(key);
  const part=name==='fringe'?localRider.hair:atlas.styles[name];
  const position=Float32Array.from(unpack(part[shape],Int16Array),x=>x*.0001);
  if(name==='fringe')for(let i=0;i<position.length;i+=3){
    // Separate the forelocks at the brow, with a softer sweep at each
    // temple. Only the loose tips move; roots stay on the original scalp.
    const x=position[i],y=position[i+1],z=position[i+2];
    const w=T.MathUtils.smoothstep(-z,.064,.107)*(1-T.MathUtils.smoothstep(y,.043,.15));
    const arc=Math.exp(-(((Math.abs(x)-.034)/.023)**2));
    const wave=Math.sin(x*188+z*79)+.48*Math.sin(x*431+z*99);
    position[i]+=w*(.0021*wave+.0037*Math.tanh((x-.002)*87));
    position[i+1]+=w*(.001+.008*arc+.0038*wave);
    position[i+2]+=w*(.005*Math.sin(112*x+29*z)-.0025*arc);
  }
  // Draw the long sweep toward the ear, with the ends curling back under
  // the jaw. Leave the hairline and parting on the fitted crown.
  if(name==='bob01')for(let i=0;i<position.length;i+=3) {
    const x=position[i], y=position[i+1];
    const fall=1-T.MathUtils.smoothstep(y,-.065,.086);
    const amount=T.MathUtils.smoothstep(x,.046,.11);
    position[i]-=.028*amount*fall;
    position[i+1]-=.013*amount*fall;
    position[i+2]-=.013*amount*fall;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(position,3));
  g.setAttribute('uv',new T.Uint16BufferAttribute(unpack(part.uv,Uint16Array),2,true));
  g.setIndex(new T.Uint16BufferAttribute(unpack(part.index,Uint16Array),1));
  g.computeVertexNormals();
  meshes.set(key,g);
  return g;
}
function haircut(head,shape,hair,style,tone) {
  const fringe=style===personalHair;
  const key=fringe?'fringe':styles[style], dye=hairColors[tone];
  if (!style) {
    const code=shape+'-natural-'+tone;
    if(!hairMaterials.has(code)) {
      const m=hair.material.clone();
      m.color.set(dye).multiplyScalar(shape==='kitchen'?7:15);
      hairMaterials.set(code,m);
    }
    hair.material=hairMaterials.get(code);
    return;
  }
  hair.visible=false;
  const code=key+tone;
  if(!hairMaterials.has(code)){
    // The fringe carries its own dark strand colour. Tints are relative to
    // that albedo, while shared cuts use their original neutral atlas.
    const tint=new T.Color(dye).multiplyScalar(fringe?6.2:2.95);
    if(fringe && tone===0)tint.setRGB(.68,.684,.73);
    const Material=fringe?T.MeshPhysicalMaterial:T.MeshStandardMaterial;
    const mat=new Material({color:tint,map:map(key,fringe?localRider.hair.map:atlas.styles[key].map),
      alphaTest:fringe?.7:.39,side:T.DoubleSide,roughness:fringe?.83:.81});
    if(fringe){mat.specularIntensity=.25;mat.roughness=.72;}
    mat.name='hair-fibers-'+key;
    hairMaterials.set(code,mat);
  }
  const obj=new T.Mesh(cut(key,shape),hairMaterials.get(code));
  obj.name='portrait-hair-'+key;
  obj.castShadow=true;obj.receiveShadow=true;
  head.add(obj);
  if(fringe) {
    // The opaque pass casts shadows and resolves depth for the bulk of
    // the cut. Reuse the same vertices for the fine, partially covered
    // strands so they stay visible without noisy alpha-test silhouettes.
    const id=code+'-fine';
    if(!hairMaterials.has(id)){
      const fine=obj.material.clone();
      fine.transparent=true;fine.depthWrite=false;fine.alphaTest=.018;
      fine.forceSinglePass=true;
      fine.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',
          '#include <alphatest_fragment>\nif(diffuseColor.a>.7)discard;');
      };
      hairMaterials.set(id,fine);
    }
    const wisps=new T.Mesh(obj.geometry,hairMaterials.get(id));
    wisps.name='portrait-flyaways';
    head.add(wisps);
  }
}

function brows(actor,role,shape,face,tone) {
  const obj=actor.getObjectByName(role+'-brows');
  const style=face%6;
  const key=shape+'/brow-'+style;
  if (!meshes.has(key)) {
    const geo=obj.geometry.clone();
    const p=geo.attributes.position;
    const [thickness,arch,slope,height]=[
      [1,0,0,0], [1.21,.003,-.002,-.0007], [.86,.001,.001,.002],
      [1.24,-.001,.001,.0004], [1,.004,.002,0], [.9,.003,-.002,.001],
    ][style];
    let mean=0;
    for(let i=0;i<p.count;i++)mean+=p.getY(i)/p.count;
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)), y=p.getY(i), u=(x-.035)/.025;
      const shift=(y-mean)*(thickness-1)+height+slope*u+arch*Math.exp(-((u-.32)**2)*3);
      p.setY(i,y+shift);
      p.setZ(i,p.getZ(i)-.0015+.2*shift);
    }
    meshes.set(key,geo);
  }
  obj.geometry=meshes.get(key);
  const shade='brows/'+tone;
  if (!hairMaterials.has(shade)) {
    const mat=obj.material.clone();
    mat.color.set(tone>=6?0xefe4dc:0x80716a);
    mat.opacity=tone>=6?.72:1;
    hairMaterials.set(shade,mat);
  }
  obj.material=hairMaterials.get(shade);
}

function featureMaterial(group,name,key,props) {
  const obj=group.getObjectByName(name);
  if(!featureMaterials.has(key)) {
    const material=obj.material.clone();
    material.setValues(props);
    featureMaterials.set(key,material);
  }
  obj.material=featureMaterials.get(key);
}

// Both the sclera and the lashes pick up the actor's environment. The
// smaller corneal highlight keeps the gaze legible in outdoor lighting.
function fitEyes(group,role,personal) {
  const key=personal?'fitted':'resident';
  featureMaterial(group,role+'-eyes',key+'-eyes',personal?{
    color:0xdacccc,clearcoat:.045,specularIntensity:.21,roughness:.25,
    ...(localRider.eyes ? {map:map('local-iris',localRider.eyes)} : {}),
  }:{
    color:0xd1bfb6,clearcoat:.14,specularIntensity:.29,roughness:.24,
    map:map('resident-eye','./character-assets/resident-eyes.webp'),
  });
  featureMaterial(group,role+'-lashes',key+'-lashes',{opacity:personal ? .19 : .52});
}

function complexion(material,shape,age,beard,tone,marks,tile=null) {
  const mat=material.clone(), detail=map('mask',atlas.mask);
  const pigment=shape==='kitchen'?'female':'male';
  const dye=new T.Color(hairColors[tone]).multiplyScalar(.52);
  if(beard===1)dye.lerp(new T.Color(0x76493b),.42);
  const features=new T.Vector4(age,[0,.50,.24,.99][beard],beard===2?.57:0,marks);
  const mature=map(pigment,atlas.mature[pigment]);
  const resident=tile!==null;
  const skin=resident?map('residents','./character-assets/residents.webp'):null;
  mat.customProgramCacheKey=()=> resident?'portrait-atlas-v2':'portrait-ink-v1';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.faceDetail={value:detail};
    shader.uniforms.ageTexture={value:mature};
    shader.uniforms.features={value:features};
    shader.uniforms.whiskers={value:dye};
    if(resident){
      shader.uniforms.portraitSheet={value:skin};
      shader.uniforms.tile={value:new T.Vector2(tile%8,5-Math.floor(tile/8))};
      shader.vertexShader='attribute vec3 facePatch; varying vec3 vFacePatch;\n'+shader.vertexShader
        .replace('#include <uv_vertex>','#include <uv_vertex>\nvFacePatch=facePatch;');
      shader.fragmentShader='#define RESIDENT_SKIN\nuniform sampler2D portraitSheet; uniform vec2 tile; varying vec3 vFacePatch;\n'+shader.fragmentShader;
    }
    shader.fragmentShader='uniform sampler2D faceDetail, ageTexture; uniform vec4 features; uniform vec3 whiskers;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        #ifdef USE_MAP
        vec2 faceUV=vec2(vMapUv.x*(2048./1092.),1.-(1.-vMapUv.y)*(2048./2044.));
        vec4 traces=texture2D(faceDetail,faceUV)*step(faceUV.x,1.);
        float age=smoothstep(.20,.88,features.x);
        vec3 mature=texture2D(ageTexture,faceUV).rgb;
        float coverage=1.-smoothstep(.45,.52,abs(faceUV.y-.5));
        coverage*=1.-smoothstep(.38,.49,abs(faceUV.x-.5));
        diffuseColor.rgb=mix(diffuseColor.rgb, mature*diffuse, age*.95*coverage);
        float maturity=traces.b*features.x;
        float pigment=max(0.,traces.a-.51)*features.w;
        float stubble=smoothstep(.0,.83,traces.r);
        float growth=clamp(stubble*features.y+traces.g*features.z,0.,.97);
        diffuseColor.rgb*=1.-vec3(.49,.55,.52)*(maturity+pigment);
        #ifdef RESIDENT_SKIN
          vec2 atlasUv=(tile+clamp(vFacePatch.xy,vec2(.012),vec2(.988)))/vec2(8.,6.);
          vec4 surface=texture2D(portraitSheet,atlasUv);
          float mask=surface.a*vFacePatch.z;
          vec3 skinTone=surface.rgb*diffuse*vec3(.87,.85,.84);
          vec3 base=mix(diffuseColor.rgb,skinTone,mask);
          float belowJaw=1.-smoothstep(-.004,.25,vFacePatch.y);
          base*=mix(vec3(1.),vec3(.87,.84,.87),belowJaw);
          float hairline=smoothstep(.70,.90,vFacePatch.y)*vFacePatch.z;
          base*=1.-.13*hairline;
          diffuseColor.rgb=mix(base,whiskers*1.11,growth*.51);
        #else
          diffuseColor.rgb=mix(diffuseColor.rgb,whiskers*1.24,growth);
        #endif
        #endif`);
  };
  return mat;
}

export function fitPortrait({profile, role, shape, variant=0, group, head, skin, hair}) {
  if(!profile)return;
  const personal=hasPersonalFace(role,profile);
  const face=personal?profile.face:bounded(profile.face,24), beard=bounded(profile.beard,4);
  const tone=bounded(profile.hairTone,hairColors.length);
  const ornament=bounded(profile.accessory,6);
  const covered=role!=='civilian' && !(role==='player'&&profile.noHelmet);
  const canWearFringe=role==='player' && !!localRider;
  const style=covered?0:bounded(profile.hair,styles.length+Number(canWearFringe));
  const values=personal?channels.map(()=>0):faces[face];
  channels.forEach((name,i)=>{
    const index=skin.morphTargetDictionary[name];
    if(index!==undefined)skin.morphTargetInfluences[index]=values[i];
  });
  const age=values[0];
  const tile=personal?null:setResidentFeatures(group,role,shape,face);
  skin.material=complexion(skin.material,shape,age,beard,tone,(face*17%7)/6,tile);
  if(profile.skin && role!=='civilian')
    skin.material.color.set(profile.skin).lerp(new T.Color(0xffffff),.39).multiplyScalar(1.25);
  haircut(head,shape,hair,style,tone);
  if(personal) {
    skin.material.map=scanFor(profile)?.texture??map('personal',localRider.skin);
    skin.material.normalScale.setScalar(.49);
    skin.material.roughness=.56;
    skin.material.specularIntensity=.32;
    skin.material.sheen=.045;
    skin.material.color.multiplyScalar(.83);
    skin.material.color.b*=1.17;
    skin.material.color.r*=.94;
    featureMaterial(group,role+'-brows','fitted-brow',{opacity:.24});
  } else {
    brows(group,role,shape,face,tone);
    addHairline(head,shape,style,hairColors[tone]);
    skin.material.normalScale.setScalar(.55);
    skin.material.roughness=.66;
    skin.material.specularIntensity=.29;
    skin.material.sheen=.035;
    skin.material.color.r*=.85;
    skin.material.color.g*=.99;
    skin.material.color.b*=1.19;
    featureMaterial(group,role+'-brows','resident-brow',{opacity:.16});
  }
  fitEyes(group,role,personal);
  if(style===5)headAttachment(head,shape,'knot',null,hairColors[tone]);
  if(style===6)headAttachment(head,shape,'cap',velvet[(face+variant)%velvet.length]);
  if(ornament)headAttachment(head,shape,ornament);
  const width=1+.025*values[1]-.024*values[3]+.019*Math.cos(face*4.12);
  if(!personal) {
    head.scale.x*=width;
    head.scale.y*=1+.024*Math.sin(face*4.9);
  }
  // Stature is handled by fitProportions. Never apply a second head
  // correction for a torso width which is no longer on the root group.
  group.userData.portrait={face,style,tone,ornament,beard,age};
  const own=skin.material;
  return {dispose(){own.dispose();}};
}
