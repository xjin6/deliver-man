// node scripts/playtest.mjs [--city beijing --layer cmab] [--screenshots /path/to/captures]
// No service, credentials or browser profile required. Test the shipped offline file.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const { values } = parseArgs({ options: {
  city: { type: 'string' }, layer: { type: 'string' }, browser: { type: 'string' },
  entry: { type: 'string' }, screenshots: { type: 'string' }, encounter: { type: 'boolean' }, landmark: { type: 'boolean' }, crowd: {type:'boolean'}, help: { type: 'boolean', short: 'h' },
} });
if (values.help) {
  console.log('node scripts/playtest.mjs [--city qinghe|beijing|shanghai|guangzhou] [--layer osm|cmab|globfp] [--encounter | --landmark | --crowd] [--screenshots DIR] [--entry HTML] [--browser EXECUTABLE]');
  process.exit(0);
}
const allCases = [['qinghe', null], ['beijing', 'osm'], ['beijing', 'cmab'], ['beijing', 'globfp'], ['shanghai', null], ['guangzhou', null]];
if (values.crowd && (values.landmark || values.encounter)) throw Error('Run --crowd as a separate movement test.');
if (values.landmark && (!values.city || values.city === 'qinghe' || values.encounter)) {
  throw Error('--landmark tests an independent landmark visit. Please select Beijing, Shanghai or Guangzhou with --city.');
}
const layerFilter = values.layer ?? (values.landmark && values.city === 'beijing' ? 'osm' : null);
const cases = allCases.filter(([city, layer]) => (!values.city || city === values.city) && (!layerFilter || layer === layerFilter));
if (!cases.length) throw Error('No matching map and building source. See --help.');
const entry = values.entry ? resolve(values.entry) : fileURLToPath(new URL('../dist/deliver-man.html', import.meta.url));
await access(entry);
if (values.screenshots) await mkdir(values.screenshots, { recursive: true });

async function findBrowser() {
  if (values.browser) { await access(values.browser); return values.browser; }
  const paths = [
    '/Applications/Microsoft Edge Beta.app/Contents/MacOS/Microsoft Edge Beta',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge',
    ...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap(dir => [
      join(dir, 'Google/Chrome/Application/chrome.exe'), join(dir, 'Microsoft/Edge/Application/msedge.exe'),
    ]),
  ];
  for (const path of paths) {
    try { await access(path); return path; } catch { /* try next browser */ }
  }
  throw Error('Specify an installed Chrome or Edge executable using --browser.');
}

async function until(description, check, timeoutMs = 18000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(120);
  }
  throw Error('Timeout waiting for ' + description);
}

