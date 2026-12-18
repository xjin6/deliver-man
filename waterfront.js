import * as THREE from 'three';
import { stone } from './streetscape/surfaces.js';

/** East Bay occupies x > 188; its sea wall keeps the playable city out of the water. */
export function createWaterfront(scene) {
  const group = new THREE.Group(); group.name = 'east-bay-waterfront'; scene.add(group);
  const colliders = [];
  const landmarks = [
    { name: 'East Bay Waterfront', x: 201, z: 0 },
    { name: 'Tide Coffee', x: 198.8, z: -32 },
    { name: 'East Bay Lookout', x: 202.3, z: 108 },
    { name: 'Marina', x: 204, z: -105 },
  ];
  const material = (color, properties = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.76, ...properties });
  const m = {
    paving: stone('slab'), border: stone('paver'), joint: material('#b6ab94'),
    wood: material('#9c7756'), woodLight: material('#b79168'), darkWood: material('#715b48'),
    steel: material('#4a666c', { metalness: 0.6, roughness: 0.34 }),
    silver: material('#afbbc0', { metalness: 0.75, roughness: 0.27 }),
    white: material('#f4eee0'), dark: material('#283e47'),
    glass: material('#497887', { metalness: 0.48, roughness: 0.19 }),
    sand: material('#c9b691'), rock: material('#a59c88'),
    trunk: material('#947357'), bark: material('#775d47'),
    leaves: material('#4e806a', { side: THREE.DoubleSide }), leavesLight: material('#70927a', { side: THREE.DoubleSide }),
    canvas: material('#dcccb0', { side: THREE.DoubleSide }), canvasGreen: material('#698b80', { side: THREE.DoubleSide }),
    red: material('#c97559'), bridge: material('#aab4b0'),
    bulb: material('#fff0bd', { emissive: '#ffd591', emissiveIntensity: 0.45 }),
  };
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone: new THREE.ConeGeometry(1, 1, 12), sphere: new THREE.IcosahedronGeometry(1, 1),
    torus: new THREE.TorusGeometry(1, 0.19, 6, 20),
  };
  const dummy = new THREE.Object3D();
  function batches(parent) {
    const entries = new Map();
    function add(kind, mat, position, scale, rotation = [0, 0, 0], quaternion = null) {
      const key = `${kind}:${mat.uuid}`;
      if (!entries.has(key)) entries.set(key, { kind, mat, transforms: [] });
      dummy.position.set(...position); dummy.scale.set(...scale); dummy.rotation.set(...rotation);
      if (quaternion) dummy.quaternion.copy(quaternion);
      dummy.updateMatrix(); entries.get(key).transforms.push(dummy.matrix.clone());
    }
    function finish() {
      for (const { kind, mat, transforms } of entries.values()) {
        const object = new THREE.InstancedMesh(geometries[kind], mat, transforms.length);
        transforms.forEach((matrix, i) => object.setMatrixAt(i, matrix));
        object.instanceMatrix.needsUpdate = true; object.castShadow = kind !== 'frond'; object.receiveShadow = true;
        object.computeBoundingSphere(); parent.add(object);
      }
    }
    return { add, finish };
  }
  const batch = batches(group);
  const box = (mat, x, y, z, sx, sy, sz, rotation = 0) => batch.add('box', mat, [x, y, z], [sx, sy, sz], [0, rotation, 0]);
  const cylinder = (mat, x, y, z, radius, height, rotation = [0, 0, 0]) => batch.add('cylinder', mat, [x, y, z], [radius, height, radius], rotation);
  const sphere = (mat, x, y, z, sx, sy, sz) => batch.add('sphere', mat, [x, y, z], [sx, sy, sz]);
  function rod(targetBatch, mat, from, to, radius) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), delta = b.clone().sub(a);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
    targetBatch.add('cylinder', mat, a.add(b).multiplyScalar(0.5).toArray(), [radius, delta.length(), radius], [0, 0, 0], quaternion);
  }
  function collider(x, z, width, depth, height=2.2) {
    colliders.push({ minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2,height });
  }

  // A generous, flat promenade remains open down its centre and at city street entries.
  box(m.paving, 199.5, 0.004, 0, 23, 0.036, 440);
  box(m.border, 189.1, 0.024, 0, 1.9, 0.02, 440);
  box(m.border, 209.65, 0.024, 0, 2.2, 0.02, 440);
  for (let z = -220; z <= 220; z += 5.5) box(m.joint, 199.5, 0.024, z, 18.4, 0.003, 0.024);
  for (const x of [193.3, 197.4, 201.5, 205.6]) box(m.joint, x, 0.025, 0, 0.024, 0.003, 440);
  box(m.sand, 218, -0.22, 0, 12, 0.24, 460);
  for (let index = 0; index < 30; index++) {
    const z = -217 + index * 14.8;
    const height = 0.24 + (index % 4) * 0.075;
    sphere(m.rock, 213.6 + index % 3 * 0.85, height * 0.22, z, 0.75 + index % 3 * 0.18, height, 1.1);
  }
  // Short, thin collision strips sit at the sea edge, never across the promenade.
  for (let z = -220; z < 220; z += 20) {
    colliders.push({ minX: 211, maxX: 213, minZ: z, maxZ: Math.min(z + 20, 220) });
    box(m.border, 211.7, 0.27, z + 10, 0.72, 0.54, 20);
    for (const y of [0.83, 1.2]) box(m.steel, 211.5, y, z + 10, 0.075, 0.065, 20);
  }
  for (let z = -220; z <= 220; z += 5) cylinder(m.steel, 211.5, 0.67, z, 0.046, 1.34);

  // Curved fronds keep palms recognisable from a rider-height camera.
  const leafPositions = [], leafIndices = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, width = Math.sin(Math.PI * t) * 0.43;
    const y = Math.sin(t * Math.PI * 0.93) * 0.63 - t * t * 0.55;
    leafPositions.push(t * 3.6, y, -width, t * 3.6, y, width);
    if (i < 8) { const a = i * 2; leafIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  geometries.frond = new THREE.BufferGeometry();
  geometries.frond.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3));
  geometries.frond.setIndex(leafIndices); geometries.frond.computeVertexNormals();
  function palm(x, z, seed) {
    const height = 5.7 + seed % 3 * 0.55;
    for (let i = 0; i < 6; i++) {
      const y = (i + 0.5) * height / 6;
      cylinder(m.trunk, x + i * 0.085, y, z, 0.19 - i * 0.008, height / 6 + 0.035, [0, 0, -0.07]);
      cylinder(m.bark, x + i * 0.085, y + height / 12, z, 0.195 - i * 0.008, 0.045, [0, 0, -0.07]);
    }
    const crownX = x + 0.48;
    for (let leaf = 0; leaf < 9; leaf++) batch.add('frond', leaf % 3 ? m.leaves : m.leavesLight, [crownX, height, z], [1, 1, 1], [0.08 + leaf % 3 * 0.08, leaf / 9 * Math.PI * 2 + seed, 0.03]);
    sphere(m.trunk, crownX, height - 0.15, z, 0.29, 0.36, 0.29);
    collider(x, z, 0.65, 0.65,height);
    box(m.darkWood, x, 0.07, z, 1.4, 0.1, 1.4);
  }
  [-198, -155, -94, -12, 49, 132, 193].forEach((z, i) => { palm(191.2, z, i); palm(207.4, z + 9, i + 3); });

  function bench(x, z) {
    for (let plank = 0; plank < 4; plank++) box(m.wood, x - 0.25 + plank * 0.14, 0.56, z, 0.11, 0.095, 2.55);
    for (let plank = 0; plank < 3; plank++) box(m.woodLight, x - 0.45, 0.82 + plank * 0.17, z, 0.085, 0.13, 2.55);
    for (const side of [-1, 1]) {
      box(m.steel, x, 0.29, z + side * 0.91, 0.55, 0.52, 0.075);
      box(m.steel, x - 0.44, 0.72, z + side * 0.91, 0.075, 0.98, 0.075);
      box(m.steel, x, 0.83, z + side * 1.12, 0.63, 0.07, 0.06);
    }
    collider(x - 0.06, z, 1.0, 2.7,1.27);
  }
  for (const z of [-178, -74, 18, 79, 170]) bench(208.2, z);
  for (let z = -205; z <= 205; z += 30) {
    cylinder(m.steel, 209.8, 2.6, z, 0.065, 5.2);
    box(m.steel, 209.35, 5.12, z, 1.04, 0.12, 0.14);
    box(m.bulb, 208.98, 5.02, z, 0.56, 0.095, 0.42);
    collider(209.8, z, 0.27, 0.27,5.2);
  }

  // Alternating fabric panels, rather than solid cones, make parasols read at a distance.
  const umbrella = new THREE.BufferGeometry();
  umbrella.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.58, 0, 2, 0, 0, Math.cos(Math.PI / 4) * 2, -0.06, Math.sin(Math.PI / 4) * 2], 3));
  umbrella.computeVertexNormals(); geometries.umbrella = umbrella;
  function table(x, z, index) {
    cylinder(m.woodLight, x, 0.93, z, 0.66, 0.1); cylinder(m.steel, x, 0.47, z, 0.08, 0.9);
    cylinder(m.silver, x, 1.7, z, 0.031, 3.4);
    for (let panel = 0; panel < 8; panel++) batch.add('umbrella', panel % 2 ? m.canvas : index % 2 ? m.canvasGreen : m.white, [x, 2.77, z], [1, 1, 1], [0, panel / 8 * Math.PI * 2, 0]);
    for (const side of [-1, 1]) {
      box(m.wood, x, 0.51, z + side * 1.02, 0.5, 0.07, 0.49);
      box(m.wood, x, 0.8, z + side * 1.25, 0.5, 0.5, 0.06);
      for (const leg of [-1, 1]) box(m.steel, x + leg * 0.18, 0.25, z + side * 1.02, 0.042, 0.5, 0.44);
    }
    collider(x, z, 1.45, 2.85);
  }
  [[194, -141], [205.8, -130], [194, 76], [205.8, 145]].forEach(([x, z], index) => table(x, z, index));

  function sign(title, subtitle, x, y, z, width, facing = -Math.PI / 2, color = '#335c64') {
    let texture = null;
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas'); canvas.width = 768; canvas.height = 256;
      const c = canvas.getContext('2d');
      if (c) {
        c.fillStyle = color; c.fillRect(0, 0, 768, 256); c.strokeStyle = '#e1ceb0'; c.lineWidth = 5; c.strokeRect(12, 12, 744, 232);
        c.textAlign = 'center'; c.fillStyle = '#fff2d5'; c.font = '600 76px "PingFang SC", "Microsoft YaHei", sans-serif'; c.fillText(title, 384, 121, 696);
        c.font = '500 31px sans-serif'; c.fillText(subtitle, 384, 187, 690);
        texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
      }
    }
    const object = new THREE.Mesh(new THREE.PlaneGeometry(width, width / 3), material('#efddbb', { map: texture, emissiveMap: texture, emissive: '#b9b39f', emissiveIntensity: 0.16 }));
    object.position.set(x, y, z); object.rotation.y = facing; group.add(object);
  }
  // Small west-edge kiosk leaves the middle of the promenade continuously rideable.
  box(m.white, 194, 1.48, -32, 6.8, 2.94, 9.4);
  box(m.darkWood, 194, 0.39, -32, 7.0, 0.7, 9.6);
  box(m.canvasGreen, 194, 3.08, -32, 7.7, 0.25, 10.3);
  for (let z = -36.1; z < -28; z += 1.55) {
    box(m.glass, 197.43, 1.66, z, 0.065, 1.65, 1.37);
    box(m.wood, 197.52, 1.66, z + 0.75, 0.085, 1.8, 0.08);
  }
  for (let x = 191; x <= 197.1; x += 0.42) box(m.wood, x, 2.83, -32, 0.095, 0.3, 9.5);
  collider(194, -32, 7.2, 9.8);
  sign('Tide Coffee', 'TIDE COFFEE  ·  EAST BAY', 197.63, 2.63, -32, 5.6, Math.PI / 2);
  cylinder(m.steel, 190.5, 1.6, 4, 0.065, 3.2);
  box(m.steel, 190.5, 3.17, 4, 0.12, 0.12, 4.7);
  sign('EAST BAY  ↗', 'EAST BAY  /  WATERFRONT', 190.35, 2.73, 4, 4.7);
  collider(190.5, 4, 0.25, 0.25);

  // Timber lookout flush with the promenade; its centre entry stays clear.
  box(m.darkWood, 207.2, 0.014, 108, 7.3, 0.035, 23);
  for (let z = 96.8; z < 120; z += 0.28) box(z % 1 > 0.5 ? m.wood : m.woodLight, 207.2, 0.035, z, 7.2, 0.018, 0.255);
  for (const z of [98, 118]) {
    for (const x of [204.3, 209.5]) {
      cylinder(m.wood, x, 1.66, z, 0.085, 3.3);
      collider(x,z,.17,.17,3.32);
    }
    box(m.darkWood, 206.9, 3.28, z, 5.5, 0.14, 0.17);
  }
  for (let z = 97.8; z < 118.5; z += 0.8) box(m.woodLight, 206.9, 3.37, z, 5.6, 0.095, 0.19);
  bench(209, 109);
  sign('Bay Lookout', 'EAST BAY LOOKOUT', 210.85, 1.66, 109, 2.8);

  // Private timber dock beyond the continuous sea wall, with moored yachts.
  box(m.darkWood, 235, 0.62, -106, 46, 0.22, 3.3);
  for (let x = 213; x < 258; x += 0.38) box(m.wood, x, 0.75, -106, 0.34, 0.06, 3.2);
  for (const x of [224, 253]) {
    box(m.wood, x, 0.67, -116, 2.9, 0.21, 23);
    for (const z of [-125, -108]) cylinder(m.darkWood, x, 0.58, z, 0.15, 2.4);
  }
  for (const x of [216, 230, 247, 256]) cylinder(m.darkWood, x, 0.47, -106, 0.16, 2.0);
  sign('Marina', 'PRIVATE BERTHS  /  STAY BEHIND THE RAIL', 210.84, 1.72, -106, 4.0);

  // Distant cable-stayed bridge is architectural scenery beyond the playable bank.
  box(m.bridge, 390, 12.2, 0, 12.5, 0.85, 660);
  for (const side of [-1, 1]) {
    box(m.steel, 390 + side * 6.1, 13.03, 0, 0.12, 0.75, 660);
    for (const z of [-178, 178]) {
      box(m.bridge, 390 + side * 5.2, 26, z, 2.0, 52, 2.4);
      box(m.bridge, 390, 47.5, z, 12.5, 1.4, 2.5);
      for (const span of [-1, 1]) for (let i = 1; i <= 7; i++) rod(batch, m.silver, [390 + side * 5.2, 45, z], [390 + side * 5.5, 12.9, z + span * i * 18], 0.055);
    }
    for (let z = -310; z <= 310; z += 35) {
      cylinder(m.steel, 390 + side * 5.5, 14.5, z, 0.055, 3.8);
      sphere(m.bulb, 390 + side * 5.5, 16.4, z, 0.18, 0.1, 0.2);
    }
  }
  batch.finish();

  const hullPositions = [], hullIndices = [];
  const sections = [[-6.5, 1.7], [-5.6, 2.1], [-2, 2.25], [2, 2.05], [5, 1.15], [7, 0.06]];
  sections.forEach(([z, width]) => hullPositions.push(-width, 0.74, z, width, 0.74, z, -width * 0.69, -0.42, z, width * 0.69, -0.42, z));
  for (let i = 0; i < sections.length - 1; i++) {
    const a = i * 4, b = a + 4;
    for (const [p, q] of [[0, 1], [1, 3], [3, 2], [2, 0]]) hullIndices.push(a + p, b + p, a + q, a + q, b + p, b + q);
  }
  hullIndices.push(0, 2, 1, 1, 2, 3, 20, 21, 22, 21, 23, 22);
  geometries.hull = new THREE.BufferGeometry(); geometries.hull.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3)); geometries.hull.setIndex(hullIndices); geometries.hull.computeVertexNormals();
  const boats = [];
  function yacht(x, z, scale, heading) {
    const boat = new THREE.Group(); boat.name = 'east-bay-yacht'; boat.position.set(x, 0.12, z); boat.rotation.y = heading; boat.scale.setScalar(scale); group.add(boat);
    const parts = batches(boat);
    parts.add('hull', m.white, [0, 0, 0], [1, 1, 1]);
    parts.add('box', m.woodLight, [0, 0.78, -0.9], [3.5, 0.08, 9.0]);
    parts.add('box', m.white, [0, 1.11, -0.65], [3.35, 0.64, 4.7]);
    parts.add('box', m.glass, [0, 1.77, -0.6], [2.95, 0.91, 3.6]);
    parts.add('box', m.white, [0, 2.28, -0.6], [3.3, 0.14, 4.0]);
    parts.add('box', m.white, [0, 2.62, -0.95], [2.13, 0.47, 2.05]);
    parts.add('box', m.dark, [0, 2.8, -0.62], [1.4, 0.1, 1.3]);
    for (const side of [-1, 1]) {
      for (const z of [-4.9, -2.8, 0, 2.4, 4.5]) {
        const width = z > 2 ? 1.45 : 1.94;
        rod(parts, m.silver, [side * width, 0.8, z], [side * width, 1.35, z], 0.022);
      }
      rod(parts, m.silver, [side * 1.93, 1.35, -5], [side * 1.5, 1.35, 4.5], 0.023);
      parts.add('box', m.dark, [side * 2.13, 0.43, -1.3], [0.04, 0.15, 7.2]);
      parts.add('sphere', m.dark, [side * 2.3, 0.46, -3.7], [0.17, 0.42, 0.17]);
      parts.add('box', m.white, [side * 1.13, 1.0, -4.4], [0.57, 0.43, 1.4]);
    }
    rod(parts, m.silver, [0, 2.8, -1.7], [0, 4.14, -1.7], 0.024);
    parts.add('box', m.red, [0.33, 3.92, -1.7], [0.65, 0.29, 0.035]);
    parts.add('torus', m.red, [1.71, 1.48, -2.1], [0.3, 0.3, 0.3], [0, Math.PI / 2, 0]);
    parts.finish(); boats.push({ group: boat, x, z, heading, phase: boats.length * 2.1 });
  }
  yacht(240, -124, 1, 0.09); yacht(264, -97, 1.2, -0.25);

  const waterUniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    time: { value: 0 }, night: { value: 0 }, rain: { value: 0 },
  }]);
  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: waterUniforms, fog: true,
    vertexShader: `
      uniform float time; uniform float rain; varying vec3 world; varying vec3 waveNormal;
      #include <fog_pars_vertex>
      void main(){
        vec3 p=position; vec3 w=(modelMatrix*vec4(p,1.0)).xyz;
        float a=w.x*.058+w.z*.031+time*.45;float b=w.z*.20-w.x*.064+time*.86;float c=(w.x+w.z)*.38+time*.61;
        float shore=smoothstep(212.0,238.0,w.x);float strength=shore*(1.0+rain*.55);
        p.y+=(sin(a)*.075+sin(b)*.035+sin(c)*.012)*strength;
        float dx=(cos(a)*.075*.058-cos(b)*.035*.064+cos(c)*.012*.38)*strength;
        float dz=(cos(a)*.075*.031+cos(b)*.035*.20+cos(c)*.012*.38)*strength;
        waveNormal=normalize(vec3(-dx,1.0,-dz));world=(modelMatrix*vec4(p,1.0)).xyz;
        vec4 mvPosition=viewMatrix*vec4(world,1.0);gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float time;uniform float night;uniform float rain;varying vec3 world;varying vec3 waveNormal;
      #include <fog_pars_fragment>
      void main(){
        vec3 v=normalize(cameraPosition-world);
        vec3 n=normalize(waveNormal+vec3(sin(world.z*.51+time*1.9)*.075,0.,cos(world.x*.37-world.z*.41-time*1.2)*.058));
        vec3 reflected=reflect(-v,n);float fresnel=pow(1.-max(dot(v,n),0.),3.2);
        vec3 horizon=mix(vec3(.34,.55,.64),vec3(.10,.16,.24),night);
        vec3 upper=mix(vec3(.22,.44,.61),vec3(.035,.075,.15),night);
        vec3 sky=mix(horizon,upper,smoothstep(0.,.75,reflected.y));
        float depth=smoothstep(212.,285.,world.x);
        vec3 shallow=mix(vec3(.29,.52,.48),vec3(.055,.15,.19),night);
        vec3 deep=mix(vec3(.025,.24,.33),vec3(.012,.055,.105),night);
        vec3 colour=mix(mix(shallow,deep,depth),sky,.15+fresnel*.50);
        vec3 sunDir=normalize(vec3(.68,.31,.55));float alignment=max(dot(reflected,sunDir),0.);
        float glint=pow(alignment,110.)*1.65+pow(alignment,19.)*.15;
        colour+=mix(vec3(1.,.74,.39),vec3(.23,.35,.51),night)*glint*(1.-rain*.65);
        float shore=1.-smoothstep(1.,17.,world.x-212.);
        float foam=pow(max(sin((world.x-212.)*2.9-time*1.2+sin(world.z*.15)*.48),0.),6.)*shore;
        colour=mix(colour,mix(vec3(.83,.84,.71),vec3(.23,.33,.36),night),foam*.24);
        float ripples=sin(world.x*2.1+world.z*1.7+time*2.4)*sin(world.z*2.4-time*1.7);
        colour+=ripples*.007*(1.+rain);gl_FragColor=vec4(colour,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const waterGeometry = new THREE.PlaneGeometry(588, 1500, 80, 150); waterGeometry.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(waterGeometry, waterMaterial); water.name = 'east-bay-water'; water.position.set(506, -0.035, 0); water.receiveShadow = false; group.add(water);

  const gullGeometry = new THREE.BufferGeometry();
  gullGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-1.05, .04, .02, -.20, .13, -.11, 0, 0, .12, 0, 0, .12, .20, .13, -.11, 1.05, .04, .02], 3)); gullGeometry.computeVertexNormals();
  const gullMaterial = material('#edece2', { side: THREE.DoubleSide });
  const gulls = new THREE.InstancedMesh(gullGeometry, gullMaterial, 6); gulls.name = 'east-bay-gulls'; gulls.frustumCulled = false; group.add(gulls);
  let darkness = 0;
  function update(time = 0, dt = 0, { night = false, rain = 0 } = {}) {
    const t = Number.isFinite(time) ? time : 0, delta = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    const precipitation = THREE.MathUtils.clamp(Number.isFinite(rain) ? rain : 0, 0, 1);
    darkness = THREE.MathUtils.damp(darkness, night ? 1 : 0, 2.5, delta);
    waterUniforms.time.value = t; waterUniforms.night.value = darkness; waterUniforms.rain.value = precipitation;
    m.bulb.emissiveIntensity = 0.45 + darkness * 2.4;
    for (const boat of boats) {
      boat.group.position.set(boat.x + Math.sin(t * .035 + boat.phase) * .14, .12 + Math.sin(t * .62 + boat.phase) * .065, boat.z);
      boat.group.rotation.set(Math.sin(t * .39 + boat.phase) * .012, boat.heading, Math.sin(t * .47 + boat.phase) * .01);
    }
    for (let i = 0; i < 6; i++) {
      const angle = t * (0.06 + i * .006) + i * 1.06;
      dummy.position.set(242 + Math.sin(angle) * (19 + i * 2), 13 + i * 1.2 + Math.sin(t * .31 + i) * .8, 22 + Math.cos(angle) * 75);
      dummy.rotation.set(Math.sin(t * 1.4 + i) * .07, -angle + Math.PI / 2, Math.sin(angle) * .13);
      dummy.scale.setScalar(.58 + i % 3 * .09); dummy.updateMatrix(); gulls.setMatrixAt(i, dummy.matrix);
    }
    gulls.instanceMatrix.needsUpdate = true;
  }
  function districtAt(x, z) {
    if (x < 188 || x > 800 || Math.abs(z) > 750) return null;
    if (x > 212) return 'East Bay Waters';
    if (z > 90 && z < 124) return 'East Bay Lookout';
    if (z > -136 && z < -88) return 'East Bay Marina';
    return 'East Bay Promenade';
  }
  update(0, 0);
  return { update, colliders, landmarks, districtAt };
}
