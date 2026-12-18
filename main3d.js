import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { CITY, createCity } from './city3d.js';
import { createScooterFleet } from './street-action/scooters.js';
import { createStreetAction } from './street-action/controls.js';
import { createStreetPlay } from './street-play.js';
import { createEncounterWorld } from './encounter-world.js';
import { createDispatch } from './dispatch.js';
import { createPhone } from './phone.js';
import { createVoices } from './speech/voices.js';
import { createWorldLife } from './world-life.js';
import { createWaterfront } from './waterfront.js';
import { createAtmosphere } from './render-quality.js';
import { createOpenGameRuntime } from './opengame-runtime/index.js';
import { selectionFromHash } from './real-maps/catalog.js';
import { setupDistrictMenu } from './real-maps/menu.js';
import { createRealDistrict } from './real-maps/district.js';
import { districtBase, mapProjection } from './real-maps/cartography.js';
import { localMenu } from './real-maps/orders.js';
import knownLandmarks from './real-maps/data/landmarks.json' with { type: 'json' };
import { createShiftRecord } from './real-maps/shift-record.js';
import { createCrowd } from './crowd-collision.js';
import { createPlayerMovement, keepLensOutsidePeople } from './player-movement.js';
import { createTrafficClearance } from './traffic-clearance.js';
import { createPhysicsWorld, PHYSICS_DT } from './physics/world.js';
import { createStreetProps } from './physics/props.js';
import { createSimulationClock } from './physics/clock.js';
import { createDriving } from './physics/driving.js';
import { createContactFeedback } from './physics/feedback.js';
import { createTyreTracks } from './physics/tyre-tracks.js';
import { createIncidents } from './physics/incidents.js';
import { createTour } from './interiors/tour.js';
import { installStreetLens } from './street-lens.js';
import { createCockpit } from './street-cockpit.js';
import { appearanceStore } from './cast.js';
import { createFittingRoom } from './fitting-room.js';
import { createCharacter } from './character-model.js';
import { createMotionView, createMovingParts, createFollowRig, createSunTracker, createFrameBudget } from './motion-view.js';

const $ = id => document.getElementById(id);
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const keys = new Set();
const touches = new Map();
const tmp = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const desiredCamera = new THREE.Vector3();
const ray = new THREE.Ray();
const region = selectionFromHash(location.hash);
const shiftRecord = createShiftRecord(region.id);
const realMap = Boolean(region.data);
let runtime, physics, streetProps, driving, feedback, tyreTracks, incidents;
let tour, renderPass, streetLens, cockpit, firstPerson=false, hiddenAvatar=null;
const english=true;
const simulation = createSimulationClock(PHYSICS_DT);
const motion=createMotionView(), follow=createFollowRig(), frameBudget=createFrameBudget();
const trafficPoses=createMovingParts(), bikePoses=createMovingParts();
let trackSun, bloom, steady=true;
const originPoint=new THREE.Vector3();
const crowd = createCrowd();
let movement, trafficGuard;
let scooters, action, cars, fight;
let staticObstacles = [];
let sightBoxes;
let renderer, composer, scene, camera, city, rider, sun, ambient, marker, dispatch, phone, life, waterfront, atmosphere, aoPass;
let markerSprite, routeLine, state, places, cameraAngle = 0, cameraPitch = 0;
let street, streetPlay, walkViewHeading = 0, wasOnFoot = false, wasTalking = false;
let cameraZoom = 1, antiAlias;
let orbit = 0, pointer = null, night = false, lastFrame = performance.now(), lastUI = 0;
let audioOn = false, audioContext, motor, motorGain, windGain, voices;
let toastUntil = 0, path = [], routeTimer = 0, dayClock = 0, targetSignature = '', weatherName = '';
const mctx = $('minimap').getContext('2d');
const navigationRoads = [...new Set([CITY.min + 3, -193, ...CITY.roads, -143, -87, -31, 25, 81, 137, 193, CITY.max - 3])].sort((a, b) => a - b);
let navigationGraph;
let visualQuality = innerWidth >= 1000;
let ultra=false;
try {
  const quality=localStorage.getItem('courier.quality');
  if (['ultra','high','smooth'].includes(quality)) {
    ultra=quality==='ultra';visualQuality=quality!=='smooth';
  }
} catch { /* Quality remains available for this session. */ }
function graphicsName(){
  return ultra?'ultra':visualQuality?'high':'smooth';
}
function labelQuality() {
  $('quality-button').textContent=english?
    'Graphics · '+(ultra?'Ultra':visualQuality?'High':'Smooth'):
    '画质 · '+(ultra?'极致':visualQuality?'精细':'流畅');
}
let perf = { frames: 0, seconds: 0, fps: 60 };
const mapLandmarks = [];
const dayFog = new THREE.Color('#bbcbd1'), rainFog = new THREE.Color('#879caa');
const skipOcclusionLayer = 3;
const looks=appearanceStore(()=>window.localStorage);
let fitting,returnToRide=false;

async function boot() {
  setupDistrictMenu(region);
  const embedded = $('embedded-textures');
  if (embedded) {
    const textures = JSON.parse(embedded.textContent);
    THREE.DefaultLoadingManager.setURLModifier(url => textures[url] ?? url);
    embedded.remove();
  }
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#b9d0da');
  scene.fog = new THREE.FogExp2('#bbcbd1', 0.0022);
  camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.085, 1100);
  renderer = new THREE.WebGLRenderer({ canvas: $('world'), antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false;

  ambient = new THREE.HemisphereLight('#bfdfeb', '#95735d', 1.15);
  scene.add(ambient);
  sun = new THREE.DirectionalLight('#ffd4ad', 3.0);
  sun.position.set(-75, 105, 45); sun.castShadow = true;
  sun.shadow.mapSize.set(innerWidth < 760 ? 1024 : 2048, innerWidth < 760 ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 260 });
  sun.shadow.bias = -0.000074; sun.shadow.normalBias = 0.026;
  scene.add(sun, sun.target);
  trackSun=createSunTracker(sun);

  atmosphere = createAtmosphere(scene, renderer);
  city = realMap ? createRealDistrict(scene, region.data) : createCity(scene);
  waterfront = realMap ? null : createWaterfront(scene);
  mapLandmarks.push(...(waterfront?.landmarks ?? []).map((point, i) => ({ ...point, id: point.id || 'landmark-' + i, type: 'landmark', label: point.name })));
  if (realMap) {
    mapLandmarks.push(...city.landmarks,...knownLandmarks[region.id].map(p => ({...p,type:'landmark',realLandmark:true})));
  }
  places = Object.fromEntries(city.locations.map(place => [place.id, place]));
  const district = realMap ? city : null;
  camera.layers.enable(skipOcclusionLayer);
  {
    scene.traverse(object => {
      if (object.isInstancedMesh && object.material?.alphaTest > 0) object.layers.set(skipOcclusionLayer);
    });
    sun.shadow.camera.layers.enable(skipOcclusionLayer);
  }
  const surroundings = [...city.colliders, ...(waterfront?.colliders ?? [])];
  life = createWorldLife(scene, { locations: city.locations, traffic: city.traffic, district, crowd, camera, scenery:surroundings });
  const scenery = [...surroundings, ...life.closures,...(life.solidProps ?? [])];
  scooters=createScooterFleet({scene,crowd,profile:looks.current});
  street = createEncounterWorld(scene, { locations: city.locations, colliders: scenery, district, crowd,parkScooter:scooters.parkScooter,
    extraClear: (a,b,radius) => !incidents || incidents.clearSegment(a,b,radius) });
  staticObstacles = [...scenery,...street.colliders];
  physics = await createPhysicsWorld({
    city, boxes: staticObstacles,
    sensors: city.locations.map(({id,x,z}) => ({id,x,z,radius:6.2})),
  });
  if (realMap) city.groundHeight = (x,z) => physics.floorAt(x,z)+.008;
  runtime = createOpenGameRuntime(scene, { physics, effectsLayer:skipOcclusionLayer });
  movement = createPlayerMovement(runtime,crowd,freeAt,physics.clearOfProps);
  driving = createDriving({
    movement, life, street, lineClear, groundAt:physics.floorAt,
    roadDistance: p => realMap ? city.nearestRoad(p).distance :
      Math.min(Math.abs(p.x-nearbyRoad(p.x)),Math.abs(p.z-nearbyRoad(p.z))),
    onImpact: ridingImpact,
  });
  feedback = createContactFeedback({ runtime, driving, audio: () => audioOn ? audioContext : null });
  tyreTracks = createTyreTracks(scene,physics,skipOcclusionLayer);
  trafficGuard = createTrafficClearance(crowd,city.traffic);
  sightBoxes = city.colliders.map(b => new THREE.Box3(new THREE.Vector3(b.minX,0,b.minZ), new THREE.Vector3(b.maxX,b.height || 36,b.maxZ)));
  rider = scooters.rider;
  mapLandmarks.push(...(city.streetscape?.entrances??[]).map(p=>({...p,interior:true,type:'landmark',
    description:'Walk-in shop. Stop by the entrance and press B to go inside.'})));

  composer = new EffectComposer(renderer);
  renderPass=new RenderPass(scene, camera);
  composer.addPass(renderPass);
  aoPass = new GTAOPass(scene, camera, innerWidth, innerHeight, undefined,
    { radius: 1.17, thickness: .77, distanceExponent: 1.3, distanceFallOff: 0.69 },
    { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, samples: 8 });
  aoPass.blendIntensity = 0.75; aoPass.enabled = visualQuality;
  streetLens=installStreetLens(composer,camera,aoPass);
  composer.addPass(aoPass);
  bloom=new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.16, 0.42, 1.18);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  antiAlias = new ShaderPass(FXAAShader);
  antiAlias.uniforms.resolution.value.set(1 / renderer.domElement.width, 1 / renderer.domElement.height);
  composer.addPass(antiAlias);
  resizeScene();
  makeMarker();
  cockpit=createCockpit({renderer,scene,rider,markers:[routeLine,marker]});
  dispatch = createDispatch({
    locations: city.locations,
    menu: localMenu[region.id],
    routeDistance: (from, to) => routeLength(roadRoute(from, to)),
    notify: (text, meta = {}) => {
      if (state?.mode !== 'playing') return;
      notify(meta.type === 'customer' ? 'Customer' : meta.type === 'merchant' ? 'Restaurant' : 'Qinghe Dispatch', text, 4);
      playChime(meta.type === 'customer' ? [660, 550] : [440, 660]);
    },
  });
  phone = createPhone({ mount: $('phone-mount'), onAction: phoneAction });
  voices=createVoices({duck:active=>phone.setDucked(active)});
  try {
    steady=localStorage.getItem('courier.steady')!=='off';
    if(localStorage.getItem('courier.voice')==='off')voices.setEnabled(false);
  } catch { /* Private browsing can disable local storage. */ }
  updatePreferences();
  streetPlay = createStreetPlay({ scene, rider, street, freeAt, lineClear, clearInput, notify, runtime, movement, crowd,profile:looks.current,
    floorAt: (x,z) => physics.floorAt(x,z)+.008, voices,
    onMountChange: resetSuspension,
    record: outcome => dispatch.recordStreetEvent(outcome), orders: () => dispatch.state.orders, selectedOrder: order });
  tour=createTour({scene, city, region, physics, streetPlay, renderer, english, crowd, dispatch, clearInput, notify, voices,
    chime:playChime, entryVisible:lineClear, transition:changeSpace,markers:[routeLine,marker]});
  action=createStreetAction({scene,city,physics,runtime,streetPlay,street,life,crowd,feedback,notify,english,
    camera,phone,tour,scooters,movement,freeAt,clearInput,element:$('world'),state:()=>state,getIncidents:()=>incidents,
    audio:()=>audioOn?audioContext:null,resetView(heading){
      motion.reset();follow.reset();trafficPoses.reset();bikePoses.reset();
      cameraAngle=walkViewHeading=heading;orbit=0;cameraZoom=1;cameraPitch=0;
      wasOnFoot=streetPlay.onFoot;street.setFocus(null);routeTimer=0;
    }});
  ({cars,fight}=action);
  fitting=createFittingRoom({renderer,environment:()=>scene.environment,store:looks,english,
    apply(profile) {
      const standing=createCharacter({role:'player',profile});
      const seated=createCharacter({role:'player',seated:true,profile});
      streetPlay.redress(standing);rider.redress(seated);
      if(!looks.apply(profile))notify('Look applied','Available this session only.',3);
      if(!streetPlay.onFoot)resetSuspension();
      motion.reset();follow.reset();
    },
    finish() {
      lastFrame=performance.now();
      if(returnToRide)resume();
      returnToRide=false;
    }});
  reset(false);
  window.addEventListener('pagehide', event => {
    if (!event.persisted) {
      voices.dispose();
      fitting.dispose();
      phone.destroy();
      audioContext?.close().catch(()=>{});
      tour.dispose();
      action.dispose();
      cockpit.dispose();
      incidents.dispose();
      streetProps.dispose();
      tyreTracks.dispose();
      physics.dispose();
      runtime.dispose();
      atmosphere.dispose();
    }
  });
  wireInput();
  exposePlaytest();
  updateUI();
  labelQuality();
  $('start-button').disabled = false;
  $('explore-button').disabled = false;
  $('studio-start').disabled=false;
  $('start-button').innerHTML = 'Start a shift <span>↗</span>';
  requestAnimationFrame(frame);
}

