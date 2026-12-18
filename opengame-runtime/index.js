import * as THREE from 'three';
import { CollisionProbe } from './vendor/CollisionProbe.js';
import { FeedbackController } from './vendor/GameFeel.js';
import { createVfxDirector, VfxPreset } from './vendor/VfxKit.js';

const CELL_SIZE = 16;
const CAMERA_RADIUS = 0.13;
const cell = value => Math.floor(value / CELL_SIZE);

// Keep the triangle solver local. A long wall belongs to each cell it crosses,
// so the broad phase covers the whole displacement, even on a slow frame.
function collisionGrid(targets) {
  const cells = new Map();
  for (const target of new Set(targets)) {
    const bounds = new THREE.Box3().setFromObject(target);
    if (bounds.isEmpty()) continue;
    for (let x = cell(bounds.min.x); x <= cell(bounds.max.x); x++) {
      for (let z = cell(bounds.min.z); z <= cell(bounds.max.z); z++) {
        const key = x + ',' + z;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(target);
      }
    }
  }
  const found = new Set();
  return (from, to, radius) => {
    found.clear();
    const left = cell(Math.min(from.x, to.x) - radius), right = cell(Math.max(from.x, to.x) + radius);
    const near = cell(Math.min(from.z, to.z) - radius), far = cell(Math.max(from.z, to.z) + radius);
    for (let x = left; x <= right; x++) {
      for (let z = near; z <= far; z++) {
        const entries = cells.get(x + ',' + z);
        if (entries) for (const entry of entries) found.add(entry);
      }
    }
    return Array.from(found);
  };
}

function boxProxy(box, geometry, material) {
  const width = box.maxX - box.minX, depth = box.maxZ - box.minZ;
  const height = box.height ?? 2.2;
  if (!(width > 0 && depth > 0 && height > 0)) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'street-obstacle';
  mesh.position.set(box.minX + width / 2, (box.minY ?? 0) + height / 2, box.minZ + depth / 2);
  mesh.scale.set(width, height, depth);
  mesh.updateMatrixWorld();
  return mesh;
}

const effects = {
  dust: {
    ...VfxPreset.FOOT_DUST, maxParticles: 42, size: [0.09, 0.17],
    lifetime: [0.24, 0.48], opacityOverLife: [0.33, 0],
  },
  spray: {
    maxParticles: 72, size: [0.025, 0.055], lifetime: [0.14, 0.36],
    sizeOverLife: [0.9, 0.22], opacityOverLife: [0.65, 0.03],
    speed: [1.1, 3.4], gravity: [0, -9.8, 0], drag: 1.1,
    colorStart: ['#c5e1e9', '#a5c9d6'], colorEnd: ['#7398a5'],
    stretchBySpeed: { factor: 0.14, maxStretch: 2.6 }, blending: 'normal',
  },
  grit: {
    ...VfxPreset.IMPACT_DUST, maxParticles: 38, size: [0.10, 0.22],
    lifetime: [0.24, 0.58], opacityOverLife: [0.48, 0],
  },
};

/** Per-world presentation and movement using the three upstream runtime modules.
 * The scene's static targets are read-only. box proxies are owned by this adapter.
 * The player owns speed, steering, the street boundary and encounters.
 */
