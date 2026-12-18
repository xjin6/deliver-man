import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCharacter } from './character-model.js';
import { FRONT_AXLE, REAR_AXLE } from './physics/scooter.js';

const finite = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const tireRadius = 0.225, tireSection = 0.064;
const axleHeight = 0.31;
const frameOffset = tireRadius + tireSection - axleHeight;

// Local forward is -Z. The returned root stays under the driver's control.
export function createRider({ parked = false, livery = 'home', profile } = {}) {
  const group = new THREE.Group();
  group.name = 'delivery-rider';
  const chassis = new THREE.Group();
  chassis.name = 'scooter-chassis';
  chassis.position.y = frameOffset;
  group.add(chassis);

  const material = (color, properties = {}) => new THREE.MeshStandardMaterial({
    color, roughness: 0.58, metalness: 0.08, ...properties,
  });
  const m = {
    paint: new THREE.MeshPhysicalMaterial({color:'#216f69',roughness:.265,metalness:.35,clearcoat:.72,clearcoatRoughness:.17}),
    paintLight: material('#55978a', { roughness: 0.36, metalness: 0.25 }),
    black: material('#18272b', { roughness: 0.69 }),
    rubber: material('#161c21', { roughness: 0.94 }),
    rubberEdge: material('#303a40', { roughness: 0.88 }),
    chrome: material('#b6c9ce', { roughness: 0.24, metalness: 0.85 }),
    darkMetal: material('#3b4e55', { roughness: 0.45, metalness: 0.75 }),
    orange: material('#f5802e', { roughness: 0.65 }),
    orangeEdge: material('#d95e23', { roughness: 0.59 }),
    reflector: material('#fff0c0', { roughness: 0.25, metalness: 0.35 }),
    mirror: material('#b9dae2', { roughness: 0.12, metalness: 0.91 }),
    headlamp: material('#fff5cd', { emissive: '#ffe7a4', emissiveIntensity: 1.6, roughness: 0.2 }),
    tail: material('#f04b34', { emissive: '#d62013', emissiveIntensity: 0.7, roughness: 0.25 }),
    indicator: material('#ffb735', { emissive: '#ec811c', emissiveIntensity: 0.2, roughness: 0.26 }),
  };
  function fitting(parent, name, part) {
    const mount = new THREE.Group();
    mount.name = name;
    mount.userData.breakaway = part;
    parent.add(mount);
    return mount;
  }
  const accent = {bay:'#2698bd',market:'#c33332',loop:'#7659bb'}[livery];
  if (accent) {
    m.paint.color.set(livery==='bay'?'#1b3d60':livery==='market'?'#753c24':'#c8c6bc');
    m.paintLight.color.set(accent);
    m.orange.color.set(accent);
    m.orangeEdge.color.set(accent).multiplyScalar(.62);
  }
  const sphereGeometry = new THREE.SphereGeometry(1, 36, 22);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  function mesh(geometry, mat, parent = chassis) {
    const object = new THREE.Mesh(geometry, mat);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  }
  function box(size, position, mat, parent = chassis, rotation = null) {
    const bevel=parent===chassis&&Math.max(...size)>.18&&Math.min(...size)>.013;
    const object = mesh(bevel ? new RoundedBoxGeometry(...size,2,Math.min(.032,Math.min(...size)*.31)) : unitBox, mat, parent);
    if (!bevel) object.scale.set(...size);
    object.position.set(...position);
    if (rotation) object.rotation.set(...rotation);
    return object;
  }
  function oval(size, position, mat, parent = chassis) {
    const object = mesh(sphereGeometry, mat, parent);
    object.scale.set(...size);
    object.position.set(...position);
    return object;
  }
  function rod(from, to, radius, mat, parent = chassis, radiusTop = radius) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const delta = b.clone().sub(a);
    const object = mesh(new THREE.CylinderGeometry(radiusTop, radius, delta.length(), 10), mat, parent);
    object.position.copy(a.add(b).multiplyScalar(0.5));
    object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return object;
  }
  function ring(radius, tube, position, mat, parent = chassis) {
    const object = mesh(new THREE.TorusGeometry(radius, tube, 8, 32), mat, parent);
    object.rotation.y = Math.PI / 2;
    object.position.set(...position);
    return object;
  }

  const tireGeometry = new THREE.TorusGeometry(tireRadius, tireSection, 12, 36);
  const wheelGroups = [];
  function wheel(parent, position) {
    const rotating = new THREE.Group();
    rotating.name = wheelGroups.length ? 'rear-wheel' : 'front-wheel';
    rotating.position.set(...position);
    parent.add(rotating);
    wheelGroups.push(rotating);
    const tire = mesh(tireGeometry, m.rubber, rotating);
    tire.rotation.y = Math.PI / 2;
    for (const side of [-1, 1]) {
      ring(0.226, 0.009, [side * 0.056, 0, 0], m.rubberEdge, rotating);
      ring(0.194, 0.014, [side * 0.042, 0, 0], m.chrome, rotating);
      for (let i = 0; i < 8; i++) {
        const angle = i / 8 * Math.PI * 2;
        rod([side * 0.045, 0, 0], [side * 0.042, Math.cos(angle) * 0.191, Math.sin(angle) * 0.191], 0.008, m.darkMetal, rotating);
      }
    }
    rod([-0.085, 0, 0], [0.085, 0, 0], 0.081, m.darkMetal, rotating);
    rod([-0.091, 0, 0], [-0.08, 0, 0], 0.038, m.chrome, rotating);
    rod([0.08, 0, 0], [0.091, 0, 0], 0.038, m.chrome, rotating);
    const brake = mesh(new THREE.RingGeometry(0.092, 0.153, 24), m.chrome, rotating);
    brake.rotation.y = Math.PI / 2;
    brake.position.x = 0.071;
    brake.material = m.chrome;
    // Small dark holes suggest a ventilated brake rotor without a heavy mesh.
    for (let i = 0; i < 10; i++) {
      const angle = i / 10 * Math.PI * 2;
      oval([0.002, 0.010, 0.010], [0.074, Math.sin(angle) * 0.126, Math.cos(angle) * 0.126], m.darkMetal, rotating);
    }
    return rotating;
  }

  // A broad extruded arch reads as a scooter mudguard, rather than a thin wire.
  const fenderShape = new THREE.Shape();
  const outer = 0.328, inner = 0.303;
  fenderShape.moveTo(outer, 0);
  for (let i = 1; i <= 20; i++) {
    const angle = i / 20 * Math.PI;
    fenderShape.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
  }
  for (let i = 20; i >= 0; i--) {
    const angle = i / 20 * Math.PI;
    fenderShape.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
  }
  fenderShape.closePath();
  const fenderGeometry = new THREE.ExtrudeGeometry(fenderShape, {
    depth: 0.175, steps: 1, bevelEnabled: true, bevelSize: 0.005,
    bevelThickness: 0.005, bevelSegments: 1, curveSegments: 18,
  });
  fenderGeometry.translate(0, 0, -0.0875);
  fenderGeometry.rotateY(Math.PI / 2);
  function fender(parent, position, mat) {
    const object = mesh(fenderGeometry, mat, parent);
    object.position.set(...position);
    object.userData.crumple = true;
  }

  const frontSteering = new THREE.Group(), fork = new THREE.Group();
  frontSteering.position.set(0, axleHeight, -FRONT_AXLE);
  frontSteering.add(fork);
  chassis.add(frontSteering);
  wheel(fork, [0, 0, 0]);
  fender(fitting(fork,'front-mudguard','mudguard'), [0, 0, 0], m.paint);
  box([0.055, 0.095, 0.09], [0.095, 0.075, -0.10], m.orangeEdge, fork);
  for (const side of [-1, 1]) {
    rod([side * 0.105, 0, 0], [side * 0.105, 0.36, 0.09], 0.026, m.chrome, fork);
    rod([side * 0.105, 0.16, 0.041], [side * 0.105, 0.46, 0.12], 0.033, m.paint, frontSteering);
  }
  rod([-0.105, 0.46, 0.12], [0.105, 0.46, 0.12], 0.034, m.darkMetal, frontSteering);
  const rearHub = new THREE.Group(), swingarm = new THREE.Group(), shocks = new THREE.Group();
  chassis.add(rearHub, swingarm, shocks);
  swingarm.position.set(0, 0.45, 0.16);
  shocks.position.set(0, 0.78, 0.42);
  wheel(rearHub, [0, axleHeight, -REAR_AXLE]);
  fender(rearHub, [0, axleHeight, -REAR_AXLE], m.paint);

  // Chassis, rear motor cover, shocks, and textured footboards.
  for (const side of [-1, 1]) {
    rod([side * 0.12, -0.11, 0.51], [side * 0.17, 0, 0], 0.043, m.darkMetal, swingarm);
    rod([side * 0.145, -0.43, 0.26], [side * 0.18, 0, 0], 0.019, m.chrome, shocks);
    rod([side * 0.145, -0.33, 0.2], [side * 0.18, 0, 0], 0.032, m.black, shocks);
    for (let i = 0; i < 6; i++) {
      const t = i / 6;
      const spring = mesh(new THREE.TorusGeometry(0.033, 0.007, 6, 10), m.chrome, shocks);
      spring.position.set(side * (0.145 + 0.035 * t), -0.31 + 0.23 * t, 0.19 - 0.16 * t);
      spring.rotation.x = Math.PI / 2;
    }
  }
  oval([0.26, 0.20, 0.33], [0, 0.64, 0.37], m.paint).userData.crumple = true;
  box([0.51, 0.075, 0.82], [0, 0.405, -0.01], m.paint);
  box([0.53, 0.024, 0.68], [0, 0.459, -0.025], m.black);
  for (const side of [-1, 1]) {
    box([0.036, 0.022, 0.76], [side * 0.252, 0.447, -0.02], m.chrome);
    for (let i = 0; i < 8; i++) box([0.19, 0.008, 0.012], [side * 0.13, 0.478, -0.31 + i * 0.073], m.rubberEdge);
  }
  box([0.39, 0.10, 0.44], [0, 0.555, 0.21], m.black);
  rod([0, 0.46, 0.28], [0, 0.89, 0.24], 0.074, m.darkMetal);
  oval([0.255, 0.072, 0.315], [0, 0.935, 0.19], m.black);
  oval([0.234, 0.047, 0.287], [0, 0.968, 0.19], m.rubberEdge);

  const frontPanel = oval([0.238, 0.35, 0.145], [0, 0.83, -0.48], m.paint);
  frontPanel.rotation.x = -0.18;
  frontPanel.userData.crumple = true;
  const centrePanel = oval([0.080, 0.28, 0.018], [0, 0.85, -0.624], m.paintLight);
  centrePanel.rotation.x = -0.18;
  centrePanel.userData.crumple = true;
  rod([0, 0.50, -0.61], [0, 1.13, -0.51], 0.033, m.chrome);
  for (const side of [-1, 1]) {
    oval([0.035, 0.048, 0.027], [side * 0.188, 0.9, -0.58], m.indicator);
    box([0.013, 0.16, 0.010], [side * 0.185, 0.72, -0.58], m.reflector, chassis, [-0.16, 0, 0]);
  }

  const handlebars = new THREE.Group();
  handlebars.name = 'scooter-handlebars';
  handlebars.position.set(0, 1.15, -0.51);
  chassis.add(handlebars);
  rod([-0.34, 0, 0], [0.34, 0, 0], 0.022, m.chrome, handlebars);
  for (const side of [-1, 1]) {
    rod([side * 0.25, 0, 0], [side * 0.35, 0, 0], 0.029, m.black, handlebars);
    rod([side * 0.255, -0.008, -0.024], [side * 0.34, -0.016, -0.041], 0.010, m.chrome, handlebars);
    box([0.065, 0.038, 0.06], [side * 0.225, 0, 0], m.darkMetal, handlebars);
    box([0.018, 0.012, 0.016], [side * 0.225, 0.025, -0.005], side < 0 ? m.indicator : m.tail, handlebars);
    const mirror = fitting(handlebars, side < 0 ? 'left-mirror' : 'right-mirror', 'mirror');
    rod([side * 0.22, 0.015, -0.006], [side * 0.36, 0.185, -0.04], 0.011, m.chrome, mirror);
    oval([0.070, 0.044, 0.018], [side * 0.367, 0.20, -0.04], m.black, mirror);
    oval([0.059, 0.035, 0.009], [side * 0.367, 0.20, -0.021], m.mirror, mirror);
  }
  box([0.13, 0.026, 0.08], [0, 0.028, -0.026], m.black, handlebars, [0.22, 0, 0]);
  box([0.094, 0.006, 0.051], [0, 0.047, -0.024], m.mirror, handlebars, [0.22, 0, 0]);
  // A phone clipped beside the instruments gives the rider a navigation screen.
  box([0.065, 0.115, 0.018], [-0.115, 0.095, 0.024], m.black, handlebars, [-0.5, 0, 0]);
  const phoneScreenMaterial = new THREE.MeshBasicMaterial({ color: '#d5eddf' });
  box([0.048, 0.086, 0.005], [-0.115, 0.098, 0.036], phoneScreenMaterial, handlebars, [-0.5, 0, 0]);
  let phoneTexture;
  function setPhoneMap(canvas) {
    if (!phoneTexture) {
      phoneTexture = new THREE.CanvasTexture(canvas);
      phoneTexture.colorSpace = THREE.SRGBColorSpace;
      phoneScreenMaterial.map = phoneTexture;
      phoneScreenMaterial.color.set('#ffffff');
      phoneScreenMaterial.needsUpdate = true;
    }
    phoneTexture.needsUpdate = true;
  }

  oval([0.108, 0.092, 0.066], [0, 0.975, -0.625], m.chrome).userData.crumple = true;
  oval([0.084, 0.067, 0.022], [0, 0.975, -0.678], m.headlamp).userData.crumple = true;
  const light = new THREE.SpotLight('#ffedc3', .75, 11.0, Math.PI / 6, 0.78, 2);
  light.position.set(0, 0.97, -0.705);
  light.castShadow = false;
  const lightTarget = new THREE.Object3D();
  lightTarget.position.set(0, 0.08, -5);
  if (!parked) chassis.add(light, lightTarget);
  light.target = lightTarget;
  box([0.19, 0.047, 0.045], [0, 0.73, 0.91], m.tail);
  for (const side of [-1, 1]) oval([0.045, 0.032, 0.025], [side * 0.225, 0.75, 0.79], m.indicator);
  box([0.15, 0.08, 0.016], [0, 0.626, 0.905], m.reflector, chassis, [-0.14, 0, 0]);
  box([0.085, 0.008, 0.007], [0, 0.632, 0.916], m.darkMetal);
  const stand = new THREE.Group();
  stand.name = 'scooter-stand';
  stand.position.set(-0.15, 0.43, 0.08);
  chassis.add(stand);
  rod([0, 0, 0], [-0.145, -0.38, 0.08], 0.014, m.darkMetal, stand);
  box([0.054, 0.012, 0.076], [-0.145, -0.38, 0.08], m.black, stand);
  stand.rotation.x = parked ? 0 : -1.3;

  // Rear rack and insulated delivery box: zipper, lid, straps and reflectors.
  for (const side of [-1, 1]) {
    rod([side * 0.20, 0.68, 0.38], [side * 0.27, 0.98, 0.92], 0.018, m.darkMetal);
    rod([side * 0.26, 0.98, 0.37], [side * 0.26, 0.98, 0.95], 0.018, m.chrome);
  }
  for (const z of [0.4, 0.64, 0.93]) rod([-0.27, 0.98, z], [0.27, 0.98, z], 0.016, m.chrome);
  // The insulated case is a first-contact surface on a low-side, not
  // rigid frame trim. Keep the actual shell out of the static merge so a
  // ground strike at its lower corner can deform it independently.
  const cargo=box([0.606, 0.53, 0.53], [0, 1.265, 0.67], m.orange);
  cargo.name='scooter-cargo-case';
  cargo.userData.crumple=true;
  box([0.625, 0.048, 0.548], [0, 1.545, 0.67], m.orangeEdge);
  box([0.599, 0.035, 0.522], [0, 1.568, 0.67], m.orange);
  box([0.614, 0.015, 0.54], [0, 1.489, 0.67], m.black);
  box([0.615, 0.022, 0.542], [0, 1.012, 0.67], m.orangeEdge);
  for (const side of [-1, 1]) {
    box([0.024, 0.44, 0.016], [side * 0.256, 1.245, 0.944], m.orangeEdge);
    box([0.018, 0.042, 0.023], [side * 0.256, 1.461, 0.95], m.chrome);
    box([0.010, 0.035, 0.40], [side * 0.311, 1.10, 0.67], m.reflector);
    box([0.010, 0.039, 0.062], [side * 0.311, 1.19, 0.46], m.black);
  }
  box([0.51, 0.035, 0.011], [0, 1.10, 0.944], m.reflector);
  box([0.064, 0.056, 0.02], [0, 1.459, 0.954], m.black);
  // Insulation piping, stitched webbing, corner feet and two sprung catches.
  for (const side of [-1,1]) {
    for(const depth of [.421,.917]) {
      rod([side*.299,1.029,depth],[side*.299,1.49,depth],.011,m.orangeEdge);
      box([.047,.067,.054],[side*.289,1.033,depth],m.darkMetal);
    }
    box([.034,.427,.016],[side*.25,1.248,.946],m.black);
    box([.027,.421,.017],[side*.25,1.248,.948],m.darkMetal);
    box([.055,.075,.023],[side*.25,1.436,.964],m.black);
    box([.037,.031,.015],[side*.25,1.441,.981],m.chrome);
    box([.031,.005,.009],[side*.25,1.449,.991],m.darkMetal);
    for(let k=0;k<11;k++) box([.008,.013,.003],[side*.25,1.138+k*.022,.958],m.orangeEdge);
    for(let k=0;k<6;k++) box([.047,.013,.005],[side*(.031+k*.036),1.065,.95],m.reflector,chassis,[0,0,-side*.53]);
    box([.015,.08,.071],[side*.309,1.45,.468],m.darkMetal);
  }
  rod([-0.085, 1.590, 0.67], [-0.085, 1.625, 0.67], 0.014, m.black);
  rod([0.085, 1.590, 0.67], [0.085, 1.625, 0.67], 0.014, m.black);
  rod([-0.085, 1.625, 0.67], [0.085, 1.625, 0.67], 0.014, m.black);

  // This local canvas supplies a clean, original sign without external assets.
  if (typeof document !== 'undefined') {
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 256;
    const label = labelCanvas.getContext('2d');
    if (label) {
      label.fillStyle = accent || '#ed7628'; label.fillRect(0, 0, 512, 256);
      label.strokeStyle='#ffcb86';label.lineWidth=3;label.setLineDash([8,6]);label.strokeRect(5,5,502,246);
      label.setLineDash([]);
      label.fillStyle = '#fff6dd'; label.textAlign = 'center';
      label.font = '900 italic 65px "PingFang SC", "Microsoft YaHei", sans-serif';
      const badge={home:'青 禾 快 送',bay:'海 湾 速 递',market:'飞 驰 配 送',loop:'闪 送 骑 手'};
      label.fillText(badge[livery], 256, 120, 442);
      label.font = '700 24px sans-serif'; label.fillText(accent ? 'EXPRESS  /  '+livery.toUpperCase() : 'ALLEY DELIVERY  /  01', 256, 169);
      label.fillRect(62, 196, 388, 7);
      for(let i=0;i<8500;i++) {
        const a=Math.sin(i*53.71),b=Math.cos(i*139.04);
        label.fillStyle=i%2?'#ffd3a43b':'#88411e42';
        label.fillRect((a+1)*256,(b+1)*128,1.6,1.7);
      }
      const texture = new THREE.CanvasTexture(labelCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const signMaterial = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0.0 });
      const rearSign = mesh(new THREE.PlaneGeometry(0.438, 0.219), signMaterial);
      rearSign.position.set(0, 1.29, 0.941);
      for (const side of [-1, 1]) {
        const sign = mesh(new THREE.PlaneGeometry(0.38, 0.19), signMaterial);
        sign.position.set(side * 0.307, 1.31, 0.67);
        sign.rotation.y = side * Math.PI / 2;
      }
    }
  }

  let person = parked ? null : createCharacter({ role: 'player', seated: true,profile });
  if (person) chassis.add(person.group);
  const ridePose = { pitch: 0, roll: 0, barAngle: 0, impact: 0 };
  let lastTime;
  let wheelAngle = 0;
  let lean = 0;
  let steerAngle = 0;
  let roadPitch = 0, roadHeight = 0;

  function suspension(bank, pitch, heave, frontTravel, rearTravel) {
    // The frame rotates about its origin. Compensate for the arc of each hub
    // so the rounded tyre tread stays on the road, even when leaned over.
    const vertical = Math.cos(pitch) * Math.cos(bank);
    chassis.rotation.set(pitch, 0, bank);
    chassis.position.y = frameOffset + heave + axleHeight * (1 - vertical) - tireRadius * (1 - Math.cos(bank));
    fork.position.y = frontTravel / vertical;
    fork.position.z = fork.position.y * 0.25;
    rearHub.position.y = rearTravel / vertical;
    swingarm.rotation.x = -rearHub.position.y / 0.51;
    shocks.scale.y = 1 - rearHub.position.y / 0.43;
  }

  function setMounted(mounted) {
    if (person) person.group.visible = Boolean(mounted);
    stand.rotation.x = mounted ? -1.3 : 0;
    lastTime = undefined;
    lean = steerAngle = 0;
    frontSteering.rotation.y = handlebars.rotation.y = 0;
    m.tail.emissiveIntensity = 0.7;
    suspension(mounted ? 0 : 0.075, roadPitch, roadHeight, 0, 0);
  }

  function update(speed = 0, steer = 0, time = 0, pose) {
    const safeSpeed = finite(speed);
    const safeSteer = THREE.MathUtils.clamp(finite(steer), -1, 1);
    const safeTime = finite(time);
    const dt = lastTime === undefined ? 0 : THREE.MathUtils.clamp(safeTime - lastTime, 0, 0.1);
    lastTime = safeTime;
    wheelAngle = (wheelAngle - safeSpeed * dt / (tireRadius + tireSection)) % (Math.PI * 2);
    for (const wheelGroup of wheelGroups) wheelGroup.rotation.x = wheelAngle;
    const moving = THREE.MathUtils.clamp(Math.abs(safeSpeed) / 7, 0, 1);
    const smoothing = 1 - Math.exp(-dt * 9);
    lean = finite(pose?.lean, THREE.MathUtils.lerp(lean, safeSteer * moving * 0.105, smoothing));
    steerAngle = finite(pose?.wheelSteer, THREE.MathUtils.lerp(steerAngle, safeSteer * 0.27, smoothing));
    const pitch = finite(pose?.pitch), heave = finite(pose?.heave);
    const frontTravel = finite(pose?.frontTravel), rearTravel = finite(pose?.rearTravel);
    const wheelbase = FRONT_AXLE - REAR_AXLE;
    roadPitch = Math.asin(THREE.MathUtils.clamp(Math.sin(pitch) + (frontTravel - rearTravel) / wheelbase, -1, 1));
    roadHeight = heave + (FRONT_AXLE * rearTravel - REAR_AXLE * frontTravel) / wheelbase;
    const onStand = person ? !person.group.visible : Math.abs(safeSpeed) < 0.04;
    stand.rotation.x = onStand ? 0 : -1.3;
    suspension(onStand ? 0.075 : lean, pitch, heave, frontTravel, rearTravel);
    frontSteering.rotation.y = steerAngle;
    handlebars.rotation.y = steerAngle;
    m.tail.emissiveIntensity = 0.7 + 3.5 * finite(pose?.braking);
    if (person && person.group.visible) {
      // Bend through the spine instead of translating the seated rider.
      // The character solver then plants each palm on the rotated grip.
      ridePose.impact = finite(pose?.impact);
      ridePose.pitch = 0.004 * finite(pose?.acceleration) - 0.115 * ridePose.impact - frontTravel * 0.35;
      ridePose.roll = -0.23 * lean;
      ridePose.barAngle = steerAngle;
      person.update(safeTime, { motion: 'ride', speed: safeSpeed, steer: safeSteer, ridePose });
    }
  }
  group.userData.kind = 'delivery-rider';
  // The animated courier and the headlight move between actual chassis.
  // Wheel positions, damage and detached parts stay with the individual bike.
  function setPilot(next) {
    person?.group.removeFromParent();
    person=next;
    if(person) chassis.add(person.group,light,lightTarget);
    else { light.removeFromParent();lightTarget.removeFromParent(); }
    setMounted(!!person);
  }
  return { group, update, setPhoneMap, setMounted, headlight:light, setPilot,
    movingParts:[chassis,frontSteering,fork,rearHub,swingarm,handlebars,...wheelGroups],
    get pilot(){return person;}, get secondaryMotion(){return person?.secondaryMotion;} };
}
