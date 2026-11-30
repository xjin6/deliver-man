import * as THREE from 'three';
import { CITY } from './city3d.js';
import { createCharacter } from './character-model.js';

/** Decorative street life and queryable signals; existing city traffic is untouched. */
export function createWorldLife(scene, { locations = [], traffic = [], district = null, crowd = null } = {}) {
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
    skin: mat('#d9af88'),
    shoes: mat('#273b42'),
    trousers: mat('#43515a'),
    clothes: ['#9b765f', '#718f82', '#c8a26e', '#658492', '#bb8173'].map(color => mat(color)),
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

  const walkers = [];
  const observer = new THREE.Vector3();
  const commotion = new THREE.Vector3();
  const walkLanes = district ? district.walkerPaths.map(({ a, b }) => {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: (a.x+b.x)/2, z: (a.z+b.z)/2, dx: (b.x-a.x)/length, dz: (b.z-a.z)/length, length, count: 1 };
  }).filter(lane => lane.length > .1) : [
    { x: 9.6, z: 24, axis: 'z', length: 13, count: 2 },
    { x: -9.6, z: -34, axis: 'z', length: 18, count: 2 },
    { x: -50.4, z: 82, axis: 'z', length: 12, count: 2 },
    { x: 83, z: 69.6, axis: 'x', length: 16, count: 2 },
    { x: 129.6, z: -91, axis: 'z', length: 15, count: 2 },
  ].map(lane => ({ ...lane, dx: lane.axis === 'x' ? 1 : 0, dz: lane.axis === 'z' ? 1 : 0 }));
  for (const lane of walkLanes) for (let index = 0; index < lane.count; index++) {
    const seed = walkers.length;
    const group = new THREE.Group();
    group.name = 'pedestrian-' + seed;
    root.add(group);
    const proxy = new THREE.Group();
    proxy.name = 'walking-silhouette';
    group.add(proxy);
    mesh('sphere', materials.skin, proxy, [0, 1.57, 0], [0.115, 0.14, 0.115]);
    mesh('box', materials.clothes[seed % materials.clothes.length], proxy, [0, 1.12, 0], [0.31, 0.52, 0.22]);
    const legs = [], arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group(); leg.position.set(side * 0.088, 0.86, 0); proxy.add(leg);
      mesh('cylinder', materials.trousers, leg, [0, -0.31, 0], [0.063, 0.63, 0.063]);
      mesh('box', materials.shoes, leg, [0, -0.66, -0.035], [0.13, 0.1, 0.23]); legs.push(leg);
      const arm = new THREE.Group(); arm.position.set(side * 0.2, 1.36, 0); proxy.add(arm);
      mesh('cylinder', materials.clothes[seed % materials.clothes.length], arm, [0, -0.23, 0], [0.047, 0.44, 0.047]);
      mesh('sphere', materials.skin, arm, [0, -0.48, 0], [0.047, 0.062, 0.045]); arms.push(arm);
    }
    walkers.push({
      group, proxy, detail: null, seed, legs, arms, lane, phase: index * 0.41 + seed * 0.067,
      speed: 0.65 + seed % 3 * 0.09, side: index * (crowd ? .58 : .46), watchingSince: null, stoppedSeconds: 0,
      placed:false, outbound:true, travelled:0,
    });
  }
  function updateWalkers(now, position = null, witness = null, dt = 0) {
    for (const walker of walkers) {
      const { lane, group } = walker;
      const walkTime = (walker.watchingSince ?? now) - walker.stoppedSeconds;
      const cycle = (walkTime * walker.speed / (lane.length * 2) + walker.phase) % 1;
      const forward = cycle < 0.5;
      const offset = ((forward ? cycle * 2 : 2 - cycle * 2) - 0.5) * lane.length;
      const x = lane.x + lane.dx * offset + lane.dz * walker.side;
      const z = lane.z + lane.dz * offset + lane.dx * walker.side;
      const oldX=group.position.x,oldZ=group.position.z;
      if (!crowd) group.position.set(x, district ? district.groundHeight(x,z) : .17, z);
      else if (!walker.placed) {
        const start=crowd.resolve(group.name,{x,z},0,0);
        group.position.set(start.x,district ? district.groundHeight(start.x,start.z) : .17,start.z);
        walker.outbound=forward;walker.placed=true;
      }
      let yaw = Math.atan2(forward ? -lane.dx : lane.dx, forward ? -lane.dz : lane.dz);
      const watchRadius = walker.watchingSince === null ? 8 : 10;
      const seesClash = witness && group.position.distanceToSquared(witness) < watchRadius * watchRadius
        && (!district || district.clearSegment(group.position, witness, 0));
      if (crowd && dt>0) {
        const position=group.position;
        const yielding=crowd.giveWay(group.name,position,dt*1.35);
        const end=walker.outbound ? .5 : -.5;
        const target={ x:lane.x+lane.dx*end*lane.length+lane.dz*walker.side,
          z:lane.z+lane.dz*end*lane.length+lane.dx*walker.side };
        let next=yielding;
        if (!next && !seesClash) {
          if (Math.hypot(target.x-position.x,target.z-position.z)<.06) walker.outbound=!walker.outbound;
          else next=crowd.stepToward(group.name,position,target,dt*walker.speed);
        }
        if(next) {
          const dx=next.x-position.x,dz=next.z-position.z;
          if(Math.hypot(dx,dz)>.001)yaw=Math.atan2(-dx,-dz);
          else yaw=group.rotation.y;
          position.set(next.x,district?district.groundHeight(next.x,next.z):.17,next.z);
        } else yaw=group.rotation.y;
      }
      const step=dt>0?Math.hypot(group.position.x-oldX,group.position.z-oldZ):0;
      const speed=dt>0?Math.min(2,step/dt):0;
      walker.travelled+=step;
      crowd?.set(group.name,group.position,{speed,heading:yaw});
      if (seesClash) {
        walker.watchingSince ??= now;
        yaw = Math.atan2(group.position.x - witness.x, group.position.z - witness.z);
      } else if (walker.watchingSince !== null) {
        walker.stoppedSeconds += now - walker.watchingSince;
        walker.watchingSince = null;
      }
      const turn = Math.atan2(Math.sin(yaw - group.rotation.y), Math.cos(yaw - group.rotation.y));
      group.rotation.y += turn * (dt ? 1 - Math.exp(-dt * 10) : 1);
      const hadDetail = walker.proxy.parent !== group;
      const radius = hadDetail ? 33 : 26;
      const near = position && group.position.distanceToSquared(position) < radius * radius;
      if (near) {
        if (!hadDetail) {
          walker.detail ??= createCharacter({ role: 'civilian', variant: walker.seed });
          walker.detail.group.name = 'walking-civilian';
          group.remove(walker.proxy);
          group.add(walker.detail.group);
        }
        const motion=seesClash && now-walker.watchingSince<.85 ? 'recoil' : speed>.08?'walk':'idle';
        walker.detail.update(now + walker.phase * 3,{motion,intensity:motion==='walk'?.82:.55,speed,distanceMoved:step,dt});
        continue;
      }
      if (hadDetail) {
        // Keep the rig for the return trip, outside the render and shadow traversals.
        group.remove(walker.detail.group);
        group.add(walker.proxy);
      }
      const gait = seesClash ? 0 : Math.sin((crowd ? walker.travelled : walkTime * walker.speed) * 9 + walker.phase * 20) * 0.35;
      walker.legs[0].rotation.x = gait; walker.legs[1].rotation.x = -gait;
      walker.arms[0].rotation.x = -gait * 0.7; walker.arms[1].rotation.x = gait * 0.7;
    }
  }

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
  function update(now = 0, dt = 0, { night = false, rider = null, witness = null } = {}) {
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
    updateSignals(elapsed); updateWalkers(elapsed, hasView ? observer : null, hasClash ? commotion : null, delta);
    warningLights.forEach(light => { light.material = Math.sin(elapsed * 4.2) > 0 ? materials.amber : materials.amberOff; });
    const phase = elapsed % 360;
    const targetRain = phase >= 180 && phase <= 210 ? Math.min(1, (phase - 180) / 5, (210 - phase) / 5) : 0;
    weather.rain = THREE.MathUtils.damp(weather.rain, targetRain, 2, delta);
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
    for (const walker of walkers) {
      walker.watchingSince = null;
      walker.stoppedSeconds = 0;
      walker.placed=false;walker.travelled=0;
      crowd?.remove(walker.group.name);
    }
    updateSignals(0); updateWalkers(0);
  }
  reset();
  return { update, weather, closures, solidProps, signalAt, reset };
}