function reset(play = true, explore = false) {
  tour?.reset(state); firstPerson=false;
  voices.reset();
  if(play)voices.unlock();
  phone.reset(!play||explore?'home':'offers');
  incidents?.reset();
  action.reset();
  trafficPoses.reset();bikePoses.reset();
  $('fall-screen').hidden = true;
  $('hud').inert = false;
  simulation.reset();
  feedback.reset();
  tyreTracks.reset();
  lastFrame = performance.now();
  clearInput(); routeTimer = 0; path = []; dayClock = 0; targetSignature = ''; lastUI = 0;
  const firstShop = places.r1;
  const spawn = realMap ? (explore ? city.exploreSpawn : city.spawn) : {
    x: explore || !play ? 196 : firstShop.x - 5.1, z: explore || !play ? 96 : firstShop.z, heading: 0,
  };
  state = {
    mode: play ? 'playing' : 'intro', time: 0,
    speed: 0, heading: spawn.heading, x: spawn.x, z: spawn.z, exploring: explore,
    steer: 0, cruise: false, bumpUntil: 0, collisionNotice: -10,
    battery: 100, signal: null, weatherOffset: 0, waypoint: null,
  };
  crowd.reset(); trafficGuard.register();scooters.reset();
  life.reset(); dispatch.reset(0); navigationGraph = null; weatherName = '';
  runtime.reset(); streetPlay.reset(state); wasOnFoot = false; wasTalking = false;
  streetProps?.reset();
  const space = movement.safeParking(state);
  if (space) { state.x = space.x; state.z = space.z; }
  crowd.setPlayer(state,false,null);
  orbit = 0; cameraPitch = 0; cameraZoom = 1; cameraAngle = state.heading;
  rider.group.position.set(state.x, 0, state.z); rider.group.rotation.y = state.heading;
  resetSuspension();
  camera.position.set(state.x + 0.7, 3.7, state.z + 7.7);
  lookTarget.set(state.x, 1.45, state.z - 3);
  $('start-screen').hidden = play; $('hud').hidden = !play;
  $('city-record').textContent = shiftRecord.summary;
  $('city-record').hidden = !shiftRecord.summary;
  $('pause-screen').hidden = true; $('pause-button').disabled = !play;
  $('mini-map-shell').classList.remove('expanded'); $('toast').classList.remove('show');
  phone.setOpen(false); document.body.classList.remove('has-phone');
  if (play && explore) {
    dispatch.toggleOnline(0); streetPlay.stand();
    notify(region.title, 'G for your scooter · X to take a car · Z beside another courier’s scooter.',5);
  }
  if (!streetProps) streetProps = createStreetProps({scene, physics, city, freeAt, crowd});
  if (!incidents) incidents = createIncidents({scene, physics, city, crowd, street, freeAt, streetProps,
    runtime, feedback, rider, onFracture() { navigationGraph=null; routeTimer=0; }});
  physics.reset(crowd.snapshot());
  cars.spawn(state);
  updateTarget(); updateUI();
  if (play && !explore) {
    openPhone('offers');
    notify('Qinghe Dispatch · Online', 'Pick an offer on your phone to start your shift.', 4);
  }
}
function order() { return dispatch.selectedOrder(); }
function targetFor(item) { return item ? places[item.status === 'delivering' ? item.customerId : item.restaurantId] : null; }
function target() { return state.waypoint || targetFor(order()); }
function distanceTo(place) { return place ? Math.hypot(state.x - place.x, state.z - place.z) : 0; }
function routeLength(points) { return points.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) : 0), 0); }
function obstacles() { return staticObstacles; }
function openPhone(tab) {
  if (fight.active || cars.active && Math.abs(state.speed)>2.4) return;
  if (state.mode !== 'playing' || streetPlay.active || incidents.active) return;
  state.speed = 0; state.cruise = false; clearInput();
  if (tab) phone.setTab(tab);
  phone.setOpen(true); document.body.classList.add('has-phone'); updateUI();
}
function closePhone() {
  phone.setOpen(false); document.body.classList.remove('has-phone'); clearInput();
}
function phoneAction(action, id) {
  if (action === 'close') { closePhone(); return { ok: true }; }
  if (state.mode !== 'playing') return { ok: false, reason: 'Resume the game first.' };
  let result = { ok: true };
  if (action === 'waypoint') {
    const landmark = mapLandmarks.find(p => p.id === id) ?? places[id];
    if (!landmark) return {ok:false,reason:'Landmark unavailable.'};
    // The mapped church point is inside the nave. The public street southeast
    // of its porch gives the rider a view of the tower from across the road.
    const church = landmark.id === 'shamian-christ-church';
    const approach = church ? {x:-288.26,z:15.60} : landmark;
    const point = realMap && !landmark.interior && !places[id] ? city.nearestRoad(approach) : landmark;
    if (!point || !roadRoute(state,point).length) { notify('District map','Return to a street and try the route again.'); return {ok:false,reason:'No route found.'}; }
    state.waypoint = {...landmark,x:point.x,z:point.z,
      arrivalView:church ? {x:landmark.x,z:landmark.z,y:6.4} : null};
    state.arrivalView = null; state.cruise = false;
    closePhone(); updateTarget();
    if (!streetPlay.onFoot && !cars.active) toggleCruise();
    notify('District map', 'Follow the route to ' + landmark.name + '.');
  }
  if (action === 'cancelWaypoint') { state.waypoint=null; state.cruise=false; }
  if (action === 'accept') {
    result = dispatch.accept(id, state.time);
    if (result.ok) { state.waypoint = null; state.cruise = false; phone.setTab('deliveries'); playChime([440, 660, 880]); }
  }
  if (action === 'decline') result = dispatch.decline(id, state.time);
  if (action === 'select') { result = dispatch.select(id); if (result.ok) state.waypoint=null; state.cruise = false; }
  if (action === 'navigate') {
    result = dispatch.select(id);
    if (result.ok) { state.waypoint=null; state.cruise=false; updateTarget(); closePhone(); toggleCruise(); }
  }
  if (action === 'interact') { dispatch.select(id); result = interact(id); }
  if (action === 'toggleOnline') result = dispatch.toggleOnline(state.time);
  if (action === 'markRead') result = dispatch.markMessageRead(id);
  if (result && !result.ok) notify('Qinghe Dispatch', result.reason || 'That action is unavailable.');
  updateTarget(); updateUI();
  return result;
}
function nearbyRoad(value, roads = CITY.roads) { return roads.reduce((best, n) => Math.abs(value - n) < Math.abs(value - best) ? n : best); }
function projection(point, roads = CITY.roads) {
  const x = nearbyRoad(point.x, roads), z = nearbyRoad(point.z, roads);
  return Math.abs(point.x - x) < Math.abs(point.z - z) ? { x, z: point.z } : { x: point.x, z };
}
function segmentFree(a, b) {
  if (incidents && !incidents.clearSegment(a,b,.77)) return false;
  const dx = b.x - a.x, dz = b.z - a.z, radius = 0.77;
  for (const box of obstacles()) {
    let low = 0, high = 1, missed = false;
    for (const [origin, delta, min, max] of [
      [a.x, dx, box.minX - radius, box.maxX + radius],
      [a.z, dz, box.minZ - radius, box.maxZ + radius],
    ]) {
      if (Math.abs(delta) < 0.00001) {
        if (origin < min || origin > max) { missed = true; break; }
      } else {
        const t1 = (min - origin) / delta, t2 = (max - origin) / delta;
        low = Math.max(low, Math.min(t1, t2)); high = Math.min(high, Math.max(t1, t2));
        if (low > high) { missed = true; break; }
      }
    }
    if (!missed && high >= 0 && low <= 1) return false;
  }
  return true;
}
function prepareNavigation() {
  const nodes = [];
  for (const x of navigationRoads) for (const z of navigationRoads) if (freeAt(x, z, 0.8)) nodes.push({ x, z });
  const edges = nodes.map(() => []);
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
    if (nodes[a].x !== nodes[b].x && nodes[a].z !== nodes[b].z) continue;
    if (!segmentFree(nodes[a], nodes[b])) continue;
    const cost = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
    edges[a].push({ next: b, cost }); edges[b].push({ next: a, cost });
  }
  navigationGraph = { nodes, edges };
}
function roadRoute(from, to) {
  if (realMap) return city.route(from, to);
  if (!navigationGraph) prepareNavigation();
  if (segmentFree(from, to)) return [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];
  const graph = navigationGraph;
  const nodes = [...graph.nodes, { x: from.x, z: from.z }, { x: to.x, z: to.z }];
  const s = nodes.length - 2, e = nodes.length - 1;
  const fromLinks = [], toLinks = [];
  for (let i = 0; i < graph.nodes.length; i++) {
    if (segmentFree(from, nodes[i])) fromLinks.push({ next: i, cost: Math.hypot(from.x - nodes[i].x, from.z - nodes[i].z) });
    if (segmentFree(to, nodes[i])) toLinks.push({ next: i, cost: Math.hypot(to.x - nodes[i].x, to.z - nodes[i].z) });
  }
  const endCosts = new Map(toLinks.map(link => [link.next, link.cost]));
  const costs = nodes.map(() => Infinity), previous = nodes.map(() => -1), done = new Set();
  costs[s] = 0;
  for (let round = 0; round < nodes.length; round++) {
    let current = -1;
    for (let i = 0; i < nodes.length; i++) if (!done.has(i) && (current < 0 || costs[i] < costs[current])) current = i;
    if (current < 0 || !Number.isFinite(costs[current]) || current === e) break;
    done.add(current);
    const neighbors = current === s ? fromLinks : [...graph.edges[current]];
    if (endCosts.has(current)) neighbors.push({ next: e, cost: endCosts.get(current) });
    for (const edge of neighbors) {
      if (done.has(edge.next)) continue;
      const proposed = costs[current] + edge.cost;
      if (proposed < costs[edge.next]) { costs[edge.next] = proposed; previous[edge.next] = current; }
    }
  }
  if (!Number.isFinite(costs[e])) return [];
  const result = [];
  for (let at = e; at >= 0; at = previous[at]) { result.unshift(nodes[at]); if (at === s) break; }
  return result;
}