async function connect(url) {
  const ws = new WebSocket(url), pending = new Map(), errors = [];
  let serial = 0;
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
  ws.onmessage = event => {
    const { id, method, params, result, error } = JSON.parse(event.data);
    if (id && pending.has(id)) {
      const { ok, fail, timer } = pending.get(id);
      pending.delete(id);
      clearTimeout(timer);
      if (error) fail(Error(error.message)); else ok(result);
    }
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(params.args.map(v => v.value || v.description).join(' '));
    if (method === 'Log.entryAdded' && params.entry.level === 'error') errors.push(params.entry.text);
    if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) errors.push('Offline game requested ' + params.request.url);
  };
  ws.onclose = () => {
    for (const { fail, timer } of pending.values()) {
      clearTimeout(timer);
      fail(Error('The test browser disconnected.'));
    }
    pending.clear();
  };
  function call(method, params = {}) {
    const id = ++serial;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        fail(Error('No browser reply to ' + method));
      }, method === 'Page.captureScreenshot' ? 10000 : 25000);
      pending.set(id, { ok, fail, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  return { ws, call, evaluate, errors };
}

async function exercise(page, city, layer) {
  const { call, evaluate, errors } = page;
  const label = city + (layer ? '-' + layer : '');
  const state = () => evaluate('window.__omGame?.getState()');
  const visible = selector => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)})?.getClientRects().length)`);
  const waitState = (description, predicate, timeout) => until(description, async () => {
    if (errors.length) throw Error(errors.join('\n'));
    const now = await state(); return now && predicate(now) ? now : false;
  }, timeout);
  async function click(selector) {
    const point = await until(selector, () => evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element || element.disabled || !element.getClientRects().length) return null;
      element.scrollIntoView({block:'nearest',inline:'nearest'});
      const r = element.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      return element.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
    })()`));
    for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  }
  async function key(keyName, holdMs = 0) {
    const code = /^\d$/.test(keyName) ? 'Digit' + keyName : keyName.length === 1 ? 'Key' + keyName.toUpperCase() : keyName;
    const keyCode = { Escape: 27, Enter: 13 }[keyName] ?? keyName.toUpperCase().charCodeAt(0);
    const input = { key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...input });
    if (holdMs) await delay(holdMs);
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...input });
  }
  async function capture(name) {
    if (!values.screenshots) return;
    const { data } = await call('Page.captureScreenshot', { format: 'jpeg', quality: 87 });
    await writeFile(join(resolve(values.screenshots), label + '-' + name + '.jpg'), Buffer.from(data, 'base64'));
  }
  async function openStart() {
    await call('Page.navigate', { url: 'about:blank' });
    await until('fresh page', () => evaluate('location.href === "about:blank"'));
    await call('Page.navigate', { url: pathToFileURL(entry).href });
    const ready = () => evaluate(`(document.querySelector('#start-button')?.disabled === false) && Boolean(window.__omGame?.getState())`);
    await until('start menu', ready, 45000);
    if ((await state()).mapId !== city) await click(`[data-city="${city}"]`);
    await waitState(city, s => s.mapId === city && s.phase === 'intro', 45000);
    if (layer && (await state()).layer !== layer) {
      await click(`#building-options button[data-layer="${layer}"]`);
      await waitState(layer, s => s.mapId === city && s.layer === layer && s.phase === 'intro', 45000);
    }
    await until('loaded district', ready, 45000);
  }
  async function approach() {
    const handoff = '#interaction:not([hidden]) #interact-button:not(:disabled)';
    if (await visible(handoff)) return;
    await key('r');
    let stoppedSince = null;
    await until('courier at the destination with handoff enabled', async () => {
      if (errors.length) throw Error(errors.join('\n'));
      if (await visible(handoff)) return true;
      const rider = await state();
      if (rider && !rider.cruise && Math.abs(rider.player.speed) < 0.4) {
        stoppedSince ??= Date.now();
        if (Date.now() - stoppedSince > 2400) throw Error(`Cruise stopped ${rider.distance?.toFixed(1)} m from the handoff`);
      } else stoppedSince = null;
      return false;
    }, 170000);
  }
  async function speak(role) {
    await key('e');
    const state = await waitState('handoff dialogue', s => s.activeEncounter?.phase === 'dialogue');
    assert.equal(state.activeEncounter.role, role, 'unexpected handoff actor');
    await delay(650);
    await capture(role === 'clerk' ? 'merchant' : 'guard');
    await key('1');
    await waitState('resolved conversation', s => !s.activeEncounter);
  }
  async function visitLandmark() {
    const landmarks = JSON.parse(await readFile(new URL('../real-maps/data/landmarks.json', import.meta.url), 'utf8'));
    const id = { beijing: 'jinsong-area-one', shanghai: 'caoyang-park', guangzhou: 'shamian-christ-church' }[city];
    const site = landmarks[city].find(p => p.id === id);
    await click('#explore-button');
    await waitState('exploration on foot with no order', s => s.player.onFoot && !s.order && !s.phoneOpen);
    await key('m');
    await waitState('map phone open', s => s.phoneOpen);
    await click(`.phone-landmark-list [data-place="${id}"]`);
    await click('.phone-map-detail .phone-primary');
    const walking = await waitState('walking directions', s => s.target?.id === id && !s.cruise && !s.phoneOpen && s.player.onFoot && s.routeMetres > 0);
    const arrival = walking.target;
    await key('g');
    await waitState('back on the scooter', s => !s.player.onFoot && s.target?.id === id);
    await key('r');
    await waitState('landmark cruise', s => s.cruise && !s.order);
    let stoppedSince = null;
    const end = await waitState('arrival at ' + site.name, s => {
      if (!s.target && !s.cruise && !s.order && s.delivered === 0) return true;
      if (!s.cruise && Math.abs(s.player.speed) < 0.4) {
        stoppedSince ??= Date.now();
        if (Date.now() - stoppedSince > 2400) throw Error(`Landmark cruise stopped ${s.distance?.toFixed(1)} m from ${site.name}`);
      } else stoppedSince = null;
      return false;
    }, 140000);
    const gap = Math.hypot(end.player.x - arrival.x, end.player.z - arrival.z);
    assert.ok(gap < 5.2, 'route cleared before reaching the marked street');
    // Let the arrival shot settle before capturing the frame the player sees.
    await delay(1100);
    await capture('landmark');
    if (values.screenshots) {
      const downloads = await mkdtemp(join(tmpdir(), 'qinghe-photo-'));
      try {
        await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
        await click('#photo-button');
        const name = await until('in-game photo download', async () => (await readdir(downloads)).find(file => file.endsWith('.png')));
        const png = await readFile(join(downloads, name));
        assert.ok(png.length > 1024 && png.toString('hex', 0, 8) === '89504e470d0a1a0a', 'invalid in-game photograph');
        await writeFile(join(resolve(values.screenshots), label + '-landmark-photo.png'), png);
      } finally {
        await rm(downloads, { recursive: true, force: true });
      }
    }
    assert.deepEqual(errors, [], 'landmark playtest encountered a browser error');
    console.log(`  ${site.name} landmark visit passed: ${Math.round(walking.routeMetres)} m route, stopped ${gap.toFixed(2)} m from the marked street`);
  }
  async function walkIntoCrowd() {
    await click('#explore-button');
    const start = await waitState('on foot beside the exploration spawn', s => s.player.onFoot && !s.phoneOpen);
    await delay(700);
    const entities = await evaluate('window.__omGame.getCrowd()');
    const here = start.player;
    // Staff at a counter remain in conversational range, so a held direction
    // exercises the solid body, not the nearby/interact prompt.
    const byDistance = (a,b) => Math.hypot(a.x-here.x,a.z-here.z) - Math.hypot(b.x-here.x,b.z-here.z);
    const people = entities.filter(p => p.kind === 'person' && p.id !== 'player'
      && !p.id.startsWith('pedestrian-') && Math.hypot(p.x-here.x,p.z-here.z) < 7).sort(byDistance);
    assert.ok(people.length,'no reachable person at the test spawn');
    const actor = people[0];
    const yaw = Math.atan2(here.x-actor.x,here.z-actor.z);
    const turn = Math.atan2(Math.sin(yaw-here.heading),Math.cos(yaw-here.heading));
    const from = { x: 700, y: 380 };
    const to = { x: Math.round(from.x-turn/.005), y: from.y };
    await call('Input.dispatchMouseEvent',{type:'mousePressed',...from,button:'left',buttons:1,clickCount:1});
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...to,button:'left',buttons:1});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',...to,button:'left',clickCount:1});
    await delay(850);
    const observed = evaluate(`new Promise(resolve => {
      const targetId = ${JSON.stringify(actor.id)};
      const start = performance.now(); let frames=0, previous=null, minimum=Infinity, contactFrames=0;
      function check() {
        const all = window.__omGame.getCrowd();
        const p=all.find(p=>p.id==='player'), n=all.find(p=>p.id===targetId);
        const x=p.x-n.x,z=p.z-n.z;
        const dx=previous ? x-previous.x : 0, dz=previous ? z-previous.z : 0;
        const t=previous && dx*dx+dz*dz>0 ? Math.max(0,Math.min(1,-(previous.x*dx+previous.z*dz)/(dx*dx+dz*dz))) : 1;
        const gap=Math.hypot(x+dx*(t-1),z+dz*(t-1))-p.radius-n.radius;
        minimum=Math.min(minimum,gap);if(gap<.035)contactFrames++;
        previous={x,z};frames++;
        if(performance.now()-start>4200)resolve({frames,minimum,contactFrames});
        else requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    })`);
    await key('w',4150);
    const result = await observed;
    assert.ok(result.frames>12,'missing rendered frame telemetry');
    assert.ok(result.contactFrames>0,'never reached the chosen body: '+JSON.stringify(result));
    assert.ok(result.minimum>-.004,'walked through an occupied body: '+JSON.stringify(result));
    await capture('crowd');
    await key('f'); await waitState('still able to speak by the occupied body', s => s.activeEncounter?.phase === 'dialogue');
    await key('Escape');
    const before = await waitState('leaving the encounter', s => !s.activeEncounter);
    await key('s',650);
    const after = await state();
    assert.ok(Math.hypot(after.player.x-before.player.x,after.player.z-before.player.z)>.2,'could not step away');
    assert.deepEqual(errors,[],'browser errors during crowd movement');
    console.log(`  Walked into ${actor.id}: ${result.frames} frames, ${result.contactFrames} within 3.5 cm, minimum gap ${result.minimum.toFixed(4)} m; conversation and withdrawal passed.`);
  }
  try {
    errors.length = 0;
    console.log('Testing', label);
    await openStart();
    if (values.crowd) { await walkIntoCrowd(); return; }
    if (values.landmark) { await visitLandmark(); return; }
    await click('#start-button');
    await waitState('open offers', s => s.phase === 'playing' && s.phoneOpen);
    await click('.phone-accept');
    await waitState('accepted order', s => s.order?.status === 'toRestaurant');
    await click('.phone-close');
    await approach();
    await speak('clerk');
    await key('e');
    await waitState('prepared order', s => s.order?.status === 'ready', 45000);
    await key('e');
    await waitState('loaded meal', s => s.order?.status === 'delivering' && s.bagCount === 1);
    console.log('  picked up meal; riding to gate');
    await approach();
    await speak('guard');
    await key('e');
    await waitState('delivered and empty bag', s => s.delivered === 1 && s.bagCount === 0);
    await capture('delivered');
    const checks = await evaluate('window.__omGame.runSelfTests()');
    assert.ok(checks && Object.keys(checks).length > 0, 'missing runtime assertions');
    for (const [name, result] of Object.entries(checks)) assert.ok(result === true || result?.pass === true, name + ': ' + JSON.stringify(result));
    const stats = await evaluate('window.__omGame.getStats()');
    await openStart();
    await click('#explore-button');
    const start = await waitState('free exploration on foot', s => s.phase === 'playing' && !s.phoneOpen && s.player.onFoot);
    await capture('explore');
    let walked = false;
    for (const direction of ['w', 'a', 'd', 's']) {
      await key(direction, 650);
      const now = await state();
      if (Math.hypot(now.player.x - start.player.x, now.player.z - start.player.z) > 0.3) { walked = true; break; }
    }
    assert.ok(walked, 'could not move on foot at spawn');
    await key('g');
    await waitState('remounted parked scooter', s => !s.player.onFoot);
    if (values.encounter) {
      await until('person beside the exploration spawn', () => visible('#talk-prompt:not([hidden])'));
      await key('f');
      await waitState('voluntary street conversation', s => s.activeEncounter?.phase === 'dialogue');
      await click('[data-choice="clash"]');
      const startClash = await waitState('street clash', s => s.activeEncounter?.phase === 'clash');
      await waitState('next open action', s => s.time > startClash.time + 0.4);
      await click('[data-choice="push"]');
      await until('OpenGame visual response', () => evaluate('window.__omGame.getStats().effects.grit > 0'));
      await capture('clash');
      await key('Escape');
      await waitState('action released after clash', s => !s.activeEncounter);
    }
    assert.deepEqual(errors, [], 'browser emitted an error or attempted network access');
    console.log('  delivery, walking and remount passed', JSON.stringify(stats));
  } catch (error) {
    console.error(label, 'at failure', await state().catch(() => null), errors);
    await capture('failure').catch(() => {});
    throw error;
  }
}

const browser = await findBrowser();
const profile = await mkdtemp(join(tmpdir(), 'qinghe-playtest-'));
const child = spawn(browser, [
  '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile,
  '--window-size=1280,800', '--force-device-scale-factor=1', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking', '--disable-sync', '--mute-audio', 'about:blank',
], { stdio: 'ignore' });
const closed = new Promise((ok, fail) => { child.once('close', ok); child.once('error', fail); });
let devtools;
try {
  const port = await until('headless browser port', async () => {
    try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]; } catch { return false; }
  }, 25000);
  const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  devtools = await connect(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  for (const domain of ['Page', 'Runtime', 'Network', 'Log']) await devtools.call(domain + '.enable');
  await devtools.call('Network.setBlockedURLs', { urls: ['https://*', 'http://*'] });
  for (const [city, layer] of cases) await exercise(devtools, city, layer);
  console.log('Passed', cases.length, 'map case(s).');
} finally {
  devtools?.ws.close(); child.kill();
  const killTimer = setTimeout(() => child.kill('SIGKILL'), 3500); killTimer.unref();
  await closed; clearTimeout(killTimer);
  await rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
