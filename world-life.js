import * as THREE from 'three';
import { CITY } from './city3d.js';
import { createStreetPopulation } from './street-population/population.js';

/** Street life, weather and signals share one district clock. */
export function createWorldLife(scene, { locations = [], scenery = [], district = null, crowd = null, camera = null } = {}) {
  const root = new THREE.Group();
  root.name = 'street-life';
  scene.add(root);
  const geometry = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 8),
    cone: new THREE.ConeGeometry(1, 1, 9),
    sphere: new THREE.SphereGeometry(1, 10, 8),
    circle: new THREE.CircleGeometry(1, 20),
  };
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const materials = {
    metal: mat('#394747', { metalness: 0.3 }),
    housing: mat('#1b282b'),
    white: mat('#eee4cc'),
    yellow: mat('#e9b642'),
    orange: mat('#e9823c'),
    redOff: mat('#472d2d'),
    amberOff: mat('#4a422a'),
    greenOff: mat('#26473d'),
    red: mat('#f55848', { emissive: '#ec3428', emissiveIntensity: 2.1 }),
    amber: mat('#ffd471', { emissive: '#edaa32', emissiveIntensity: 2.0 }),
    green: mat('#77d5a4', { emissive: '#43b879', emissiveIntensity: 1.8 }),
  };
  function mesh(kind, material, parent, position, scale, rotation = null) {
    const object = new THREE.Mesh(geometry[kind], material);
    object.position.set(...position);
    object.scale.set(...scale);
    if (rotation) object.rotation.set(...rotation);
    object.castShadow = kind !== 'circle';
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  function labelTexture(title, subtitle, background = '#e5b94f') {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 256;
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.fillStyle = background; c.fillRect(0, 0, 512, 256);
    c.strokeStyle = '#343e3b'; c.lineWidth = 12; c.strokeRect(8, 8, 496, 240);
    c.fillStyle = '#263936'; c.textAlign = 'center';
    c.font = '700 68px "PingFang SC", "Microsoft YaHei", sans-serif';
    c.fillText(title, 256, 108, 465);
    c.font = '500 29px "PingFang SC", "Microsoft YaHei", sans-serif';
    c.fillText(subtitle, 256, 181, 465);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const junctions = (district ? [] : [[0, 0], [0, -60], [0, 60], [60, 60]]).map(([x, z], index) => ({
    id: `signal-${index + 1}`, x, z, offset: index * 4.5,
    northSouth: 'green', eastWest: 'red', secondsLeft: 17,
    northSouthSeconds: 17, eastWestSeconds: 21, stopOffset: 12.4, heads: [],
  }));
  const solidProps = [];
  function signalHead(junction, x, z, rotation, axis) {
    const group = new THREE.Group();
    group.position.set(x, 0.16, z); group.rotation.y = rotation; root.add(group);
    mesh('cylinder', materials.metal, group, [0, 1.5, 0], [0.052, 3, 0.052]);
    // At pedestrian/scooter height only the narrow upright blocks passage.
    // The wider lens housing is above the rider's head.
    solidProps.push({minX:x-.052,maxX:x+.052,minZ:z-.052,maxZ:z+.052,minY:.16,height:3});
    mesh('box', materials.housing, group, [0, 3.17, 0], [0.44, 1.14, 0.29]);
    const lenses = ['red', 'amber', 'green'].map((color, i) => mesh('sphere', materials[`${color}Off`], group, [0, 3.51 - i * 0.34, 0.17], [0.116, 0.116, 0.045]));
    junction.heads.push({ axis, lenses });
  }
  for (const junction of junctions) {
    const { x, z } = junction;
    signalHead(junction, x + 9.4, z + 10.6, 0, 'northSouth');
    signalHead(junction, x - 9.4, z - 10.6, Math.PI, 'northSouth');
    signalHead(junction, x + 10.6, z - 9.4, Math.PI / 2, 'eastWest');
    signalHead(junction, x - 10.6, z + 9.4, -Math.PI / 2, 'eastWest');
    for (const side of [-1, 1]) {
      mesh('box', materials.white, root, [x + side * 3.7, 0.044, z + side * 12.4], [6.2, 0.012, 0.3]);
      mesh('box', materials.white, root, [x + side * 12.4, 0.045, z - side * 3.7], [0.3, 0.012, 6.2]);
    }
  }
  function updateSignals(now) {
    for (const junction of junctions) {
      const p = (now + junction.offset) % 42;
      junction.northSouth = p < 17 ? 'green' : p < 20 ? 'amber' : 'red';
      junction.eastWest = p >= 21 && p < 38 ? 'green' : p >= 38 && p < 41 ? 'amber' : 'red';
      junction.northSouthSeconds = Math.ceil(p < 17 ? 17 - p : p < 20 ? 20 - p : 42 - p);
      junction.eastWestSeconds = Math.ceil(p < 21 ? 21 - p : p < 38 ? 38 - p : p < 41 ? 41 - p : 63 - p);
      junction.secondsLeft = Math.ceil(p < 17 ? 17 - p : p < 20 ? 20 - p : p < 21 ? 21 - p : p < 38 ? 38 - p : p < 41 ? 41 - p : 42 - p);
      for (const head of junction.heads) {
        const active = junction[head.axis];
        head.lenses.forEach((lens, i) => {
          const color = ['red', 'amber', 'green'][i];
          lens.material = materials[color === active ? color : `${color}Off`];
        });
      }
    }
  }
  function signalAt(x, z) {
    let closest = null, distance = 28;
    for (const junction of junctions) {
      const d = Math.hypot(x - junction.x, z - junction.z);
      if (d <= distance) { closest = junction; distance = d; }
    }
    if (!closest) return null;
    return {
      id: closest.id, x: closest.x, z: closest.z,
      northSouth: closest.northSouth, eastWest: closest.eastWest,
      secondsLeft: closest.secondsLeft,
      northSouthSeconds: closest.northSouthSeconds, eastWestSeconds: closest.eastWestSeconds,
      stopOffset: closest.stopOffset, distance,
      northSouthStopDistance: Math.abs(z - closest.z) - closest.stopOffset,
      eastWestStopDistance: Math.abs(x - closest.x) - closest.stopOffset,
      inJunction: Math.abs(x - closest.x) < 9 && Math.abs(z - closest.z) < 9,
    };
  }

  const closures = district ? [] : [{
    id: 'roadworks-60-30', minX: 60 - CITY.roadHalf - 0.35, maxX: 60 + CITY.roadHalf + 0.35,
    minZ: 28.4, maxZ: 31.6, x: 60, z: 30, label: 'Roadworks · detour',
  }];
  function roadworks(closure) {
    const works = new THREE.Group();
    works.name = 'visible-road-closure'; works.position.set(closure.x, 0, closure.z); root.add(works);
    for (const side of [-1, 1]) {
      mesh('box', materials.housing, works, [0, 0.86, side * 0.61], [15, 0.76, 0.2]);
      for (let stripe = -7; stripe <= 7; stripe++) {
        mesh('box', stripe % 2 ? materials.yellow : materials.housing, works, [stripe, 0.86, side * 0.73], [0.78, 0.71, 0.035]);
      }
      for (const x of [-6.3, -2.1, 2.1, 6.3]) mesh('box', materials.metal, works, [x, 0.38, side * 0.61], [0.18, 0.76, 0.34]);
    }
    for (let x = -7.2; x <= 7.3; x += 2.4) for (const z of [-1.24, 1.24]) {
      mesh('box', materials.housing, works, [x, 0.06, z], [0.43, 0.1, 0.43]);
      mesh('cone', materials.orange, works, [x, 0.36, z], [0.19, 0.57, 0.19]);
      mesh('cylinder', materials.white, works, [x, 0.36, z], [0.10, 0.1, 0.10]);
    }
    const boardMap = labelTexture('ROAD CLOSED', 'DETOUR AT THE NEXT JUNCTION');
    const boardMat = mat('#eac257', { map: boardMap, roughness: 0.65 });
    const boardGeometry = new THREE.PlaneGeometry(4.2, 2.1);
    for (const side of [-1, 1]) {
      const board = new THREE.Mesh(boardGeometry, boardMat);
      board.position.set(0, 2.05, side * 0.24); board.rotation.y = side < 0 ? Math.PI : 0; works.add(board);
    }
    for (const x of [-1.65, 1.65]) mesh('cylinder', materials.metal, works, [x, 1.37, 0], [0.055, 2.7, 0.055]);
    return [-1.68, 1.68].map(x => mesh('sphere', materials.amber, works, [x, 3.22, 0], [0.12, 0.12, 0.12]));
  }
  const warningLights = closures.flatMap(roadworks);

  const observer = new THREE.Vector3(), commotion = new THREE.Vector3();
  const population = createStreetPopulation(root, {
    locations:locations.length ? locations : district?.locations ?? [],
    district, crowd, camera, scenery:[...scenery,...solidProps,...closures],
  });

  const weather = { name: 'Clear', rain: 0, grip: 1, visibility: 1 };
  const particleCount = 680, positions = new Float32Array(particleCount * 3);
  const hash = n => { const value = Math.sin(n * 127.1 + 17.7) * 43758.5453; return value - Math.floor(value); };
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = (hash(i * 3) - 0.5) * 44;
    positions[i * 3 + 1] = hash(i * 3 + 1) * 19;
    positions[i * 3 + 2] = (hash(i * 3 + 2) - 0.5) * 44;
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  let rainMap = null;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 64;
    const c = canvas.getContext('2d');
    if (c) {
      const gradient = c.createLinearGradient(0, 0, 0, 64);
      gradient.addColorStop(0, 'rgba(220,235,242,0)'); gradient.addColorStop(0.65, 'rgba(220,235,242,0.9)'); gradient.addColorStop(1, 'rgba(220,235,242,0)');
      c.strokeStyle = gradient; c.lineWidth = 2.4; c.beginPath(); c.moveTo(19, 2); c.lineTo(13, 62); c.stroke();
      rainMap = new THREE.CanvasTexture(canvas);
    }
  }
  const rainMaterial = new THREE.PointsMaterial({ color: '#d1e4e9', map: rainMap, size: 0.53, transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true });
  const rain = new THREE.Points(rainGeometry, rainMaterial); rain.name = 'local-rain'; rain.frustumCulled = false; rain.visible = false; root.add(rain);
  const puddleMaterial = mat('#547982', { transparent: true, opacity: 0, roughness: 0.23, metalness: 0.35, depthWrite: false });
  for (const [x, z, width, depth] of district ? [] : [[0, 38, 2.2, 0.65], [60, 10, 1.4, 0.9], [-60, 98, 1.9, 0.5], [120, -94, 1.7, 0.7]]) {
    mesh('circle', puddleMaterial, root, [x + 4.8, 0.043, z], [width, depth, 1], [-Math.PI / 2, 0, 0]);
  }
  function update(now = 0, dt = 0, { night = false, rider = null, witness = null, weatherTime = now } = {}) {
    const elapsed = Math.max(0, Number.isFinite(now) ? now : 0);
    const delta = THREE.MathUtils.clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    const object = rider?.group || rider;
    const point = object?.position || object;
    const hasView = Number.isFinite(point?.x) && Number.isFinite(point?.z);
    if (hasView && object.isObject3D) object.getWorldPosition(observer);
    else observer.set(Number.isFinite(point?.x) ? point.x : 0, 0, Number.isFinite(point?.z) ? point.z : 0);
    if (hasView) root.worldToLocal(observer);
    const hasClash = Number.isFinite(witness?.x) && Number.isFinite(witness?.z);
    if (hasClash) root.worldToLocal(commotion.set(witness.x, 0, witness.z));
    updateSignals(elapsed);
    warningLights.forEach(light => { light.material = Math.sin(elapsed * 4.2) > 0 ? materials.amber : materials.amberOff; });
    const phase = (Number.isFinite(weatherTime) ? weatherTime : elapsed) % 360;
    const targetRain = phase >= 180 && phase <= 210 ? Math.min(1, (phase - 180) / 5, (210 - phase) / 5) : 0;
    weather.rain = THREE.MathUtils.damp(weather.rain, targetRain, 2, delta);
    population.update(elapsed, hasView ? observer : null, hasClash ? commotion : null, delta, weather.rain);
    weather.name = weather.rain > 0.08 ? 'Light rain' : 'Clear';
    weather.grip = 1 - weather.rain * 0.17; weather.visibility = 1 - weather.rain * 0.24;
    rain.visible = weather.rain > 0.005; rainMaterial.opacity = weather.rain * (night ? 0.52 : 0.66);
    puddleMaterial.opacity = weather.rain * 0.22;
    rain.position.set(observer.x, 0, observer.z);
    if (rain.visible) {
      for (let i = 0; i < particleCount; i++) {
        const at = i * 3;
        positions[at] += delta * 1.35; positions[at + 1] -= delta * (10.5 + hash(i) * 4.5); positions[at + 2] += delta * 0.3;
        if (positions[at + 1] < 0.22) positions[at + 1] += 19;
        if (positions[at] > 22) positions[at] -= 44;
        if (positions[at + 2] > 22) positions[at + 2] -= 44;
      }
      rainGeometry.attributes.position.needsUpdate = true;
    }
  }
  function reset() {
    Object.assign(weather, { name: 'Clear', rain: 0, grip: 1, visibility: 1 });
    rain.visible = false; rainMaterial.opacity = 0; puddleMaterial.opacity = 0;
    population.reset();
    updateSignals(0);
  }
  reset();
  return { update, weather, closures, solidProps, signalAt, reset, populationStats:population.stats,setDetail:population.setDetail,
    setFight:population.setFight };
}
