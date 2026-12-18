import * as THREE from 'three';

// All street geometry uses metres, including instanced boxes and the mapped
// polygons. Project from world space to avoid seams and stretched curb textures.
const scans = {
  asphalt: [6.4, .43], paver:[3.1,.44], slab:[3.6,.26], brick:[2.05,.55],
  stucco:[3.3,.38], grime:[3.9,0], grass:[4.6,0],
};
const cache = new Map();
function load(name, color) {
  if (typeof document === 'undefined') return null;
  if (!cache.has(name)) {
    const texture = new THREE.TextureLoader().load('./streetscape/'+name+'.webp');
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 6;
    cache.set(name, texture);
  }
  return cache.get(name);
}
export function stone(name, tint = 0xffffff, roughness = .86) {
  const [metres, strength] = scans[name];
  const mat = new THREE.MeshStandardMaterial({
    map:load(name,true), normalMap: strength ? load(name+'-n',false) : null,
    color:tint, normalScale:new THREE.Vector2(strength,strength), roughness,
  });
  mat.name='surface-'+name;
  const facade=name==='brick'||name==='stucco';
  mat.userData.pavement = ['asphalt','slab','paver'].includes(name);
  mat.onBeforeCompile=shader=>{
    shader.uniforms.tileMetres={value:metres};
    if(facade)shader.uniforms.agedSurface={value:load('grime',true)};
    shader.vertexShader = 'uniform float tileMetres; varying vec3 streetP;\n'+shader.vertexShader
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        vec4 localP = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          localP=instanceMatrix*localP;
        #endif
        streetP=(modelMatrix*localP).xyz;
        vec3 axis=abs(inverseTransformDirection(transformedNormal,viewMatrix));
        vec2 streetUV=axis.y > .7 ? streetP.xz : (axis.x>axis.z ? streetP.zy : streetP.xy);
        #ifdef USE_MAP
          vMapUv=streetUV/tileMetres;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv=streetUV/tileMetres;
        #endif
      `);
    // Shadow near the foot of façades, dirt under sill bands, and broad
    // variation to break up repeated surface scans over long straight streets.
    shader.fragmentShader='varying vec3 streetP;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float facingUp=abs(inverseTransformDirection(normalize(vNormal), viewMatrix).y);
        float patina=.96+.032*sin(streetP.x*.57+streetP.z*.42)+.043*cos(streetP.z*.89-streetP.x*.73);
        float skirt=mix(.59,1.,smoothstep(.04,1.35,streetP.y));
        float runOff=1.-.072*pow(.5+.5*sin(8.7*(streetP.x+streetP.z)),5.);
        diffuseColor.rgb*=patina*mix(skirt*runOff,1.,step(.72,facingUp));
      `);
    if (facade) {
      shader.fragmentShader='uniform sampler2D agedSurface;\n'+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',`
          #include <roughnessmap_fragment>
          vec2 stoneP=vec2(dot(streetP.xz,vec2(.88,.71)),streetP.y);
          vec3 broad=texture2D(agedSurface,stoneP/vec2(7.3,9.8)).rgb;
          vec3 streak=texture2D(agedSurface,stoneP/vec2(1.8,20.)+vec2(.14,.53)).rgb;
          float age=clamp(1.34-(broad.r*.68+streak.r*.45),.05,1.);
          float dampness=1.-smoothstep(.26,1.32+age*.94,streetP.y);
          diffuseColor.rgb*=mix(vec3(1.11,1.09,1.06),vec3(.76,.78,.76),age);
          diffuseColor.rgb*=1.-dampness*(.06+.24*age);
          roughnessFactor=clamp(roughnessFactor+age*.08-dampness*.14,.4,1.);
        `);
    }
  };
  mat.customProgramCacheKey=()=>facade?'masonry-patina':'street-surface';
  return mat;
}

// Give curtain walls their own per-floor bays, daylight reflection and
// independent office lighting. Tall boxes no longer stretch a single pane.
export function curtainWall(map,dusk,dark=false) {
  const mat=new THREE.MeshPhysicalMaterial({color:dark?0x81999c:0xa4bcc2,map,
    roughness:.26,metalness:.43,clearcoat:.48,clearcoatRoughness:.22,envMapIntensity:.78});
  mat.name='glazed-office';
  mat.onBeforeCompile=s=>{
    s.uniforms.dusk=dusk;
    s.vertexShader='varying vec2 bays;\n'+s.vertexShader
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        vec2 size=vec2(1.);
        #ifdef USE_INSTANCING
          size.x=length(abs(normal.x)>.5 ? instanceMatrix[2].xyz:instanceMatrix[0].xyz);
          size.y=length(instanceMatrix[1].xyz);
        #endif
        bays=uv*max(vec2(1.),floor(size/vec2(2.66,3.5)+.5));
      `);
    s.fragmentShader='uniform float dusk; varying vec2 bays;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        vec2 grid=fract(bays),line=min(grid,1.-grid);
        vec2 edge=smoothstep(vec2(.008),.023+fwidth(bays),line);
        float lightHash=fract(sin(dot(floor(bays),vec2(13.7,55.41)))*312.72);
        float frame=edge.x*edge.y;
        float blind=smoothstep(.69,.71,grid.y)-smoothstep(.91,.927,grid.y);
        float stripe=sin(grid.y*76.)*.5+.5;
        float variation=.58+.29*lightHash+.15*step(.77,lightHash)*blind*stripe;
        diffuseColor.rgb*=variation*(.21+.79*frame);
        vec3 incident=inverseTransformDirection(normalize(-vViewPosition),viewMatrix);
        vec3 normalW=inverseTransformDirection(normalize(vNormal),viewMatrix);
        vec3 ray=reflect(incident,normalW);
        vec3 sky=mix(vec3(.10,.14,.12),vec3(.34,.53,.68),smoothstep(-.08,.4,ray.y));
        float sparkle=pow(max(0.,dot(ray,normalize(vec3(-.62,.48,.6)))),16.);
        totalEmissiveRadiance+=frame*(1.-dusk)*(.196*sky+vec3(.78,.48,.27)*sparkle);
        vec3 office=mix(vec3(1.,.58,.25),vec3(.56,.78,.94),step(.91,lightHash));
        totalEmissiveRadiance+=dusk*frame*step(.72,lightHash)*office*(.39+blind*.18)*smoothstep(.23,.40,grid.y);
      `);
  };
  return mat;
}

export function districtMaterials(id) {
  const palette = {
    beijing: [stone('brick','#e2d5c6'), stone('brick','#bcb9ba'), stone('stucco','#ccb98f')],
    shanghai: [stone('stucco','#f6e0b6'), stone('stucco','#d9cabb'), stone('stucco','#ded5bc')],
    guangzhou: [stone('stucco','#fff4cb'),stone('stucco','#d5e6cf'),stone('stucco','#f9dbc2')],
  };
  return {
    walls: palette[id], roof: stone('grime',id==='shanghai'?'#ae7561':'#a8a597'),
    road: stone('asphalt','#e6ebee'), paving: stone('paver','#fff9e9'),
    ground: stone('slab','#e4e5d5'), green: stone('grass'),
    water: new THREE.MeshStandardMaterial({color:'#648d90', roughness:.28,metalness:.24}),
  };
}
