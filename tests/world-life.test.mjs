import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CITY } from '../city3d.js';
import { createWorldLife } from '../world-life.js';
import { createOpenGameRuntime } from '../opengame-runtime/index.js';

// Node has no document: exercise the module's texture fallback with real Three objects.
function setup() {
  const scene = new THREE.Scene();
  return { scene, life: createWorldLife(scene, { locations: [], traffic: [] }) };
}

test('a roadside signal pole blocks a crossing scooter at ground level without blocking the road', () => {
  const {scene,life} = setup();
  assert.equal(life.solidProps.length,16);
  const runtime = createOpenGameRuntime(scene,{boxes:life.solidProps});
  const crossing = runtime.move({x:8,z:10.6},3,0,{radius:.42,height:1.75});
  assert.ok(crossing.blocked && crossing.x < 9.4-.42);
  assert.equal(runtime.move({x:6,z:8},0,6,{radius:.42,height:1.75}).blocked,false);
  runtime.dispose();
});

test('signals have safe clearance phases, direction countdowns, and a bounded query area', () => {
  const { life } = setup();
  const expected = [
    [0, 'green', 'red'], [17, 'amber', 'red'], [20, 'red', 'red'],
    [21, 'red', 'green'], [38, 'red', 'amber'], [41, 'red', 'red'], [42, 'green', 'red'],
  ];
  for (const [now, ns, ew] of expected) {
    life.update(now, 0);
    const signal = life.signalAt(0, 15);
    assert.equal(signal.northSouth, ns);
    assert.equal(signal.eastWest, ew);
    assert.ok(signal.northSouthSeconds > 0 && signal.eastWestSeconds > 0);
    assert.ok(signal.northSouthStopDistance > 0);
  }
  for (let now = 0; now < 84; now += 0.25) {
    life.update(now, 0);
    for (const point of [[0, 0], [0, -60], [0, 60], [60, 60]]) {
      const signal = life.signalAt(...point);
      assert.ok(!(signal.northSouth !== 'red' && signal.eastWest !== 'red'), 'conflicting directions must never both have right of way');
    }
  }
  assert.equal(life.signalAt(100, 100), null);
  assert.equal(life.signalAt(28.01, 0), null);
  assert.ok(life.signalAt(28, 0));
});

test('rain develops gradually, affects grip, fades away, and reset restores the shared state', () => {
  const { scene, life } = setup();
  const weather = life.weather;
  const snapshots = new Map();
  let previousRain = 0;
  for (let tick = 0; tick <= 4320; tick++) {
    const now = tick * 0.05;
    life.update(now, 0.05, { rider: { x: 8, z: -20 } });
    assert.ok(Math.abs(weather.rain - previousRain) < 0.011, 'rain must not flash on or off');
    assert.ok(weather.grip >= 0.83 && weather.grip <= 1);
    assert.ok(weather.visibility >= 0.76 && weather.visibility <= 1);
    previousRain = weather.rain;
    if ([180, 190, 205, 216].includes(now)) snapshots.set(now, { ...weather });
  }
  assert.equal(snapshots.get(180).rain, 0);
  assert.equal(snapshots.get(190).name, 'Light rain');
  assert.ok(snapshots.get(190).rain > 0.99);
  assert.ok(snapshots.get(205).grip < 0.84);
  assert.equal(snapshots.get(216).name, 'Clear');
  assert.ok(snapshots.get(216).rain < 0.00001);
  life.reset();
  assert.equal(life.weather, weather, 'consumers retain the same weather object after reset');
  assert.deepEqual(weather, { name: 'Clear', rain: 0, grip: 1, visibility: 1 });
  assert.equal(scene.getObjectByName('local-rain').visible, false);
});

test('rain follows state coordinates, a group, and a rider wrapper without moving traffic', () => {
  const traffic = [{ mesh: new THREE.Group(), phase: 0.37 }];
  traffic[0].mesh.position.set(11, 0, 7);
  const scene = new THREE.Scene();
  const life = createWorldLife(scene, { traffic });
  const group = new THREE.Group(); group.position.set(-35, 0, 72);
  for (const [rider, expected] of [
    [{ x: 7, z: 12 }, [7, 0, 12]], [group, [-35, 0, 72]], [{ group }, [-35, 0, 72]],
  ]) {
    life.update(195, 0.05, { rider, night: true });
    const rain = scene.getObjectByName('local-rain');
    assert.equal(rain.visible, true);
    assert.deepEqual(rain.position.toArray(), expected);
  }
  assert.equal(traffic[0].phase, 0.37);
  assert.deepEqual(traffic[0].mesh.position.toArray(), [11, 0, 7]);
});