export function createOpenGameRuntime(scene, { targets = [], boxes = [], physics = null, effectsLayer = 0 } = {}) {
  const boxGeometry = new THREE.BoxGeometry(), boxMaterial = new THREE.MeshBasicMaterial();
  const proxies = boxes.map(box => boxProxy(box, boxGeometry, boxMaterial)).filter(Boolean);
  const solids = [...targets, ...proxies];
  const candidates = collisionGrid(solids);
  const collision = new CollisionProbe();
  const feel = new FeedbackController();
  const vfx = createVfxDirector({ root: 'street-effects', presets: effects });
  vfx.container.traverse(node => node.layers.set(effectsLayer));
  scene.add(vfx.container);
  const feet = new THREE.Vector3(), end = new THREE.Vector3(), displacement = new THREE.Vector3();
  const previousCameraOffset = new THREE.Vector3();
  let previousFovKick = 0, affectedCamera = null;
  let previousSpeed = 0, wheelDistance = 0, paused = false, impactCooldown = 0;
  let probes = 0, blockedMoves = 0, maxCandidates = 0;

  function nearby(from, to, radius) {
    const list = candidates(from, to, radius);
    maxCandidates = Math.max(maxCandidates, list.length);
    return list;
  }

  function move(state, dx, dz, { radius = 0.31, height = 1.75 } = {}) {
    if (dx === 0 && dz === 0) return { x: state.x, z: state.z, blocked: false };
    if (physics) return physics.queryPath(state,{x:state.x+dx,z:state.z+dz},radius,height);
    feet.set(state.x, state.y ?? 0, state.z);
    displacement.set(dx, 0, dz);
    end.copy(feet).add(displacement);
    const local = nearby(feet, end, radius);
    probes++;
    if (!local.length) return { x: end.x, z: end.z, blocked: false };
    const result = collision.resolveMove(feet, displacement, { targets: local, radius, height });
    if (result.blocked) blockedMoves++;
    return { x: state.x + result.move.x, z: state.z + result.move.z, blocked: result.blocked };
  }

  // The lens has a width. Sweeping it prevents a near wall clipping the sides
  // of the frame where a centre-line ray would already have cleared the wall.
  function clipCamera(origin, desired) {
    if (origin.distanceToSquared(desired) < 0.00001) return desired;
    if (physics) return physics.queryCamera(origin,desired,CAMERA_RADIUS);
    const local = nearby(origin, desired, CAMERA_RADIUS);
    if (!local.length) return desired;
    const hit = collision.sweepSphere(origin, desired, { radius: CAMERA_RADIUS, targets: local, blockingOnly: true });
    if (hit.hit) desired.copy(hit.centre);
    return desired;
  }

  function impact(kind, player, {level=0.55, point=null}={}) {
    if (paused || !player || (kind !== 'clash' && kind !== 'scrape')) return;
    if (kind === 'scrape' && impactCooldown > 0) return;
    const push = kind === 'clash';
    const heading = player.heading ?? 0;
    const reach = push ? 0.3 : 0.59;
    const floor = physics?.floorAt(player.x,player.z) ?? player.y ?? 0;
    const position = point ? [point.x,point.y,point.z] :
      [player.x - Math.sin(heading)*reach,floor+.13,player.z-Math.cos(heading)*reach];
    vfx.play('grit',{position,direction:[0,1,0],spread:.9,count:push ? 8 : Math.ceil(2+level*9)});
    feel.trigger({strength:push ? .072 : .012+.076*level,duration:push ? .19 : .09+.13*level,
      fovKick:push ? .74 : level*1.42});
    if (!push) impactCooldown=.16;
  }

  function tick(dt, { player, camera, mounted = false, rain = 0 } = {}) {
    if (paused) return feel.update(0);
    const delta = Math.min(0.1, Math.max(0, dt));
    const speed = mounted && player ? Math.abs(player.speed || 0) : 0;
    const wet = rain > 0.04;
    const braking = !wet && speed > 2 && previousSpeed - speed > delta * 8;
    const turning = !wet && speed > 6 && Math.abs(player?.steer || 0) > 0.28;
    if (speed > 1.5 && (wet || braking || turning)) {
      const interval = wet ? 0.73 : 1.1;
      wheelDistance += speed * delta;
      if (wheelDistance >= interval) {
        const heading = player.heading ?? 0, x = Math.sin(heading), z = Math.cos(heading);
        const bursts = Math.min(3, Math.floor(wheelDistance / interval));
        wheelDistance %= interval;
        vfx.play(wet ? 'spray' : 'dust', {
          position: [player.x + x * 0.66, (physics?.floorAt(player.x,player.z) ?? player.y ?? 0) + 0.09, player.z + z * 0.66],
          direction: [x * 0.55, 0.7, z * 0.55], spread: 0.62, count: bursts * (wet ? 5 : 2),
        });
      }
    } else wheelDistance = 0;
    previousSpeed = speed;
    impactCooldown = Math.max(0, impactCooldown - delta);
    vfx.update(delta, camera);
    return feel.update(delta);
  }

  function beforeCamera(camera) {
    if (camera !== affectedCamera) return;
    camera.position.sub(previousCameraOffset);
    camera.fov -= previousFovKick;
    if (previousFovKick) camera.updateProjectionMatrix();
    previousCameraOffset.set(0, 0, 0); previousFovKick = 0; affectedCamera = null;
  }
  function afterCamera(camera, pulse) {
    if (!pulse || paused || (!pulse.fovKick && pulse.offset.lengthSq() === 0)) return;
    previousCameraOffset.copy(pulse.offset).applyQuaternion(camera.quaternion);
    camera.position.add(previousCameraOffset);
    previousFovKick = pulse.fovKick;
    camera.fov += previousFovKick;
    if (previousFovKick) camera.updateProjectionMatrix();
    affectedCamera = camera;
  }
  function setPaused(value) {
    paused = Boolean(value); feel.setSuspended(paused);
    if (affectedCamera) beforeCamera(affectedCamera);
  }
  function reset() {
    setPaused(false); feel.clear(); wheelDistance = 0; previousSpeed = 0; impactCooldown = 0;
    for (const system of vfx.systems.values()) system.clear();
    vfx.playCounts.clear(); probes = 0; blockedMoves = 0; maxCandidates = 0;
  }
  function stats() {
    const state = vfx.getState();
    const solidsStats = physics?.stats() ?? {staticTargets:solids.length,probes,blockedMoves,maxCandidates};
    return { ...solidsStats, activeParticles:state.activeParticles, effects:state.plays };
  }
  function dispose() {
    if (affectedCamera) beforeCamera(affectedCamera);
    feel.dispose(); scene.remove(vfx.container); vfx.dispose(); boxGeometry.dispose(); boxMaterial.dispose();
  }
  return { move, clipCamera, impact, tick, beforeCamera, afterCamera, setPaused, reset, stats, dispose };
}
