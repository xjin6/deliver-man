import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Merge static pieces within each animated parent, retaining wheel/head rigs.
export function batchRider(root) {
  let before = 0, after = 0;
  root.traverse(object => { if (object.isMesh) before++; });
  function visit(parent) {
    for (const child of [...parent.children]) if (!child.isMesh) visit(child);
    const buckets = new Map();
    for (const mesh of parent.children) {
      if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.children.length ||
          mesh.userData.crumple || mesh.userData.secondary || Array.isArray(mesh.material)) continue;
      const key = mesh.material.uuid + ':' + mesh.castShadow + ':' + mesh.receiveShadow;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(mesh);
    }
    for (const meshes of buckets.values()) {
      if (meshes.length < 2) continue;
      const geometries = meshes.map(mesh => {
        mesh.updateMatrix();
        let geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
        if (geometry.index) { const expanded = geometry.toNonIndexed(); geometry.dispose(); geometry = expanded; }
        for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
        if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 2), 2));
        return geometry;
      });
      const merged = mergeGeometries(geometries, false);
      geometries.forEach(geometry => geometry.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, meshes[0].material);
      mesh.castShadow = meshes[0].castShadow; mesh.receiveShadow = meshes[0].receiveShadow;
      mesh.name = 'batched-rider-detail'; parent.add(mesh);
      meshes.forEach(piece => parent.remove(piece));
    }
  }
  visit(root);
  root.traverse(object => { if (object.isMesh) after++; });
  return { before, after };
}

export function createAtmosphere(scene, renderer) {
  const uniforms = {
    time: { value: 0 }, night: { value: 0 }, rain: { value: 0 },
    top: { value: new THREE.Color('#72a8c6') },
    horizon: { value: new THREE.Color('#f7c69f') },
    sunDirection: { value: new THREE.Vector3(-0.64, 0.32, 0.46).normalize() },
  };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 vDirection; void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `
      uniform float time,night,rain;
      uniform vec3 top,horizon,sunDirection;
      varying vec3 vDirection;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
      float fbm(vec2 p){return noise(p)*.55+noise(p*2.1)*.27+noise(p*4.3)*.13+noise(p*8.2)*.05;}
      void main(){
        vec3 d=normalize(vDirection);
        float h=pow(max(d.y,0.),.58);
        vec3 c=mix(horizon,top,h);
        c=mix(c,vec3(.26,.33,.36),rain*.68);
        float sun=max(dot(d,sunDirection),0.);
        c+=vec3(1.0,.78,.49)*(pow(sun,1150.)*2.7+pow(sun,28.)*.27)*(1.-night)*(1.-rain);
        vec2 uv=d.xz/max(d.y,.08)*1.45+vec2(time*.0018,time*.001);
        float clouds=smoothstep(.48,.77,fbm(uv));
        clouds*=smoothstep(.035,.20,d.y)*(1.-smoothstep(.55,.95,d.y));
        vec3 cloudColor=mix(vec3(.96,.83,.70),vec3(.07,.10,.16),night);
        c=mix(c,cloudColor,clouds*(.58+rain*.23));
        float stars=step(.9987,hash(floor(d.xz/max(d.y,.08)*270.)))*smoothstep(.18,.4,d.y)*night;
        c+=vec3(.6,.69,.77)*stars;
        c=mix(vec3(.18,.22,.19),c,smoothstep(-.05,.025,d.y));
        gl_FragColor=vec4(c,1.);
      }`,
  });
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(850, 32, 16), material);
  sphere.renderOrder = -10; sphere.name = 'coastal-atmosphere'; scene.add(sphere);
  const environmentScene = new THREE.Scene();
  const environmentSphere = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 12), material);
  environmentScene.add(environmentSphere);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let environmentTarget;
  let lastNight = null;
  function update(time = 0, night = false, rain = 0) {
    uniforms.time.value = time; uniforms.rain.value = rain;
    uniforms.night.value = night ? 1 : 0;
    uniforms.top.value.set(night ? '#152e50' : '#72a8c6');
    uniforms.horizon.value.set(night ? '#485476' : '#f7c69f');
    if (lastNight !== night) {
      environmentTarget?.dispose();
      environmentTarget = pmrem.fromScene(environmentScene, 0.025, 0.1, 250);
      scene.environment = environmentTarget.texture;
      scene.environmentIntensity = night ? 0.48 : 0.62;
      lastNight = night;
    }
  }
  update();
  return { update, dispose() { environmentTarget?.dispose(); pmrem.dispose(); sphere.geometry.dispose(); material.dispose(); } };
}