test('the closure has visible roadworks, spans the road, and stays away from the opening restaurant', () => {
  const { scene, life } = setup();
  const closure = life.closures[0];
  assert.ok(closure.minX < 60 - CITY.roadHalf && closure.maxX > 60 + CITY.roadHalf);
  assert.ok(closure.minZ < 30 && closure.maxZ > 30);
  assert.ok(closure.maxX - closure.minX < 18, 'sidewalks and neighboring streets remain available');
  const works = scene.getObjectByName('visible-road-closure');
  assert.ok(works && works.children.length > 10);
  assert.deepEqual(works.position.toArray(), [closure.x, 0, closure.z]);
  assert.ok(11.53 < closure.minX);
  const closures = life.closures;
  life.reset();
  assert.equal(life.closures, closures);
});

test('ordinary pedestrians change detail once per distance band and keep walking in both representations', () => {
  const { scene, life } = setup();
  const street = scene.getObjectByName('street-life'), walker = scene.getObjectByName('pedestrian-0');
  const proxy = walker.children[0];
  assert.equal(scene.getObjectByName('walking-civilian'), undefined);
  // Use different parent transforms so comparing the rider's and walker's local coordinates would fail.
  street.position.set(105, 0, -37);
  street.rotation.y = Math.PI / 3;
  const vehicle = new THREE.Group(), rider = new THREE.Group();
  vehicle.position.set(-80, 0, 40);
  vehicle.add(rider); scene.add(vehicle);
  function observe(offset, now) {
    const position = new THREE.Vector3(walker.position.x + offset, 0, walker.position.z);
    rider.position.copy(vehicle.worldToLocal(street.localToWorld(position)));
    life.update(now, .05, { rider: { group: rider } });
  }
  function pose(model) {
    const transforms = [];
    model.traverse(part => transforms.push(...part.position.toArray(), ...part.quaternion.toArray()));
    return transforms;
  }
  observe(1, 0);
  const detail = walker.getObjectByName('walking-civilian');
  assert.ok(detail);
  assert.equal(proxy.parent, null, 'the distant body must not cast a second shadow');
  const firstPose = pose(detail);
  observe(1, .7);
  assert.notDeepEqual(pose(detail), firstPose);
  observe(29, .7);
  assert.equal(walker.children[0], detail);
  observe(40, .7);
  assert.equal(detail.parent, null);
  assert.equal(walker.children[0], proxy);
  const firstProxyPose = pose(proxy);
  observe(29, 1.4);
  assert.equal(walker.children[0], proxy);
  assert.notDeepEqual(pose(proxy), firstProxyPose);
  observe(1, 1.4);
  assert.equal(walker.children[0], detail, 'returning to the same person reuses their original rig');
  life.reset();
  assert.equal(walker.children[0], proxy);
  assert.equal(detail.parent, null);
  assert.equal(walker.position.z, 17.5);
});

test('a nearby pedestrian turns to watch a scuffle and resumes from the same spot', () => {
  const { scene, life } = setup();
  const near = scene.getObjectByName('pedestrian-0'), far = scene.getObjectByName('pedestrian-9');
  const witness = { x: 7, z: 17 };
  life.update(1, .05, { witness });
  const stop = near.position.clone(), distantStart = far.position.clone();
  for (let i = 1; i <= 40; i++) life.update(1 + i * .1, .1, { witness });
  assert.ok(near.position.equals(stop));
  assert.ok(far.position.distanceTo(distantStart) > 2);
  const facing = new THREE.Vector3(0, 0, -1).applyQuaternion(near.quaternion);
  const direction = new THREE.Vector3(witness.x - stop.x, 0, witness.z - stop.z).normalize();
  assert.ok(facing.dot(direction) > .99);
  life.update(5.1, .1);
  assert.ok(near.position.equals(stop), 'the path clock does not catch up by teleporting');
  life.update(6.1, .1);
  assert.ok(near.position.distanceTo(stop) > .6 && near.position.distanceTo(stop) < .7);
  life.reset();
  assert.equal(near.position.z, 17.5);
});