function makeMarker() {
  marker = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.03, 40), new THREE.MeshBasicMaterial({ color: '#f6bb72', side: THREE.DoubleSide, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15;
  marker.add(ring);
  const pin = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), new THREE.MeshStandardMaterial({ color: '#ffe1a4', emissive: '#ef9f43', emissiveIntensity: 0.5, metalness: 0.2, roughness: 0.4 }));
  pin.position.y = 3.25; marker.add(pin);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.9, 6), new THREE.MeshBasicMaterial({ color: '#ffd18d', transparent: true, opacity: 0.5 }));
  pole.position.y = 1.7; marker.add(pole);
  markerSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false }));
  markerSprite.scale.set(5.8, 1.45, 1); markerSprite.position.y = 4.5; marker.add(markerSprite);
  scene.add(marker);
  routeLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: '#f4bb75', dashSize: 2, gapSize: 2, transparent: true, opacity: 0.7 }));
  scene.add(routeLine);
}
function updateTarget() {
  const place = target();
  marker.visible = !!place;
  if (!place) { path = []; routeLine.visible = false; routeTimer = 0; return; }
  marker.position.set(place.x, 0, place.z);
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(23,44,48,0.88)'; c.beginPath(); c.roundRect(8, 12, 496, 104, 12); c.fill();
  c.strokeStyle = '#e7bd83'; c.lineWidth = 2; c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff0d4';
  const action = state.waypoint ? 'Visit' : order().status !== 'delivering' ? 'Pickup' : 'Drop-off';
  c.font = '500 38px sans-serif'; c.fillText(action + ' · ' + place.name, 256, 66, 474);
  markerSprite.material.map?.dispose();
  markerSprite.material.map = new THREE.CanvasTexture(canvas); markerSprite.material.map.colorSpace = THREE.SRGBColorSpace;
  markerSprite.material.needsUpdate = true;
  routeTimer = 0;
  if (state.cruise) state.autopath = roadRoute(state, place).slice(1);
}
function refreshPath() {
  const place = target();
  path = place ? roadRoute(state, place) : [];
  routeLine.geometry.dispose();
  routeLine.geometry = new THREE.BufferGeometry().setFromPoints(path.map(p => new THREE.Vector3(p.x, 0.16, p.z)));
  routeLine.computeLineDistances();
  routeLine.visible = state.mode !== 'intro' && !!place;
}

function freeAt(x, z, radius = 0.75) {
  if (incidents && !incidents.clearSegment({x,z},{x,z},radius)) return false;
  if (realMap) {
    if (!city.freeAt(x,z,radius)) return false;
  } else if (x < CITY.min + 3 || x > CITY.max - 3 || z < CITY.min + 3 || z > CITY.max - 3) return false;
  return !obstacles().some(box => x > box.minX - radius && x < box.maxX + radius && z > box.minZ - radius && z < box.maxZ + radius);
}
function lineClear(place) {
  if (incidents && !incidents.clearSegment(state,place,0)) return false;
  if (realMap) return city.clearSegment(state, place, 0);
  const origin = new THREE.Vector3(state.x, 1, state.z), end = new THREE.Vector3(place.x, 1, place.z);
  const length = end.distanceTo(origin);
  if (length < .01) return true;
  ray.set(origin, end.sub(origin).normalize());
  return !sightBoxes.some(box => { const hit = ray.intersectBox(box,tmp); return hit && hit.distanceTo(origin) < length - .05; });
}
function eligibleOrder(preferredId) {
  if (incidents?.active || cars.active || fight.active) return null;
  const selectedId = preferredId ?? order()?.id;
  const sorted = [...dispatch.state.orders].sort((a, b) => a.id === selectedId ? -1 : b.id === selectedId ? 1 : 0);
  return sorted.find(item => {
    if (preferredId !== undefined && item.id !== preferredId) return false;
    if (tour.active) return tour.eligible(item);
    const place = targetFor(item);
    const doorDistance = distanceTo(place);
    if (physics.inRange(place.id,'player',state) && lineClear(place)) return true;
    if (!streetPlay.onFoot || doorDistance > 8) return false;
    const role = item.status === 'delivering' ? 'guard' : 'clerk';
    return !!street.nearest(state,2.4,actor => actor.role === role && actor.locationId === place.id && lineClear(actor));
  });
}
function interact(preferredId) {
  if (state.mode !== 'playing' || streetPlay.active) return { ok: false, reason: 'Finish the conversation first.' };
  const item = eligibleOrder(preferredId);
  if (!item) {
    if (tour.active) { tour.talk(state);return {ok:false,reason:'Approach the service point for your order.'}; }
    const result = { ok: false, reason: 'Ride to the marked entrance for pickup or delivery.' };
    notify('Follow your route', result.reason); return result;
  }
  if (Math.abs(state.speed) > 2.4) {
    notify('Brake first', 'Release the throttle and brake with Space.');
    return { ok: false, reason: 'Stop the scooter first.' };
  }
  state.cruise = false; state.speed = 0;
  dispatch.select(item.id);
  if (tour.active) tour.respond(state.time);
  else if (streetPlay.startHandoff(item, targetFor(item))) {
    if (phone.isOpen) closePhone();
    updateUI(); return { ok: true, action: 'conversation' };
  }
  const result = dispatch.interact(targetFor(item).id, state.time);
  if (result.ok)voices.handoff(result.action,tour.active);
  if (!result.ok) notify('Qinghe Dispatch', result.reason);
  else if (result.action === 'pickup') {
    playChime([440, 660]); notify('Pickup confirmed', 'Meal packed. Follow the route to the customer.');
  } else if (result.action === 'delivered') {
    shiftRecord.delivered(result.earned);
    playChime([523, 659, 784]); notify('Delivered', 'Payment received. Check your phone for another order.', 5);
  } else if (result.action === 'waiting') notify('Checked in', 'The kitchen is working on it. Your phone will let you know when the meal is ready.');
  updateTarget(); updateUI();
  return result;
}
function switchTask() {
  const orders = dispatch.state.orders;
  if (state.mode !== 'playing' || orders.length < 2) return;
  const index = orders.findIndex(o => o.id === order()?.id);
  dispatch.select(orders[(index + 1) % orders.length].id);
  state.waypoint = null;
  state.cruise = false; updateTarget(); updateUI();
}
function toggleCruise() {
  if(cars.active||fight.active)return;
  if (state.mode !== 'playing' || streetPlay.active || incidents.active) return;
  if (tour.active) tour.exit(state);
  if (streetPlay.onFoot && !streetPlay.toggleMount()) return;
  if (!target()) { openPhone('offers'); return; }
  if (phone.isOpen) closePhone();
  state.cruise = !state.cruise;
  state.autopath = state.cruise && target() ? roadRoute(state, target()).slice(1) : [];
  if (state.cruise && state.autopath.length === 0) {
    state.cruise=false; notify('No route found','Return to the street, then try auto-ride again.',3); updateUI(); return;
  }
  if (state.cruise) notify('Auto-ride on', 'Following your route. Steer or accelerate to take control.', 3);
  updateUI();
}
function recover() {
  if(cars.active||fight.active)return;
  if (state.mode !== 'playing' || streetPlay.active) return;
  if (tour.active) { tour.exit(state);updateUI();return; }
  if (incidents.active) {
    if (!incidents.ready) return;
    const spot=incidents.recover(movement);
    if (!spot) {
      $('fall-detail').textContent='Waiting for a clear spot near the scooter.';
      return;
    }
    state.x=spot.x; state.z=spot.z; state.heading=spot.heading;
    state.speed=state.steer=state.bumpUntil=0; state.cruise=false;
    crowd.setPlayer(state,false,null);
    resetSuspension(); clearInput(); orbit=0; cameraAngle=state.heading;
    cameraPitch=0; cameraZoom=1;
    $('fall-screen').hidden=true; $('hud').hidden=false; $('hud').inert=false;
    routeTimer=0; updateTarget(); updateUI();
    notify('Back on the scooter',order() ? 'Your delivery is still active. Press R to follow the route.' : 'The scooter is rideable. Restart the shift to restore all parts.',4);
    return;
  }
  if (streetPlay.onFoot && !streetPlay.toggleMount()) return;
  const p = realMap ? city.nearestRoad(state) : projection(state);
  let x = realMap ? p.x : clamp(p.x, -180, 180), z = realMap ? p.z : clamp(p.z, -180, 180);
  if (realMap && !freeAt(x,z)) { x = city.spawn.x; z = city.spawn.z; }
  else if (!freeAt(x, z)) {
    const candidates = CITY.roads.flatMap(rx => CITY.roads.map(rz => ({ x: rx, z: rz }))).filter(point => freeAt(point.x, point.z));
    candidates.sort((a, b) => Math.hypot(a.x - state.x, a.z - state.z) - Math.hypot(b.x - state.x, b.z - state.z));
    x = candidates[0].x; z = candidates[0].z;
  }
  const spot=movement.safeParking({x,z,heading:realMap && Number.isFinite(p.heading) ? p.heading : state.heading});
  if (!spot) { notify('Street is busy','Wait for a clear spot, then try again.'); return; }
  state.x = spot.x; state.z = spot.z; state.heading=spot.heading; state.speed = 0; state.cruise = false; state.bumpUntil = 0;
  crowd.setPlayer(state,false,null);
  physics.teleport('player',state);
  resetSuspension();
  clearInput(); orbit = 0;
  notify('Scooter recovered', 'Back on the street and ready to ride.');
  routeTimer = 0;
}

