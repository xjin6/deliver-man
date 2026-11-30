import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCrowd } from '../crowd-collision.js';
import { createWorldLife } from '../world-life.js';
import { createEncounterWorld } from '../encounter-world.js';
import { createRealDistrict } from '../real-maps/district.js';
import { selectionFromHash } from '../real-maps/catalog.js';

test('a fast scooter stops before either wheel runs through a pedestrian, in either direction', () => {
  for (const sign of [-1, 1]) {
    const crowd = createCrowd(),
      person = { x: 0, z: 0 };
    crowd.set('walker', person);
    const bike = { kind: 'bike', heading: 0, slide: false };
    const start = { x: 0, z: sign * 7 },
      result = crowd.resolve('player', start, 0, -sign * 14, bike);
    assert.equal(result.hitId, 'walker');
    assert.ok(sign * result.z > 1.349 && sign * result.z < 1.36);
    assert.ok(crowd.canPlace('player', result, bike));
    const retreat = crowd.resolve('player', result, 0, sign * 1.1, bike);
    assert.equal(retreat.blocked, false);
    assert.ok(Math.abs(retreat.z - result.z) > 1);
  }
});

test('two fast walkers crossing between clear frame endpoints reserve their swept paths', () => {
  const c = createCrowd(),
    origin = { x: 0, z: 0 };
  c.set('player', origin);
  c.set('crossing', { x: -1, z: 1 });
  c.beginFrame();
  c.set('crossing', { x: 1, z: 1 });
  const step = c.resolve('player', origin, 0, 2, { slide: false });
  assert.equal(step.hitId, 'crossing');
  assert.ok(step.z > 0 && step.z < 0.36);
  c.beginFrame();
  const departed = c.resolve('player', step, 0, 1.4);
  assert.equal(departed.blocked, false, 'the crossing path expires after that frame');
});

test('a pedestrian cannot pass through the side of a long vehicle far from its centre', () => {
  const c = createCrowd();
  c.set('bus', { x: 0, z: 0, heading: Math.PI / 2 }, { kind: 'vehicle', radius: 1.04, halfSegment: 4.7 });
  const moved = c.resolve('player', { x: 4.1, z: -5 }, 0, 12);
  assert.equal(moved.hitId, 'bus');
  assert.ok(moved.z < -1.35);
});

test('an in-place vehicle turn cannot sweep through a person between two clear endpoint orientations', () => {
  const c = createCrowd(),
    pos = { x: 0, z: 0 },
    bus = { kind: 'vehicle', radius: 0.85, halfSegment: 4.5 };
  c.set('walker', { x: 2.6, z: 2.6 });
  assert.ok(c.canPlace('bus', pos, { ...bus, heading: 0 }));
  assert.ok(c.canPlace('bus', pos, { ...bus, heading: Math.PI / 2 }));
  const angle = c.limitTurn('bus', pos, 0, Math.PI / 2, bus);
  assert.ok(angle > 0 && angle < Math.PI / 4);
  assert.ok(c.canPlace('bus', pos, { ...bus, heading: angle }));
});

test('tangent motion slides, overlapped spawns separate to an unblocked side', () => {
  const c = createCrowd();
  c.set('shopkeeper', { x: 0, z: 0 });
  const slide = c.resolve('player', { x: -2, z: 0.56 }, 3, 0);
  assert.ok(slide.blocked && slide.x > 0 && slide.z > 0.64);
  c.setWorldClear((a, b) => b.x >= 0);
  const separated = c.resolve('player', { x: 0, z: 0 }, 0, 0);
  assert.ok(separated.x >= 0 && Math.hypot(separated.x, separated.z) >= 0.64);
  assert.ok(c.canPlace('player', separated));
});

test('the opening street walker visibly goes around a stationary player and resumes the same lane', () => {
  const c = createCrowd(),
    scene = new THREE.Scene(),
    life = createWorldLife(scene, { crowd: c });
  const walker = scene.getObjectByName('pedestrian-0'),
    player = { x: 9.6, z: 20 };
  c.setPlayer(player, true, null);
  let minimum = Infinity,
    detour = 0;
  for (let i = 0; i < 600; i++) {
    life.update(i / 60, 1 / 60);
    const p = walker.position;
    minimum = Math.min(minimum, Math.hypot(p.x - player.x, p.z - player.z));
    detour = Math.max(detour, Math.abs(p.x - player.x));
  }
  assert.ok(minimum >= 0.64 - 1e-5, 'two torsos should never occupy the same space');
  assert.ok(
    detour > 0.63 && walker.position.z > 21.5,
    'walk around the player instead of stacking or stopping permanently',
  );
});

test('five real map variants keep the mobile courier working with pedestrians and parked scooters physically present', () => {
  for (const region of [
    'beijing',
    'beijing&buildings=cmab',
    'beijing&buildings=globfp',
    'shanghai',
    'guangzhou',
  ]) {
    const scene = new THREE.Scene(),
      c = createCrowd(),
      district = createRealDistrict(scene, selectionFromHash('#city=' + region).data);
    const life = createWorldLife(scene, { crowd: c, district });
    const street = createEncounterWorld(scene, {
      crowd: c,
      district,
      locations: district.locations,
      colliders: district.colliders,
    });
    const rider = street.get('rider-loop'),
      observer = { x: 900, z: 900 };
    let collected = false,
      departed = false;
    for (let i = 0; i < 950; i++) {
      c.beginFrame();
      life.update(i * 0.09, 0.09);
      street.update(i * 0.09, 0.09, observer);
      if (i % 15 === 0)
        for (const p of c.snapshot()) assert.ok(c.canPlace(p.id, p, p), region + ': overlap at ' + p.id);
      collected ||= Boolean(rider.carrying);
      if (collected && rider.mounted) {
        departed = true;
        break;
      }
    }
    assert.ok(departed, region + ': rider must reach the pickup and remount while other bodies are present');
  }
});