function clearInput() {
  fight?.clearInput();
  keys.clear(); touches.clear(); pointer = null;
  document.querySelectorAll('[data-drive],#mobile-boost').forEach(button => button.classList.remove('pressed'));
}
function pause() {
  if (!state || state.mode !== 'playing') return;
  closePhone(); state.mode = 'paused'; state.cruise = false; clearInput(); state.speed = 0;
  runtime.setPaused(true);
  phone.setPaused(true);
  voices.setPaused(true);
  simulation.reset();
  if (motorGain) motorGain.gain.setTargetAtTime(0, audioContext.currentTime, 0.1);
  if (windGain) windGain.gain.setTargetAtTime(0, audioContext.currentTime, 0.1);
  $('studio-pause').disabled=incidents.active||fight.active||!!streetPlay.active||cars.active;
  $('pause-screen').hidden = false; updateUI();
  $('shift-summary').textContent = 'Deliveries this shift: ' + dispatch.state.delivered + ' · ¥' + dispatch.state.money.toFixed(2);
}
function resume() {
  if (state.mode !== 'paused') return;
  state.mode = 'playing'; $('pause-screen').hidden = true; lastFrame = performance.now();
  runtime.setPaused(false);
  phone.setPaused(false);
  voices.setPaused(false);
  simulation.reset();
}
function notify(kicker, message, seconds = 4) {
  $('toast-kicker').textContent = kicker; $('toast-text').textContent = message;
  $('toast').classList.add('show'); toastUntil = (state?.time || 0) + seconds;
}
function toggleNight() {
  night = !night;
  atmosphere.update(state.time, night, life.weather.rain || 0);
  ambient.intensity = night ? 0.6 : 1.15;
  sun.intensity = night ? 0.25 : 3.0;
  sun.color.set(night ? '#86a4db' : '#ffd4ad');
  renderer.toneMappingExposure = night ? 1.12 : 1.02;
  notify(region.title, night ? 'Night has fallen. Watch for traffic and pedestrians.' : 'Back to the evening shift.', 3);
}
function toggleShower() {
  // Jump only the weather cycle. Delivery deadlines and traffic keep their own time.
  const phase=(state.time+state.weatherOffset)%360;
  const rain=phase<180 || phase>=210;
  state.weatherOffset=(rain ? 185 : 210)-state.time;
  notify(region.title, rain ? 'Rain is starting. Allow more room to brake.' : 'The shower is clearing.', 3);
}
function savePhoto() {
  const wasMarkerVisible = marker.visible, wasRouteVisible = routeLine.visible;
  marker.visible = false; routeLine.visible = false;
  drawScene();
  renderer.domElement.toBlob(blob => {
    if (!blob) { notify('Photo', 'Could not save your photo. Try again.'); return; }
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = 'qinghe-coastal-view.png'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    notify('Photo', 'Photo saved.', 3);
  }, 'image/png');
  marker.visible = wasMarkerVisible; routeLine.visible = wasRouteVisible;
}
function toggleQuality() {
  if(ultra) {ultra=false;visualQuality=false;}
  else if(visualQuality)ultra=true;
  else visualQuality=true;
  try {localStorage.setItem('courier.quality',graphicsName());}catch{}
  frameBudget.reset();resizeScene();labelQuality();
  notify('Graphics',ultra?'Ultra detail · higher resolution and finer shadows.':
    visualQuality?'High detail · adaptive resolution.':'Smooth · lighter effects.',3);
}

function update(dt) {
  if (state.mode === 'paused') return;
  crowd.beginFrame();
  waterfront?.update(state.time, dt, { night, rain: life.weather.rain });
  if (incidents.active) incidents.reserve();
  else if(!cars.active) crowd.setPlayer(state,streetPlay.onFoot,streetPlay.parked);
  cars.tick(state,dt,streetPlay.onFoot && !tour.active && !streetPlay.active);
  if(state.mode==='playing')action.update(dt,cameraAngle,touches.size>0||
    ['w','a','s','d','arrowup','arrowleft','arrowdown','arrowright'].some(k=>keys.has(k)));
  city.update(state.time, dt, state,trafficGuard);
  life.update(state.time, dt, { night, rider: state, weatherTime:state.time+state.weatherOffset,
    witness: streetPlay.active?.phase === 'clash' || fight.engaged ? state : null });
  if (state.mode === 'intro') {
    state.time += dt;
    rider.update(0, 0, state.time, driving.pose);
    street.update(state.time, dt, state, null);
    return;
  }
  state.time += dt; dayClock += dt;
  if (state.time > toastUntil) $('toast').classList.remove('show');
  dispatch.tick(state.time, state);
  voices.update({state,street,crowd,night,rain:life.weather.rain,indoors:tour.active,
    phoneOpen:phone.isOpen,fighting:fight.active||incidents.active,driving:cars.active||!streetPlay.onFoot});
  if (tour.active) {
    street.update(state.time,dt,state,null);
    tour.update(state,dt,{keys,touches,locked:phone.isOpen,heading:cameraAngle,fight});
    if (state.time-lastUI>.13) {updateUI();lastUI=state.time;}
    return;
  }
  if (incidents.active) {
    street.update(state.time,dt,state,null);
    $('fall-recover').disabled=!incidents.ready;
    if (incidents.elapsed>=8) recover();
    return;
  }
  state.battery = Math.max(15, state.battery - dt * (phone.isOpen ? 0.018 : 0.006));
  const signature = (order()?.id || '') + ':' + (order()?.status || '');
  if (signature !== targetSignature) { targetSignature = signature; updateTarget(); }
  if (weatherName !== life.weather.name) {
    if (weatherName && state.time > 5) notify('Weather', life.weather.name + '. Watch your speed.');
    weatherName = life.weather.name;
  }
  if (cars.active) {
    street.update(state.time,dt,state,null);
    cars.update(state,dt,{keys,touches,locked:phone.isOpen,grip:life.weather.grip});
  } else streetPlay.update(dt, { cameraAngle, keys, touches, locked: phone.isOpen || fight.locked, fight:fight.pose });
  if (!streetPlay.onFoot) {
    driving.update(state,dt,{keys,touches,phoneOpen:phone.isOpen,destination:target(),load:dispatch.state.bagCount});
    rider.update(state.speed,state.steer,state.time,driving.pose);
    if (incidents.applyRide(state,dt,driving.pose,life.weather.rain,dispatch.state.bagCount)) {
      clearInput(); orbit=0; cameraZoom=1; street.setFocus(null);
      $('hud').hidden=true; $('hud').inert=true; $('toast').classList.remove('show');
      $('fall-screen').hidden=false; $('fall-recover').disabled=true;
      const {reason,speed}=incidents.stats().crash.last;
      const cause=reason==='skid' ? 'Wet road slide' : reason==='structure' ? 'Shelter or barrier hit' : 'Scooter down';
      $('fall-title').textContent=cause+' · '+Math.round(speed*3.6)+' km/h';
      $('fall-detail').textContent=order() ? 'The delivery clock is running.' : 'You will get back on automatically in a few seconds.';
      if (audioContext) {
        motorGain.gain.setTargetAtTime(0,audioContext.currentTime,.05);
        windGain.gain.setTargetAtTime(0,audioContext.currentTime,.12);
      }
      return;
    }
    streetPlay.ridingContact();
  }
  if(!cars.active)crowd.setPlayer(state,streetPlay.onFoot,streetPlay.parked);
  if (state.waypoint && distanceTo(state.waypoint) < 4.7 && lineClear(state.waypoint)) {
    const visited = state.waypoint;
    state.waypoint = null; state.cruise = false; state.speed = 0; updateTarget(); updateUI();
    if (visited.arrivalView) {
      state.arrivalView={...visited.arrivalView,until:state.time+6};
      const direction=Math.atan2(state.x-visited.arrivalView.x,state.z-visited.arrivalView.z);
      orbit = wrap(direction - state.heading);
    }
    notify('Landmark reached',visited.name + (order() ? ' · Delivery route restored.' : ' · Step off and explore.'),5);
  }
  marker.children[1].position.y = 3.3 + Math.sin(state.time * 2.4) * 0.15;
  marker.children[1].rotation.y = state.time * 0.6;
  marker.children[0].rotation.z = state.time * 0.25;
  routeTimer -= dt;
  if (routeTimer <= 0) { refreshPath(); routeTimer = 0.7; }
  if (state.time - lastUI > 0.25 || lastUI > state.time) { updateUI(); lastUI = state.time; }
  if (audioOn && motor) {
    const walking=streetPlay.onFoot&&!cars.active;
    motor.frequency.setTargetAtTime((cars.active?34:52) + Math.abs(state.speed) * (cars.active?4:7), audioContext.currentTime, 0.08);
    motorGain.gain.setTargetAtTime(walking ? 0 : 0.009 + Math.abs(state.speed) * 0.0008, audioContext.currentTime, 0.1);
    windGain.gain.setTargetAtTime(walking ? 0 : Math.abs(state.speed) * 0.001, audioContext.currentTime, 0.1);
  }
}
function resetSuspension() {
  bikePoses.reset();
  driving.reset(state);
  rider.secondaryMotion?.reset();
  rider.group.position.set(state.x,0,state.z);
  rider.group.rotation.y=state.heading;
  rider.update(0,0,state.time,driving.pose);
  motion.reset();
  follow.reset();
}

function ridingImpact(state, speedLoss, kind, hit) {
  feedback.impact(state,kind,Math.min(1,speedLoss/13),hit.side);
  if (incidents.collide(state,speedLoss,kind,hit)) return;
  if (state.time - state.collisionNotice <= 4 || speedLoss < 1.2) return;
  if (kind === 'traffic') notify('Traffic ahead',state.cruise ? 'Auto-ride is yielding.' : 'Stop, then go around.',2.5);
  else notify('Obstacle ahead', 'Brake and reverse, or press T to recover the scooter.', 3);
  state.collisionNotice=state.time;
}

function simulateStep(dt) {
  update(dt);
  const contacts=physics.step(crowd.snapshot().filter(incidents.hasKinematicProxy));
  incidents.afterStep(contacts,dt,state);
  streetProps.afterStep(contacts);
  if (state.mode === 'playing' && !incidents.active) {
    feedback.process(contacts,state,streetProps,!streetPlay.onFoot,dispatch.state.bagCount);
    tyreTracks.step(state,driving.pose,life.weather.rain,!streetPlay.onFoot);
  }
  storePose();
}

function storePose() {
  for(const car of city.traffic) if(!car.manual)trafficPoses.commit(car.mesh);
  if (incidents.active) {motion.reset();bikePoses.reset();return;}
  if (tour.active) motion.commit('room',streetPlay.avatar,tour.player);
  else if (cars.active) motion.commit('car',cars.vehicleMesh,state);
  else if (streetPlay.onFoot) motion.commit('foot',streetPlay.avatar,state);
  else {
    rider.group.position.set(state.x,0,state.z);
    rider.group.rotation.y=state.heading;
    for(const piece of rider.movingParts)bikePoses.commit(piece);
    motion.commit('scooter',rider.group,state,driving.pose);
  }
}
function presentFrame(alpha,dt) {
  streetProps.render(alpha);
  incidents.render(alpha,state.time);
  trafficPoses.sample(alpha);
  bikePoses.sample(alpha);
  if(incidents.active)return;
  if (!motion.root)storePose();
  const displayed=motion.sample(alpha,dt);
  if(displayed.cut)follow.reset();
}

function updateCamera(dt) {
  hiddenAvatar=null;
  const opening=state.mode==='intro';
  const pose=motion.root?motion.view:state;
  const speed=Math.abs(pose.speed);
  trackSun(tour.active?state.x:pose.x,tour.active?state.z:pose.z,opening);
  if (cars.active) {
    if(!pointer&&speed>1)orbit=THREE.MathUtils.damp(orbit,0,1.5,dt);
    cars.cameraShot(camera,dt,orbit,cameraZoom,firstPerson,cameraPitch,pose);
    marker.visible=!!target();routeLine.visible=!!target()&&path.length>0;
    return;
  }
  if (tour.active) {
    cameraAngle+=wrap(walkViewHeading+orbit-cameraAngle)*(1-Math.exp(-12*dt));
    tour.cameraShot(camera,cameraAngle,cameraPitch,cameraZoom,firstPerson,dt,pose);
    return;
  }
  if (incidents.active) {
    follow.reset();
    marker.visible=false; routeLine.visible=false;
    incidents.cameraShot(camera,dt,orbit,cameraZoom);
    return;
  }
  if (state.mode === 'intro') {
    const t = Math.sin(state.time * 0.135);
    const side = realMap ? 1 : -1;
    const h = state.heading, c = Math.cos(h), s = Math.sin(h);
    const ax = side * (2.25 + t*.35), az = -2.36+t*.16;
    camera.position.set(state.x + c*ax + s*az, 1.29 + t*.15, state.z - s*ax + c*az);
    lookTarget.set(state.x + c*.69 + s*side*.57, 1.29, state.z - s*.69 + c*side*.57);
    runtime.clipCamera(tmp.set(state.x,1.42,state.z),camera.position);
    camera.lookAt(lookTarget);
    const lens=innerWidth/innerHeight<1.34?48:38;
    if (camera.fov !== lens) { camera.fov = lens; camera.updateProjectionMatrix(); }
    marker.visible = false;
    return;
  }
  const onFoot = streetPlay.onFoot;
  const talking = streetPlay.dialogueShot(desiredCamera, lookTarget);
  if (onFoot && !wasOnFoot) { walkViewHeading = cameraAngle; orbit = 0; }
  if (wasTalking && !talking) { walkViewHeading = state.heading; orbit = 0; }
  wasOnFoot = onFoot; wasTalking = talking;
  const fighting=onFoot && fight.active;
  if (firstPerson && !talking && !fight.down) {
    follow.reset();
    const yaw=(onFoot?walkViewHeading:pose.heading)+orbit;
    cameraAngle+=wrap(yaw-cameraAngle)*(1-Math.exp(-18*dt));
    camera.position.set(pose.x,pose.heave+1.61,pose.z);
    if (!onFoot) {
      camera.position.x+=Math.sin(pose.heading)*.012;
      camera.position.z+=Math.cos(pose.heading)*.012;
    }
    marker.visible=!!target();routeLine.visible=path.length>0;
    const tilt=clamp((onFoot?-.08:-.237)-cameraPitch*.33,-1.26,.67);
    camera.rotation.set(tilt,cameraAngle,onFoot?0:pose.lean*(steady?.08:.48),'YXZ');
    camera.fov=THREE.MathUtils.damp(camera.fov,75+Math.min(9,speed*(steady?.115:.39)),5,dt);
    camera.updateProjectionMatrix();
    if(onFoot&&!fighting)hiddenAvatar=streetPlay.avatar;
    return;
  }
  if (!talking) {
    if (!onFoot && speed > 1 && !pointer) orbit = THREE.MathUtils.damp(orbit, 0, 1.4, dt);
    const desiredAngle = (onFoot ? walkViewHeading : pose.heading) + orbit;
    cameraAngle += wrap(desiredAngle - cameraAngle) * (1 - Math.exp(-6 * dt));
    const range = (fighting ? 4.05 : onFoot ? 3.65 : 4.65 + speed * 0.15) * cameraZoom;
    const height = 1.51 + ((fighting?1.11:onFoot ? 0.57 : 1.07) + (onFoot?0:speed*.022)) * cameraZoom + cameraPitch;
    desiredCamera.set(pose.x + Math.sin(cameraAngle) * range, height, pose.z + Math.cos(cameraAngle) * range);
    const ahead = (onFoot ? 0.8 : 1.9) * cameraZoom * cameraZoom;
    lookTarget.set(pose.x - Math.sin(cameraAngle) * ahead, onFoot ? 1.28 : 1.32, pose.z - Math.cos(cameraAngle) * ahead);
    if(fighting) {
      lookTarget.y=fight.down?.74:1.07;
      desiredCamera.x+=Math.cos(cameraAngle)*1.04;
      desiredCamera.z-=Math.sin(cameraAngle)*1.04;
    }
    if (state.arrivalView) {
      const view = state.arrivalView;
      if (state.time > view.until || Math.abs(state.speed) > .3 || phone.isOpen) state.arrivalView=null;
      else lookTarget.set(view.x,view.y,view.z);
    }
  }
  const origin = talking ? lookTarget : originPoint.set(pose.x,1.5,pose.z);
  if (onFoot && !talking && streetPlay.parked) {
    const bike=streetPlay.parked;
    const px=bike.x-pose.x,pz=bike.z-pose.z;
    const dx=desiredCamera.x-pose.x,dz=desiredCamera.z-pose.z;
    const len=dx*dx+dz*dz;
    const t=clamp((px*dx+pz*dz)/(len||1),0,1);
    const overlap=THREE.MathUtils.smoothstep(t,0,.17)*
      (1-THREE.MathUtils.smoothstep(Math.hypot(px-dx*t,pz-dz*t),.54,1.36));
    desiredCamera.y+=Math.max(0,2.34+1.17*(1-t)-desiredCamera.y)*overlap;
  }
  follow.place(camera,origin,desiredCamera,talking?'conversation':onFoot?'walk':'ride',dt,runtime.clipCamera);
  keepLensOutsidePeople(origin,camera.position,crowd.snapshot());
  camera.lookAt(lookTarget);
  const dialogueLens=streetPlay.active?.phase==='clash'||camera.aspect<1.2?44:35;
  camera.fov = THREE.MathUtils.damp(camera.fov, talking ? dialogueLens : onFoot ? 53 : 58 + speed * (steady?.12:.24), 5, dt);
  camera.updateProjectionMatrix();
  marker.visible = !talking && state.mode !== 'intro' && !!target();
  routeLine.visible = !talking && path.length > 0;
  const markerDistance = camera.position.distanceTo(markerSprite.getWorldPosition(tmp));
  const labelWidth = clamp(165 * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * markerDistance / innerHeight, 1.2, 6.5);
  markerSprite.scale.set(labelWidth, labelWidth / 4, 1);
}

function drawScene() {
  const current=tour.scene ?? scene;
  const dashboard=firstPerson&&!streetPlay.onFoot&&!incidents.active&&state.mode!=='intro';
  const near=dashboard?.32:firstPerson&&fight.pose&&!fight.down?.31:tour.active||firstPerson||incidents.active?.08:.19;
  if(camera.near!==near) {camera.near=near;camera.updateProjectionMatrix();}
  // Hide the local head for this frame only. Animation and crash handoffs
  // must always encounter a visible seated rig in the simulation.
  const visible=hiddenAvatar?.visible;
  try {
    motion.apply();
    if(!tour.active)trafficPoses.apply();
    if(motion.mode==='scooter')bikePoses.apply();
    cockpit.update(motion.root?motion.view:state,dashboard);
    aoPass.scene=renderPass.scene=current;
    streetLens.prepare({intro:state.mode==='intro',speaking:!!streetPlay.active,target:lookTarget,
      rain:life.weather.rain,night,indoor:tour.active,high:visualQuality});
    if (hiddenAvatar) hiddenAvatar.visible=false;
    if (visualQuality || innerWidth>=760) composer.render();
    else renderer.render(current,camera);
  } finally {
    if(hiddenAvatar) hiddenAvatar.visible=visible;
    if(motion.mode==='scooter')bikePoses.restore();
    if(!tour.active)trafficPoses.restore();
    motion.restore();
  }
}
function changeSpace(space) {
  motion.reset();follow.reset();
  const inside=space!=='street';
  action.changeSpace(inside);
  fight=action.fight;
  document.body.classList.toggle('inside',inside);
  clearInput();
  street.setFocus(null);
  orbit=0;cameraPitch=0;cameraZoom=1;
  cameraAngle=walkViewHeading=inside ? tour.player.heading : state.heading;
  wasOnFoot=true;
  if(!inside) camera.position.set(state.x+Math.sin(cameraAngle)*2.8,2.14,state.z+Math.cos(cameraAngle)*2.8);
  $('toast').classList.remove('show');
  if(motorGain) {motorGain.gain.setTargetAtTime(0,audioContext.currentTime,.04);windGain.gain.setTargetAtTime(0,audioContext.currentTime,.04);}
  if(!$('threshold').animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('threshold').animate([{opacity:.96},{opacity:0}], {duration:space==='up'?570:320,easing:'ease-out'});
}
function useDoor() {
  if(cars.active||fight.active)return false;
  if (state.mode!=='playing'||phone.isOpen||streetPlay.active||incidents.active) return false;
  const ok=tour.use(state);
  if (!ok) notify('Building access','Stop by a pickup or delivery entrance and press B.',3);
  updateUI();return ok;
}
function updateSpaceUI() {
  const available=state.mode==='playing' && !streetPlay.active && !incidents.active && !phone.isOpen && !cars.active && !fight.active;
  document.body.classList.toggle('visor',firstPerson);
  const site=tour.active ? tour.place : available ? tour.door(state) : null;
  const button=$('door-button');
  button.hidden=!available||!site;
  $('room-strip').hidden=!available||!tour.active;
  $('view-button').hidden=state.mode==='intro'||incidents.active;
  $('view-button').setAttribute('aria-pressed',String(firstPerson));
  if (!site || !available) return;
  let action=site.type==='restaurant'?'Enter shop':'Enter building';
  if (tour.active) {
    const {area,floor}=tour.plan;
    const shop=area==='shop',flat=area==='flat';
    action=tour.nearLift() ? flat?'Lift to lobby':'Take lift up' : 'Back outside';
    const pending=order();
    const due=pending ? Math.ceil(pending.deadline-state.time) : 0;
    const time=due>0?Math.floor(due/60)+':'+String(due%60).padStart(2,'0'):'Late';
    $('room-name').textContent=site.name+(pending?'   ·   '+time:'');
    $('room-floor').textContent='0'+floor+'F';
    $('room-tip').textContent=shop?(pending?.restaurantId===site.id&&pending.status!=='delivering'?
      'Walk to the counter · E to collect · F to talk':
      'F to chat · B to head outside'):
      flat?'Walk through the doorway · Lift behind you':'Reception on the left · Lift straight ahead';
  }
  $('door-action').textContent=action;
  $('door-name').textContent=tour.active?'':site.name;
}
function updateUI() {
  updateMusic();
  const current = order(), place = target(), work = dispatch.state;
  const statuses = { toRestaurant: 'Ride to the shop', waiting: 'Checked in · Preparing', ready: 'Ready for pickup', delivering: 'Deliver to customer' };
  document.querySelector('.live-badge').textContent = work.online ? 'On duty' : 'Off duty';
  $('mission-title').textContent = current?.title || (work.online ? 'Find your next order' : 'Taking a break');
  $('mission-chapter').textContent = current ? 'Order ' + current.pickupCode : 'Qinghe Dispatch · ' + (work.online ? 'Online' : 'Off duty');
  $('mission-symbol').textContent = current?.status === 'delivering' ? '✓' : '↗';
  $('mission-phase').textContent = current ? statuses[current.status] : 'Open your phone';
  $('mission-place').textContent = place?.name || 'Browse offers';
  $('mission-distance').textContent = place ? Math.ceil(routeLength(path) || distanceTo(place)) + ' m' : '';
  $('mission-route').textContent = current ? places[current.restaurantId].name + ' → ' + places[current.customerId].name : 'Choose a route that suits you';
  $('mission-pay').textContent = current ? '¥' + Number(current.fee).toFixed(2) : '';
  let note = 'Press P for offers, your map, and customer messages.';
  if (current) {
    if (current.status === 'delivering') note = current.address + ' · ' + current.note;
    else if (current.status === 'waiting') note = 'Kitchen estimate: ' + Math.max(0, Math.ceil(current.readyAt - state.time)) + ' s. Check your phone for another order nearby.';
    else if (current.status === 'ready') note = 'Meal ready. Give the shop pickup code ' + current.pickupCode + ' and press E to collect.';
    else note = 'Stop at the shop and press E to check in. Pickup code: ' + current.pickupCode + '.';
  }
  $('mission-note').textContent = note;
  if (state.waypoint) {
    $('mission-chapter').textContent = 'Free roam';
    $('mission-title').textContent = state.waypoint.name;
    $('mission-symbol').textContent = '◎'; $('mission-phase').textContent = 'Ride to the nearest street';
    $('mission-place').textContent = region.city + ' · ' + region.title;
    $('mission-route').textContent = state.waypoint.realLandmark ? 'Mapped landmark' : 'Game landmark';
    $('mission-pay').textContent = '';
    $('mission-note').textContent = current ? 'Your delivery timer is running. Open Orders on your phone to resume the route.' : 'Press M to change or cancel your destination.';
  }
  $('delivery-timer').hidden = !current;
  if (current) {
    const seconds = Math.max(0, Math.ceil(current.deadline - state.time));
    $('delivery-time').textContent = seconds ? String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0') : 'Late · Still deliverable';
    $('delivery-time-bar').style.width = clamp(seconds / current.deliverySeconds * 100, 0, 100) + '%';
    $('delivery-timer').classList.toggle('urgent', seconds < 30);
  }
  $('speed').textContent = String(Math.round(Math.abs(state.speed) * 3.6)).padStart(2, '0');
  $('speed-bar').style.width = Math.min(100, Math.abs(state.speed) / 23 * 100) + '%';
  $('ride-status').textContent = streetPlay.onFoot ? 'On foot · F to talk' : phone.isOpen ? 'Parked · Phone open' : state.cruise ? 'Auto-ride · Steer to take over' : state.speed < -0.4 ? 'Reversing' : Math.abs(state.speed) > 0.5 ? 'Riding · Watch the crossings' : 'P for phone · E at the door';
  $('cruise-button').innerHTML = (state.cruise ? 'Take control' : 'Auto-ride') + ' <kbd>R</kbd>';
  $('cruise-button').classList.toggle('active', state.cruise);
  $('cash').textContent = '¥' + work.money.toFixed(2);
  $('completed').textContent = 'Delivered: ' + work.delivered;
  $('bag').textContent = 'Meals ' + work.orders.filter(o => o.status === 'delivering').length + ' / 2';
  $('rating').textContent = 'Rating ' + Number(work.rating).toFixed(1);
  $('task-switch').hidden = work.orders.length < 2;
  const eligible = eligibleOrder();
  $('interaction').hidden = !eligible || state.mode !== 'playing' || phone.isOpen;
  if (eligible) {
    const waiting = eligible.status === 'waiting';
    $('interaction-text').textContent = Math.abs(state.speed) > 2.4 ? 'Brake to a stop' : eligible.status === 'delivering' ? 'Hand over meal' : eligible.status === 'ready' ? 'Confirm pickup' : waiting ? 'Preparing · ' + Math.max(0, Math.ceil(eligible.readyAt - state.time)) + 's' : 'Check in';
    $('interaction-place').textContent = targetFor(eligible).name;
    // At a corner the assist may briefly slow to walking speed, then
    // accelerate toward the door. Offer the handoff once it has parked.
    $('interact-button').disabled = Math.abs(state.speed) > 2.4 || waiting || state.cruise;
  }
  const minutes = (17 * 60 + 42 + Math.floor(dayClock / 6)) % (24 * 60);
  const clock = night ? '20:16' : String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  $('clock').textContent = clock;
  const district = waterfront?.districtAt(state.x, state.z) || city.districtAt?.(state.x, state.z) || region.title;
  $('district').textContent = district + ' · ' + life.weather.name;
  document.querySelector('#world-status span:last-child').textContent = realMap ? city.nearestRoad(state).road?.name || region.title : 'Qinghe Road closed · Detour in effect';
  $('weather-status').textContent = state.signal?.phase === 'red' ? 'Red light · ' + Math.ceil(state.signal.secondsLeft) + 's'
    : state.signal?.phase === 'amber' ? 'Amber light · Slow down'
    : life.weather.name + ((life.weather.rain || 0) > 0.1 ? ' · Wet roads' : ' · Dry roads');
  const unread = work.messages.filter(m => !m.read).length;
  $('phone-badge').hidden = !unread; $('phone-badge').textContent = unread > 9 ? '9+' : unread;
  $('phone-status').textContent = unread ? unread + ' unread' : work.offers.length ? work.offers.length + (work.offers.length === 1 ? ' offer' : ' offers') : 'Map & orders';
  $('map-distance').textContent = place ? Math.ceil(distanceTo(place)) + ' m' : '';
  // Avoid rebuilding the hidden inbox and forcing layout while moving.
  // openPhone performs a synchronous refresh before the next paint.
  if (phone.isOpen) phone.setData({ clock, battery: state.battery, online: work.online, money: work.money, delivered: work.delivered, rating: work.rating, offers: work.offers, orders: work.orders, messages: work.messages, completed: work.completed, selectedId: current?.id, now: state.time, placesById: places, speed: state.speed, weather: life.weather.name });
  streetPlay.refresh(state.mode === 'playing' && !incidents.active && !tour.active && !cars.active && !fight.active, phone.isOpen);
  updateSpaceUI();
  action.refresh();
  const parkedVehicles=[
    ...scooters.stats(street.mobile).others.filter(b=>b.claimed),
    ...cars.stats().parked
  ];
  drawMap(parkedVehicles);
  rider.setPhoneMap($('minimap'));
  if (phone.isOpen) phone.drawMap({ places: [...city.locations, ...mapLandmarks], colliders: city.colliders, route: path, rider: state, target: place, waypoint:state.waypoint, closures: life.closures, districts: city.districts, waterfront: !realMap, streets: street.actors, parked: streetPlay.parked, parkedVehicles, geography: region.data, bounds: city.bounds });
}

function drawMap(parkedVehicles) {
  const size = 360, scale = size / (CITY.max - CITY.min + 16), map = n => (n - CITY.min + 8) * scale;
  const coords = realMap ? mapProjection(city.bounds,size) : {x:map,z:map};
  if (realMap) { districtBase(mctx,region.data,size); }
  else {
  mctx.fillStyle = '#19333e'; mctx.fillRect(0, 0, size, size);
  mctx.fillStyle = '#568d99'; mctx.fillRect(map(212), 0, size - map(212), size);
  mctx.fillStyle = '#36515a';
  for (const box of city.colliders) mctx.fillRect(map(box.minX), map(box.minZ), (box.maxX - box.minX) * scale, (box.maxZ - box.minZ) * scale);
  mctx.strokeStyle = '#7e989b55'; mctx.lineWidth = 9;
  for (const road of CITY.roads) {
    mctx.beginPath(); mctx.moveTo(map(road), 0); mctx.lineTo(map(road), size); mctx.stroke();
    mctx.beginPath(); mctx.moveTo(0, map(road)); mctx.lineTo(size, map(road)); mctx.stroke();
  }
  }
  if (path.length) {
    mctx.strokeStyle = '#f2be81'; mctx.lineWidth = 2.5; mctx.beginPath();
    path.forEach((p, i) => i ? mctx.lineTo(coords.x(p.x), coords.z(p.z)) : mctx.moveTo(coords.x(p.x), coords.z(p.z))); mctx.stroke();
  }
  for (const place of [...city.locations, ...mapLandmarks]) {
    mctx.fillStyle = place.id === target()?.id ? '#ffc58c' : place.type === 'restaurant' ? '#dba77e' : '#97bdb0';
    mctx.beginPath(); mctx.arc(coords.x(place.x), coords.z(place.z), place.id === target()?.id ? 5 : 2.5, 0, Math.PI * 2); mctx.fill();
  }
  for (const closure of life.closures) {
    mctx.fillStyle = '#f29366'; mctx.fillRect(map(closure.minX), map(closure.minZ), Math.max(5, (closure.maxX - closure.minX) * scale), Math.max(5, (closure.maxZ - closure.minZ) * scale));
  }
  for (const actor of street.actors) {
    mctx.fillStyle = '#b3e4de'; mctx.beginPath(); mctx.arc(coords.x(actor.x), coords.z(actor.z), 1.8, 0, Math.PI * 2); mctx.fill();
  }
  for (const vehicle of parkedVehicles) {
    mctx.strokeStyle=vehicle.id==='home'?'#ffad5c':vehicle.variant?'#b7ecd4':'#82dbff';mctx.lineWidth=2;
    mctx.strokeRect(coords.x(vehicle.x)-4,coords.z(vehicle.z)-4,8,8);
  }
  if (streetPlay.parked) {
    const p = streetPlay.parked; mctx.strokeStyle = '#ffe4a6'; mctx.lineWidth = 2;
    mctx.strokeRect(coords.x(p.x) - 3, coords.z(p.z) - 3, 6, 6);
  }
  mctx.save(); mctx.translate(coords.x(state.x), coords.z(state.z)); mctx.rotate(-state.heading);
  mctx.shadowColor = '#fff9e0'; mctx.shadowBlur = 7;
  mctx.fillStyle = '#fff6db'; mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(-5, 5); mctx.lineTo(0, 2); mctx.lineTo(5, 5); mctx.closePath(); mctx.fill(); mctx.restore();
}

function updateMusic() {
  const music=phone.stats();
  const pill=$('on-air');
  pill.hidden=state.mode!=='playing'||phone.isOpen||!music.playing||tour.active||incidents.active||fight.active;
  if(!pill.hidden && $('now-title').textContent!==music.title){
    $('now-title').textContent=music.title;
    pill.title=music.title+' · '+music.artist;
  }
}
function updatePreferences(){
  $('stability-button').setAttribute('aria-pressed',String(steady));
  $('steady-state').textContent=steady?'On':'Off';
  $('voice-button').setAttribute('aria-pressed',String(voices.enabled));
  $('voice-label').textContent=voices.enabled?'Voices on':'Voices off';
  $('voice-button').title=voices.enabled?'Mute NPC voices':'Unmute NPC voices';
}
function initAudio() {
  if (audioContext) return;
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  motor = audioContext.createOscillator(); motor.type = 'triangle';
  motorGain = audioContext.createGain(); motorGain.gain.value = 0;
  const filter = audioContext.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 400;
  motor.connect(filter); filter.connect(motorGain); motorGain.connect(audioContext.destination); motor.start();
  const buffer = audioContext.createBuffer(1, audioContext.sampleRate * 2, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.4;
  const noise = audioContext.createBufferSource(); noise.buffer = buffer; noise.loop = true;
  const windFilter = audioContext.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = 500;
  windGain = audioContext.createGain(); windGain.gain.value = 0;
  noise.connect(windFilter); windFilter.connect(windGain); windGain.connect(audioContext.destination); noise.start();
}
function toggleAudio() {
  try {
    initAudio(); audioOn = !audioOn;
    audioOn ? audioContext.resume() : audioContext.suspend();
    $('audio-button').setAttribute('aria-pressed', String(audioOn));
    $('audio-button').setAttribute('aria-label', audioOn ? 'Mute city sounds' : 'Enable city sounds');
    $('audio-button').innerHTML = '♫ <span>' + (audioOn ? 'Sound on' : 'Sound off') + '</span>';
  } catch { notify('Audio unavailable', 'You can keep playing.'); }
}
function playChime(notes) {
  if (!audioOn || !audioContext) return;
  notes.forEach((note, i) => {
    const tone = audioContext.createOscillator(), gain = audioContext.createGain(), t = audioContext.currentTime + i * 0.09;
    tone.frequency.value = note; gain.gain.setValueAtTime(0.0001, t); gain.gain.exponentialRampToValueAtTime(0.065, t + 0.01); gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    tone.connect(gain); gain.connect(audioContext.destination); tone.start(t); tone.stop(t + 0.31);
  });
}

// The OpenGame browser runner reads a snapshot and sends normal player actions.
// Simulation state and time remain owned by the live delivery and street systems.
function exposePlaytest() {
  function getState() {
    const player = { x: state.x, z: state.z, heading: state.heading, speed: state.speed, onFoot: streetPlay.onFoot&&!cars.active,
      vehicle:cars.active?'car':streetPlay.onFoot?null:'scooter',connected: true };
    const item = order(), destination = target(), active = streetPlay.active;
    return {
      selfId: 'rider', players: { rider: player }, player, mapId: region.id, layer: region.layer,
      phase: state.mode, time: state.time, cruise: state.cruise, phoneOpen: phone.isOpen,
      fallen:incidents.active, canRecover:incidents.ready,
      inCar:cars.active,car:cars.variant,combat:fight.active,knockedDown:fight.down,scooter:scooters.id,
      reputation:streetPlay.reputation,
      interior:tour.stats(), firstPerson, entrance:tour.active?null:tour.door(state)?.id ?? null,
      order: item ? {id:item.id,status:item.status,restaurantId:item.restaurantId,customerId:item.customerId} : null,
      offers: dispatch.state.offers.map(o => ({id:o.id,title:o.title})),
      target: destination ? {id:destination.id,name:destination.name,x:destination.x,z:destination.z} : null,
      distance: destination ? distanceTo(destination) : null, routeMetres: routeLength(path), bagCount: dispatch.state.bagCount,
      delivered: dispatch.state.delivered, money: dispatch.state.money, parked: streetPlay.parked ? {...streetPlay.parked} : null,
      activeEncounter: active ? {actorId:active.actorId,role:active.role,phase:active.phase,choices:active.choices.map(c=>({...c}))} : null,
    };
  }
  function sendAction(input) {
    const a = typeof input === 'string' ? {type:input} : input;
    if (!a || typeof a.type !== 'string') return false;
    if (state.mode === 'intro') {
      if (a.type !== 'start' && a.type !== 'explore') return false;
      reset(true,a.type==='explore'); return true;
    }
    if (a.type === 'resume' && state.mode === 'paused') { resume(); return true; }
    if (state.mode !== 'playing') return false;
    if (incidents.active) {
      if (a.type==='recover' && incidents.ready) { recover(); return !incidents.active; }
      if (a.type==='pause') { pause(); return true; }
      return false;
    }
    if (streetPlay.active) {
      if (a.type !== 'choice' || !streetPlay.active.choices.some(c=>c.id === a.id)) return false;
      streetPlay.choose(a.id); return true;
    }
    switch (a.type) {
      case 'car': return useVehicle('car');
      case 'scooter': return useVehicle('bike');
      case 'punch': return action.available()&&streetPlay.onFoot&&!cars.active&&fight.punch(a.id,cameraAngle);
      case 'guard': action.guard(!!a.held);return true;
      case 'door': return useDoor();
      case 'view': firstPerson=!firstPerson;return true;
      case 'exit': if(tour.active) {recover();return true;}return false;
      case 'phone': phone.isOpen ? closePhone() : openPhone(); return true;
      case 'accept': return phone.isOpen && phoneAction('accept',a.id).ok;
      case 'interact': return interact().ok;
      case 'cruise': toggleCruise(); return state.cruise;
      case 'mount': return toggleMount();
      case 'talk': if(phone.isOpen||cars.active||fight.active)return false;if(tour.active){tour.talk(state);return true;}return streetPlay.startNearby();
      case 'pause': pause(); return true;
      default: return false;
    }
  }
  function runSelfTests() {
    const {x,z,heading,speed} = state, work = dispatch.state;
    const first = places.r1;
    const reachable = city.locations.every(p => p === first || roadRoute(first,p).length >= 2);
    return {
      finitePosition: {pass:[x,z,heading,speed].every(Number.isFinite)},
      connectedStops: {pass:city.locations.length === 7 && reachable,detail:region.title},
      dispatchCapacity: {pass:work.orders.length <= 3 && work.bagCount <= 2 && Number.isFinite(work.money)},
      streetSession: {pass:!streetPlay.active || (streetPlay.onFoot && !phone.isOpen)},
      collisionScene: {pass:physics.stats().staticTargets > 0},
      activePhysics: {pass:physics.stats().steps>0 && physics.stats().sensors===city.locations.length &&
        streetProps.snapshot().every(p=>Number.isFinite(p.x+p.y+p.z+p.speed))},
    };
  }
  window.__omGame = {
    getTargets:action.targets,
    getState,sendAction,runSelfTests,getCrowd:crowd.snapshot,getProps:streetProps.snapshot,
    getDestruction:incidents.snapshot,
    getStats: () => ({
      fps:perf.fps,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
      crowd:crowd.stats(), ...runtime.stats(), ...feedback.stats(), scooter:{...driving.pose},
      roadGrip:life.weather.grip, rain:life.weather.rain, tyreMarks:tyreTracks.count,
      population:life.populationStats?.(), streetscape:city.streetscape?.stats?.(),
      voices:voices.stats(),phone:phone.stats(),camera:{steady,mode:motion.mode,
        x:camera.position.x,y:camera.position.y,z:camera.position.z,heading:cameraAngle,
        subject:{...motion.view},renderScale:renderer.getPixelRatio(),quality:graphicsName()},
      fight:fight.stats(), cars:cars.stats(), scooters:scooters.stats(street.mobile),
      interior:tour.stats(),visits:tour.visits,liftTrips:tour.liftTrips,mirrorFrames:cockpit.refreshes,
      entrances:city.locations.length+(city.streetscape?.entrances?.length??0),
      wardrobe:{active:fitting.active,profile:{...looks.current},slots:looks.slots.map(p=>p?{...p}:null)},
      ...incidents.stats(streetPlay.onFoot ? streetPlay.secondaryMotion : rider.secondaryMotion),
    }),
  };
}

function useVehicle(kind) {
  const ok=action.vehicle(kind);
  updateUI();return ok;
}
function toggleMount(){
  if(!action.available()||tour.active||fight.locked)return false;
  if(cars.active)return useVehicle('car');
  const ok=streetPlay.toggleMount();
  updateUI();return ok;
}
function editLook() {
  if (fitting.active||incidents.active||fight.active||streetPlay.active||cars.active||phone.isOpen)return;
  returnToRide=state.mode==='playing';
  if(returnToRide)pause();
  clearInput();fitting.open();
}
function wireInput() {
  $('studio-start').addEventListener('click',editLook);
  $('resume-button').before($('studio-pause'));
  $('studio-pause').addEventListener('click',editLook);
  $('audio-button').before($('voice-button'));
  $('resume-button').before($('stability-button'));
  $('stability-button').addEventListener('click',()=>{
    steady=!steady;
    try {localStorage.setItem('courier.steady',steady?'on':'off');}catch{}
    updatePreferences();
  });
  $('voice-button').addEventListener('click',()=>{
    voices.setEnabled(!voices.enabled);
    try {localStorage.setItem('courier.voice',voices.enabled?'on':'off');}catch{}
    updatePreferences();
  });
  $('on-air').addEventListener('click',()=>{
    if (cars.active && Math.abs(state.speed)>2.4) {
      notify('Tide Music','K to pause, L to skip. Park to open your phone.',3);
    } else openPhone('music');
  });
  const actions=document.createElement('div');
  actions.id='context-actions';
  actions.append($('interaction'),$('door-button'),$('talk-prompt'),$('use-bike'),$('use-car'));
  $('hud').append(actions);
  document.querySelector('.top-actions').prepend($('view-button'));
  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if(fitting.active || event.target.closest?.('#fitting-room'))return;
    if (key==='i'&&!phone.isOpen&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!$('map-credits').open){
      event.preventDefault();editLook();return;
    }
    if (state.mode === 'intro' || $('map-credits').open) return;
    if (incidents.active && state.mode==='playing') {
      if (key==='escape' || key==='t') {
        event.preventDefault();
        if (!event.repeat) key==='escape' ? pause() : recover();
      }
      return;
    }
    if (streetPlay.active && state.mode === 'playing') {
      if (key === 'escape' || /^[1-3]$/.test(key)) {
        event.preventDefault();
        if (!event.repeat) { const choice = key === 'escape' ? 'leave' : streetPlay.active.choices[Number(key) - 1]?.id; if (choice) streetPlay.choose(choice); }
      } else if (key === 'tab') {
        const buttons = [...$('street-options').querySelectorAll('button')];
        event.preventDefault(); buttons[(buttons.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      }
      return;
    }
    if(phone.isOpen&&!['escape','m','p','k','l'].includes(key))return;
    if(state.mode==='playing' && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
      if(key==='k'||key==='l'){
        event.preventDefault();
        if(key==='k')phone.musicToggle();else phone.musicNext();
        return;
      }
    }
    // Space always brakes a moving scooter, including just after clicking
    // sound or camera controls. Enter still activates the focused button.
    if (event.target instanceof HTMLButtonElement && (key === 'enter' ||
      (key === ' ' && (state.mode !== 'playing' || phone.isOpen || (streetPlay.onFoot && !cars.active))))) return;
    if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', ' ', 'e', 'r', 't', 'q', 'm', 'n', 'p', 'f', 'g', 'y', 'b', 'v', 'x', 'z', 'escape'].includes(key)) return;
    event.preventDefault();
    if (key === 'escape' && !event.repeat) { if (phone.isOpen) closePhone(); else state.mode === 'paused' ? resume() : pause(); return; }
    if (state.mode !== 'playing') return;
    if (!event.repeat && key === 'p') { phone.isOpen ? closePhone() : openPhone(); return; }
    if (!event.repeat && key === 'm') { openPhone('map'); return; }
    if (phone.isOpen) return;
    if (!event.repeat) {
      if (key === 'b') { useDoor(); return; }
      if (key === 'v') { firstPerson=!firstPerson;cameraPitch=0;updateSpaceUI();return; }
      if (key === 'x' || key === 'z') {useVehicle(key==='x'?'car':'bike');return;}
      if (key === 'f') { if(!fight.active&&!cars.active)tour.active?tour.talk(state):streetPlay.startNearby(); updateUI(); return; }
      if (key === 'g') { toggleMount(); return; }
      if (key === 'e') { if(!fight.active&&!cars.active)interact(); return; }
      if (key === 'r') toggleCruise();
      if (key === 't') recover();
      if (key === 'q') switchTask();
      if (key === 'n') toggleNight();
      if (key === 'y') toggleShower();
    }
    keys.add(key);
  });
  document.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', clearInput);
  $('world').addEventListener('contextmenu',event=>event.preventDefault());
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearInput(); pause(); } });
  $('world').addEventListener('pointerdown', event => {
    if (state.mode !== 'playing' || phone.isOpen || streetPlay.active) return;
    if (event.button!==0 && event.button!==2) return;
    state.arrivalView = null;
    if(event.button===2)action.guard(true);
    $('world').setPointerCapture(event.pointerId);
    pointer = { id:event.pointerId,x:event.clientX,y:event.clientY,button:event.button,drag:false };
  });
  $('world').addEventListener('pointermove', event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    if(!pointer.drag && Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)<5)return;
    pointer.drag=true;
    orbit -= (event.clientX - pointer.x) * 0.005;
    cameraPitch = clamp(cameraPitch + (event.clientY - pointer.y) * 0.015, -1.4, 5);
    pointer.x = event.clientX; pointer.y = event.clientY;
  });
  const releaseCamera = event => {
    if(pointer?.id!==event.pointerId)return;
    const click=pointer.button===0&&!pointer.drag&&event.type==='pointerup'&&
      Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)<5;
    pointer=null;action.guard(false);
    if(click)action.punchAt(event.clientX,event.clientY,cameraAngle);
  };
  $('world').addEventListener('lostpointercapture',releaseCamera);
  $('world').addEventListener('pointerup', releaseCamera); $('world').addEventListener('pointercancel', releaseCamera);
  $('world').addEventListener('wheel', event => {
    if (state.mode !== 'playing' || phone.isOpen || streetPlay.active) return;
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1);
    cameraZoom = clamp(cameraZoom * Math.exp(delta * 0.001), 0.42, 1.65);
  }, { passive: false });
  document.querySelectorAll('[data-drive],#mobile-boost').forEach(button => {
    button.addEventListener('pointerdown', event => {
      if (state.mode !== 'playing' || phone.isOpen || streetPlay.active) return;
      event.preventDefault(); button.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, button.dataset.drive || 'boost'); button.classList.add('pressed');
    });
    const release = event => { touches.delete(event.pointerId); button.classList.remove('pressed'); };
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  });
  $('start-button').addEventListener('click', () => reset(true));
  $('pause-button').addEventListener('click', pause);
  $('resume-button').addEventListener('click', resume);
  $('restart-button').addEventListener('click', () => reset(true));
  $('change-district').addEventListener('click', () => reset(false));
  $('explore-button').addEventListener('click', () => reset(true, true));
  $('quality-button').addEventListener('click', toggleQuality);
  $('photo-button').addEventListener('click', savePhoto);
  $('interact-button').addEventListener('click', () => interact());
  $('talk-button').addEventListener('click', () => { if(action.available()&&!fight.active&&!tour.active&&!cars.active)streetPlay.startNearby(); updateUI(); });
  $('mount-button').addEventListener('click', toggleMount);
  $('use-car').addEventListener('click',()=>useVehicle('car'));
  $('use-bike').addEventListener('click',()=>useVehicle('bike'));
  $('door-button').addEventListener('click',useDoor);
  $('leave-building').addEventListener('click',recover);
  $('view-button').addEventListener('click',()=>{firstPerson=!firstPerson;cameraPitch=0;updateSpaceUI();});
  $('cruise-button').addEventListener('click', toggleCruise);
  $('recover-button').addEventListener('click', recover);
  $('fall-recover').addEventListener('click',recover);
  $('switch-task').addEventListener('click', switchTask);
  $('phone-button').addEventListener('click', () => openPhone());
  $('map-button').addEventListener('click', () => openPhone('map'));
  $('audio-button').addEventListener('click', toggleAudio);
  window.addEventListener('resize', resizeScene);
}
function resizeScene() {
  life.setDetail(ultra && frameBudget.factor>=.82);
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  const maxPixels=ultra?6100000:visualQuality?3686400:1850000;
  const requested=ultra?Math.max(devicePixelRatio,1.42):devicePixelRatio;
  const base=Math.min(requested,ultra?2:visualQuality?1.75:1.18,Math.sqrt(maxPixels/(innerWidth*innerHeight)));
  const ratio=base*frameBudget.factor;
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth,innerHeight);
  composer.setPixelRatio(ratio);
  composer.setSize(innerWidth,innerHeight);
  const {width,height}=renderer.domElement;
  const resolution=Math.min(renderer.capabilities.maxTextureSize,ultra?4096:innerWidth<760?1024:2048);
  if(sun.shadow.mapSize.x!==resolution) {
    sun.shadow.map?.dispose();
    sun.shadow.map=null;
    sun.shadow.mapSize.set(resolution,resolution);
    sun.shadow.normalBias=ultra?.014:.026;
  }
  // Preserve native text and control resolution. Use a smaller target for
  // diffuse occlusion and glow, where high spatial frequencies are filtered.
  aoPass.enabled=visualQuality;
  const occlusion=ultra?.90:.70;
  aoPass.setSize(Math.ceil(width*occlusion),Math.ceil(height*occlusion));
  bloom.enabled=visualQuality;
  bloom.setSize(Math.ceil(width*.65),Math.ceil(height*.65));
  antiAlias.uniforms.resolution.value.set(1/width,1/height);
}
function frame(now) {
  const wallDt = Math.max(0, (now - lastFrame) / 1000);
  if (fitting.active) {
    lastFrame=now;
    renderer.info.reset();
    fitting.draw(Math.min(wallDt,.06));
    requestAnimationFrame(frame);
    return;
  }
  const dt = state.mode === 'paused' ? 0 : Math.min(.08,wallDt);
  lastFrame = now;
  if (state.mode === 'playing' && !phone.isOpen && frameBudget.update(wallDt)) resizeScene();
  if (state.mode !== 'paused') presentFrame(simulation.advance(wallDt,simulateStep),dt);
  runtime.beforeCamera(camera);
  updateCamera(dt);
  const pulse = runtime.tick(dt,{player:state,camera,mounted:state.mode === 'playing' && !streetPlay.onFoot && !incidents.active,rain:life.weather.rain});
  if (!steady) runtime.afterCamera(camera,pulse);
  const rain = life.weather.rain || 0;
  rider.headlight.intensity=night?5.8:.7+rain*1.15;
  const focus=!tour.active && motion.root?motion.view:state;
  city.streetscape?.update({night,rain,time:state.time,x:focus.x,z:focus.z,
    bodies:crowd.snapshot(),floorAt:physics.floorAt,fallen:incidents.active});
  atmosphere.update(state.time, night, rain);
  if (tour.active) tour.render(night,rain,state.time,dt);
  dayFog.set(night ? '#263851' : '#bbcbd1'); rainFog.set(night ? '#182f40' : '#879caa');
  dayFog.lerp(rainFog, rain * 0.6);
  scene.fog.color.lerp(dayFog, Math.min(1, dt * 2));
  scene.fog.density = 0.0022 + rain * 0.0023;
  sun.intensity = (night ? 0.33 : 3.46) * (1 - rain * 0.67);
  renderer.info.reset();
  drawScene();
  action.frame();
  perf.frames++; perf.seconds += Math.min(1, wallDt);
  if (perf.seconds > 2) {
    perf.fps = Math.round(perf.frames / perf.seconds);
    $('quality-button').title = 'High · Ultra · Smooth';
    $('world').dataset.fps = String(perf.fps);
    $('world').dataset.drawCalls = String(renderer.info.render.calls);
    $('world').dataset.triangles = String(renderer.info.render.triangles);
    perf.frames = 0; perf.seconds = 0;
  }
  requestAnimationFrame(frame);
}
window.addEventListener('error', event => {
  $('error-screen').hidden = false; $('error-message').textContent = event.message || 'Please reload the game.';
});
boot().catch(error => {
  console.error(error); $('error-screen').hidden = false;
  $('error-message').textContent = 'The game could not initialize. ' + error.message;
});
