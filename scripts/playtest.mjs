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
  physics: { type:'boolean' },
  crash: { type:'boolean' },
  action: { type:'boolean' },
  interior: { type:'boolean' },
  story: { type:'boolean' },
  broadcast: { type:'boolean' },
  media: { type:'boolean' },
  studio: { type:'boolean' },
  interface: { type:'boolean' },
  city: { type: 'string' }, layer: { type: 'string' }, browser: { type: 'string' },
  entry: { type: 'string' }, screenshots: { type: 'string' }, encounter: { type: 'boolean' }, landmark: { type: 'boolean' }, crowd: {type:'boolean'}, help: { type: 'boolean', short: 'h' },
} });
if (values.help) {
  console.log('  --interface checks the title screen, body controls, saved looks, contextual prompts, immersive mode and quick menu.');
  console.log('  --broadcast extends --story through the community radio finale and music player.');
  console.log('node scripts/playtest.mjs [--city qinghe|beijing|shanghai|guangzhou] [--layer osm|cmab|globfp] [--encounter | --landmark | --crowd | --physics | --crash | --interior | --story | --action | --media | --studio] [--screenshots DIR] [--entry HTML] [--browser EXECUTABLE]');
  process.exit(0);
}
const allCases = [['qinghe', null], ['beijing', 'osm'], ['beijing', 'cmab'], ['beijing', 'globfp'], ['shanghai', null], ['guangzhou', null]];
if (values.broadcast)values.story=true;
if (values.story) {
  if (['studio','media','action','crash','physics','crowd','landmark','encounter','interior'].some(name=>values[name]))
    throw Error('Run --story separately from other playtests.');
  values.city ??= 'beijing';
  if (values.city==='beijing') values.layer ??= 'osm';
}
if(values.media) values.city??='qinghe';
if(values.studio) values.city??='qinghe';
if(values.interface){values.city??='beijing';if(values.city==='beijing')values.layer??='osm';}
if(values.action) {
  values.city ??= 'qinghe';
  if (values.city!=='qinghe') throw Error('Run --action in Qinghe free roam.');
}
if (values.crash) {
  values.city ??= 'qinghe';
  if (values.city !== 'qinghe' || values.physics || values.encounter || values.landmark || values.crowd)
    throw Error('Run --crash separately on the Qinghe waterfront.');
}
if (values.crowd && (values.landmark || values.encounter)) throw Error('Run --crowd as a separate movement test.');
if (values.landmark && (!values.city || values.city === 'qinghe' || values.encounter)) {
  throw Error('--landmark tests an independent landmark visit. Please select Beijing, Shanghai or Guangzhou with --city.');
}
const layerFilter = values.layer ?? (values.landmark && values.city === 'beijing' ? 'osm' : null);
const cases = allCases.filter(([city, layer]) => (!values.city || city === values.city) && (!layerFilter || layer === layerFilter));
if (!cases.length) throw Error('No matching map and building source. See --help.');
const entry = values.entry ? resolve(values.entry) : fileURLToPath(new URL('../dist/青禾骑手日记.html', import.meta.url));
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
    const keyCode = { Escape:27,Enter:13,Tab:9,End:35,Home:36,ArrowRight:39,ArrowLeft:37,ArrowUp:38,ArrowDown:40 }[keyName] ?? keyName.toUpperCase().charCodeAt(0);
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
    if ((await state()).mapId !== city) {
      await click('#district-picker');
      await click(`#city-choices [data-city="${city}"]`);
    }
    await waitState(city, s => s.mapId === city && s.phase === 'intro', 45000);
    if (layer && (await state()).layer !== layer) {
      await click('#district-picker');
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
  async function speak(roleWord) {
    await key('e');
    await waitState('handoff dialogue', s => s.activeEncounter?.phase === 'dialogue');
    assert.ok((await evaluate("document.querySelector('#street-kicker').textContent")).includes(roleWord), 'unexpected handoff actor');
    await delay(650);
    await capture(roleWord === '店员' ? 'merchant' : 'guard');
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
        await key('Tab');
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
  async function testInterface() {
    const look=()=>evaluate('window.__omGame.getStats().wardrobe.profile');
    const hidden=selector=>evaluate(`!document.querySelector(${JSON.stringify(selector)}).checkVisibility({visibilityProperty:true})`);
    await delay(500);
    await capture('start');
    await click('#district-picker');
    await capture('districts');
    await click('#district-select .folio-close');
    await click('#studio-start');
    const personal=await visible('#studio-personal');
    if(personal){
      await click('#studio-personal');
      await delay(550);await capture('portrait');
    }
    await click('[data-section="4"]');
    await click('[data-body="heightCm"]');
    await key('Home');await key('ArrowRight');
    await click('[data-body="weightKg"]');await key('End');
    await delay(550);await capture('body');
    await click('[data-section="0"]');
    await click('[data-work="on"]');
    await click('[data-tint="accent"][data-color="'+0xffca20+'"]');
    await click('#studio-apply');
    const actual=await look();
    assert.equal(actual.heightCm,151);
    assert.equal(actual.weightKg,130);
    assert.equal(actual.style,-1);
    assert.equal(actual.accent,0xffca20);
    assert.equal(actual.face===24,personal);
    await openStart();
    assert.deepEqual(await look(),actual);
    await click('#start-button');
    await click('.phone-close');
    await delay(500);
    await capture('clean');
    assert.ok(await hidden('.cash-panel'));
    assert.ok(await hidden('#voice-button'));
    if(await visible('#more-nearby')){
      await click('#more-nearby');
      await until('unfold',()=>visible('#context-actions.unfold'));
      await key('Escape');
      assert.equal((await state()).phase,'playing');
    }
    await key('u');
    assert.ok(await hidden('#hud'));
    await capture('immersive');
    await key('u');
    assert.ok(!await hidden('#hud'));
    await key('Tab');
    await waitState('quick menu',s=>s.phase==='paused');
    await click('#quick-phone');
    await waitState('open from menu',s=>s.phase==='playing'&&s.phoneOpen);
    await click('.phone-accept');await click('.phone-close');
    await delay(420);await capture('order');
    await key('Escape');await click('#pause-options');await capture('options');
    await click('#options .folio-close');
    await click('#resume-button');
    await key('j');await waitState('journal',s=>s.story.open);
    await key('j');await waitState('return',s=>!s.story.open);
    assert.deepEqual(errors,[]);
    console.log('  Body, workwear, saved look, immersive toggle, map selection and settings passed.');
  }
  async function testStudio() {
    const stats=()=>evaluate('window.__omGame.getStats()');
    const saved=async()=> (await stats()).wardrobe;
    const distinct=(await stats()).population.variety;
    assert.equal(distinct.distinct,distinct.residents);
    assert.equal(distinct.styles,12);
    await click('#start-options');
    await click('#quality-button');
    await click('#options .folio-close');
    assert.equal((await stats()).camera.quality,'ultra');
    await click('#studio-start');
    await click('#all-outfits');
    await click('[data-style="10"]');
    await click('[data-key="bottom"][data-shift="1"]');
    await click('[data-key="pattern"][data-shift="1"]');
    await click('[data-tint="shirt"]:nth-child(13)');
    await delay(500);await capture('coat');
    await click('[data-section="1"]');
    await click('[data-key="hair"][data-shift="1"]');
    await click('[data-key="accessory"][data-shift="1"]');
    await click('[data-key="beard"][data-shift="1"]');
    await click('[data-section="2"]');
    await click('[data-sculpt="mandible"]');
    await key('End');await delay(500);await capture('portrait');
    await click('[data-section="3"]');
    await click('[data-tint="helmet"][data-color="2"]');
    await click('#studio-light');
    await delay(560);await capture('bike');
    await click('[data-pin="0"]');
    const expected=(await saved()).slots[0];
    assert.equal(expected.style,10);
    assert.equal(expected.bottom,1);
    assert.equal(expected.mandible,100);
    assert.equal(expected.accessory,1);
    await click('#studio-reset');
    await click('[data-load="0"]');
    await click('#studio-apply');
    assert.deepEqual((await saved()).profile,expected);
    await openStart();
    assert.deepEqual((await saved()).profile,expected);
    await click('#explore-button');
    await waitState('new look on foot',s=>s.phase==='playing'&&s.player.onFoot);
    await delay(550);await capture('wear');
    await key('i');
    await until('studio pauses the shift',async()=> (await saved()).active);
    const frozen=(await state()).time;
    await click('#studio-random');
    await delay(250);
    assert.equal((await state()).time,frozen);
    await key('Escape');
    await waitState('resume after cancelling',s=>s.phase==='playing');
    assert.deepEqual((await saved()).profile,expected);
    await key('g');await waitState('mounted',s=>!s.player.onFoot);
    await key('i');await click('#all-outfits');await click('[data-style="1"]');await click('#studio-apply');
    assert.equal((await saved()).profile.style,1);
    await key('w',550);
    assert.ok((await state()).player.speed>0);
    assert.deepEqual(errors,[]);
    console.log('  Wardrobe, portrait, slots, reload, pose and ride passed',distinct);
  }
  async function testMedia() {
    const stats=()=>evaluate('window.__omGame.getStats()');
    const music=async()=>(await stats()).phone;
    const voice=async()=>(await stats()).voices;
    await click('#explore-button');
    await waitState('free roam',s=>s.phase==='playing'&&s.player.onFoot);
    await key('p');
    await until('home screen',async()=> (await music()).app==='home' && await visible('.os-home'));
    await delay(440);await capture('home');
    await click('.os-dock [data-app="music"]');
    await click('.os-music [data-player="play"]');
    await until('music playback',async()=> (await music()).elapsed>.5);
    await capture('music');
    await click('.os-music [data-player="next"]');
    await until('next song',async()=> (await music()).track===1 && (await music()).elapsed>.3);
    await key('Home');
    await until('back to home',async()=> (await music()).app==='home');
    await click('.os-dock [data-app="dispatch"]');
    await until('dispatch on same shift',async()=> (await music()).app==='dispatch');
    await click('.phone-header .phone-home-button');
    await key('p');
    await waitState('phone closed',s=>!s.phoneOpen);
    const atClose=(await music()).elapsed;
    await key('f');
    await waitState('nearby character',s=>s.activeEncounter?.phase==='dialogue');
    await until('voiced dialogue over ducked track',async()=>{
      const v=await voice(),m=await music();
      return v.playing && v.last?.kind==='dialogue' && m.ducked && m.playing && m.elapsed>atClose;
    });
    await capture('talking');
    await key('1');
    await until('music volume restored',async()=> !(await music()).ducked);
    await key('Escape');
    await waitState('paused',s=>s.phase==='paused');
    const paused=await music();
    await delay(310);
    assert.ok(paused.paused && !paused.playing && Math.abs((await music()).elapsed-paused.elapsed)<.05);
    const before=(await stats()).camera.steady;
    await click('#pause-options');
    await click('#stability-button');
    assert.equal((await stats()).camera.steady,!before);
    await click('#stability-button');
    await click('#voice-button');
    assert.ok(!(await voice()).enabled && (await music()).paused);
    await click('#voice-button');
    await click('#options .folio-close');
    await click('#resume-button');
    await until('resumed audio',async()=> (await music()).elapsed>paused.elapsed+.2);
    await key('l');
    await until('keyboard next track',async()=> (await music()).track===2 && (await music()).playing);
    await key('k');
    await until('keyboard pause',async()=> !(await music()).playing);
    assert.equal((await voice()).errors,0);
    assert.deepEqual(errors,[]);
    console.log('  Home, music, voice ducking, pause, camera toggle and shortcuts passed.');
  }
  async function testAction() {
    const stats=()=>evaluate('window.__omGame.getStats()');
    const mouse=(button,type,x,y)=>call('Input.dispatchMouseEvent',{
      type,button,x,y,buttons:type==='mouseReleased'?0:button==='left'?1:2,clickCount:1});
    async function explore() {
      await click('#explore-button');
      return waitState('free roam',s=>s.phase==='playing'&&s.player.onFoot&&s.time>.5);
    }
    async function hold(k,condition) {
      const cmd={key:k,code:k===' '?'Space':'Key'+k.toUpperCase(),windowsVirtualKeyCode:k.toUpperCase().charCodeAt(0)};
      await call('Input.dispatchKeyEvent',{type:'keyDown',...cmd});
      try { await waitState('vehicle or player movement',condition,9000); }
      finally { await call('Input.dispatchKeyEvent',{type:'keyUp',...cmd}); }
    }
    await explore();
    await mouse('left','mousePressed',590,262);
    await mouse('left','mouseMoved',630,262);
    await mouse('left','mouseReleased',630,262);
    await delay(260);
    assert.equal((await stats()).fight.punches,0,'camera drag counted as a punch');
    const person=(await evaluate('window.__omGame.getTargets()')).find(p=>p.id==='rider-bay');
    assert.ok(person);
    for(const type of ['mousePressed','mouseReleased']) await mouse('left',type,person.x,person.y);
    await until('target hit', async()=> (await stats()).fight.hits===1);
    assert.equal((await state()).reputation,-1);
    await mouse('right','mousePressed',670,255);
    await until('block', async()=> (await stats()).fight.blocks>0);
    await capture('guard');
    await mouse('right','mouseReleased',670,255);
    await until('many opponents',async()=>{
      const f=(await stats()).fight;
      return f.opponents.length>=2 && f.taken>0 && f.health<100;
    });
    await capture('surrounded');
    await key('Escape');
    await waitState('paused',s=>s.phase==='paused');
    const frozen=(await stats()).fight;
    await delay(250);
    assert.deepEqual((await stats()).fight,frozen);
    await click('#resume-button');
    await waitState('knockdown',s=>s.knockedDown,22000);
    await delay(940);await capture('down');
    await waitState('back on foot',s=>!s.combat&&!s.knockedDown);
    assert.equal((await stats()).fight.health,100);
    await openStart();
    const taxi=await explore();
    await key('x');
    await waitState('taken taxi',s=>s.inCar&&s.car==='taxi');
    assert.equal((await stats()).cars.takeovers,1);
    assert.equal((await state()).reputation,-2);
    await capture('taxi');
    await hold('w',s=>s.player.speed>4);
    await key('v');await delay(350);await capture('cab');
    await hold(' ',s=>Math.abs(s.player.speed)<.2);
    await key('x');
    const out=await waitState('left car',s=>!s.inCar&&s.player.onFoot);
    assert.deepEqual(out.parked,taxi.parked);
    assert.equal((await stats()).cars.parked.length,1);
    await openStart();
    const opening=await explore();
    await hold('w',s=>s.time>opening.time+1.1);
    await delay(220);await key('z');
    const stolen=await waitState('taken courier scooter',s=>s.scooter==='bay'&&!s.player.onFoot);
    const home=(await stats()).scooters.others.find(b=>b.id==='home');
    assert.equal(stolen.reputation,-2);
    assert.ok(home && Math.hypot(home.x-opening.parked.x,home.z-opening.parked.z)<.01);
    await capture('scooter');
    await hold('w',s=>Math.hypot(s.player.x-stolen.player.x,s.player.z-stolen.player.z)>1.3);
    await hold(' ',s=>Math.abs(s.player.speed)<.2);
    await key('g');await waitState('dismounted',s=>s.player.onFoot);
    await key('Escape');await click('#restart-button');
    await waitState('original scooter restored',s=>s.scooter==='home'&&s.phoneOpen);
    const reset=await stats();
    assert.equal(reset.fight.punches+reset.cars.takeovers+reset.scooters.taken,0);
    assert.deepEqual(errors,[]);
    console.log('  Mouse hit, guard, retaliation, recovery, taxi and scooter control passed.');
  }
  async function walkTo(area, condition) {
    const w = {key:'w', code:'KeyW', windowsVirtualKeyCode:87};
    await call('Input.dispatchKeyEvent',{type:'keyDown',...w});
    try {await waitState(area, s=>s.interior && condition(s.interior),25000);}
    finally {await call('Input.dispatchKeyEvent',{type:'keyUp',...w});}
    await delay(370);
  }
  async function testStory() {
    // Start at the noodle shop with an empty delivery bag. This entire route
    // uses player inputs, including the branch choice, lift and final handoff.
    await click('#start-button');
    await waitState('open offers',s=>s.phase==='playing' && s.phoneOpen);
    await click('.phone-close');
    const opening=await waitState('free to take a story',s=>!s.phoneOpen && s.story);
    assert.equal(opening.order,null);
    async function track(id) {
      await key('j');
      const button='[data-track="'+id+'"]';
      await until('select '+id+' in journal',()=>visible(button));
      if (id==='tape') await capture('story-journal');
      await click(button);
      return waitState('tracking '+id,s=>s.story.id===id && s.story.step===0 && !s.story.open);
    }
    async function interact(name,answer) {
      await waitState('ready for '+name,s=>!s.cruise && s.story.ready && !s.story.open);
      await key('h');
      await waitState('story dialogue at '+name,s=>s.story.open);
      if (answer) {
        const button='[data-answer="'+answer+'"]';
        await until('branch options',()=>visible(button));
        await capture('story-choice');
        await click(button);
      }
      await until('continue after '+name,()=>visible('[data-continue]'));
      await capture('story-'+name);
      await click('[data-continue]');
      return waitState('close '+name,s=>!s.story.open);
    }
    async function ride(name,arrived=s=>s.story.ready) {
      await key('r');
      await waitState('start cruise to '+name,s=>s.cruise || arrived(s));
      const end=await waitState('arrive at '+name,s=>{
        if (s.fallen) throw Error('Crashed on the way to '+name);
        return !s.cruise && Math.abs(s.player.speed)<.4 && arrived(s);
      },170000);
      console.log('  Arrived at',name,end.entrance);
      return end;
    }

    const tape=await track('tape');
    if (!tape.story.ready) await ride('noodle shop');
    const branch=await interact('recorder','gate');
    assert.equal(branch.story.step,1);
    const gate=await ride('guard post');
    assert.equal(gate.entrance,'c2','the recorder branch should route to the guard post');
    const finished=await interact('guard');
    assert.ok(finished.story.done.includes('tape'));

    await track('aid');
    const pickup=await ride('medicine pickup');
    assert.equal(pickup.entrance,'c3');
    await capture('story-pharmacy');
    const packed=await interact('sealed-bag');
    assert.equal(packed.story.id,'aid');
    assert.equal(packed.story.step,1);
    assert.ok(packed.story.remaining>0,'collecting the sealed bag should start the game clock');
    await ride('Hua’s building',s=>s.entrance==='c1');
    await key('b');
    const lobby=await waitState('Hua’s lobby',s=>s.interior?.area==='lobby');
    assert.equal(lobby.interior.id,'c1');
    await walkTo('lift',p=>p.atLift);
    await key('b');
    const landing=await waitState('Hua’s apartment',s=>s.interior?.area==='flat');
    assert.equal(landing.interior.id,'c1');
    assert.equal(landing.interior.floor,3);
    await walkTo('Hua at home',p=>p.atCounter);
    await capture('story-hua');
    const end=await interact('medicine');
    assert.ok(end.story.done.includes('tape') && end.story.done.includes('aid'));
    assert.equal(end.delivered,opening.delivered,'story pickup should leave meal orders alone');
    assert.equal(end.bagCount,opening.bagCount);
    assert.deepEqual(errors,[],'browser errors during story progression');
    console.log('  Recorder, gate branch, sealed medicine, lift and personal handoff passed.');
    if (!values.broadcast) return;
    assert.equal(end.story.answers.aid,'thanks');
    await track('voice');
    await interact('consent','cut');
    await key('t');
    await waitState('back on street',s=>!s.interior);
    await track('signal');
    await ride('receiver');
    await key('h');
    await until('FM tuner',()=>visible('[data-tuner]'));
    assert.equal(await evaluate('document.querySelector("[data-lock]").disabled'),true);
    for(let i=0;i<18;i++)await key('ArrowRight');
    await waitState('receiver tuned',s=>s.story.frequency===97.3);
    await capture('story-radio');
    await click('[data-lock]');
    await click('[data-continue]');
    await key('n');
    await ride('tea shop antenna');
    await interact('signal-a');
    await ride('courtyard antenna');
    await interact('signal-b');
    await track('air');
    await ride('live show');
    const finale=await interact('broadcast','both');
    assert.equal(finale.story.answers.air,'both');
    await key('j');
    await capture('story-credits');
    await click('[data-history="air"]');
    await click('[data-radio]');
    const music=()=>evaluate('window.__omGame.getStats().phone');
    await until('playing the unlocked show',async()=>{
      const m=await music();
      return m.artist==='FM 97.3'&&m.playing&&m.elapsed>.4;
    });
    await key('p');
    await click('.phone-home-button');
    await click('.os-dock [data-app="music"]');
    await capture('story-replay');
    assert.deepEqual(errors,[]);
    console.log('  All four episodes, live tuning, two night checkpoints and co-host ending passed.');
  }
  async function testInterior() {
    const stats = () => evaluate('window.__omGame.getStats()');
    const start = await state();
    assert.equal(start.order.status,'toRestaurant');
    if(!start.entrance) await approach();
    await key('v');
    await until('live mirrors', async()=> (await stats()).mirrorFrames>1);
    await capture('cockpit');
    await key('v');await key('b');
    const entered = await waitState('restaurant',s=>s.interior?.area==='shop');
    assert.equal(entered.interior.id, start.order.restaurantId);
    assert.ok(entered.player.onFoot && entered.parked);
    await delay(850);await capture('interior');
    await key('Escape');
    const paused=await waitState('pause in shop',s=>s.phase==='paused');
    await delay(240);assert.deepEqual((await state()).interior,paused.interior);
    await key('Escape');
    await walkTo('pickup desk',p=>p.atCounter);
    await key('e');
    await waitState('kitchen ready',s=>s.order?.status==='ready',32000);
    await capture('pickup');
    await key('e');
    await waitState('bag in hand',s=>s.order?.status==='delivering'&&s.bagCount===1);
    await key('b');
    const left=await waitState('back outside',s=>!s.interior);
    assert.deepEqual(left.parked,entered.parked);
    await key('g');
    await waitState('remount',s=>!s.player.onFoot);
    await approach();
    await key('b');
    const arrival=await waitState('reception',s=>s.interior?.area==='lobby');
    assert.equal(arrival.interior.id,start.order.customerId);
    await delay(740);await capture('lobby');
    await walkTo('lift',p=>p.atLift);
    await key('b');
    const landing=await waitState('upstairs',s=>s.interior?.area==='flat');
    assert.ok(landing.interior.floor>1);
    await delay(810);await capture('landing');
    await walkTo('resident',p=>p.atCounter);
    await capture('apartment');
    await key('e');
    await waitState('completed upstairs',s=>s.delivered===1&&s.bagCount===0);
    await key('t');await waitState('on street',s=>!s.interior);
    assert.equal((await stats()).liftTrips,1);
    await key('b');await waitState('enter again',s=>s.interior);
    await key('Escape');await click('#restart-button');
    const fresh=await waitState('restart outdoors',s=>!s.interior&&s.phoneOpen);
    assert.equal(fresh.parked,null);assert.equal((await stats()).visits,0);
    assert.deepEqual(errors,[]);
    console.log('  Indoor pickup, reboarding, lobby, lift, resident handoff and restart passed.');
  }
  async function testCrash() {
    const stats = () => evaluate('window.__omGame.getStats()');
    await click('#explore-button');
    await waitState('free roam', s => s.phase === 'playing' && s.player.onFoot);
    const before = await stats();
    assert.ok(before.destruction.panels > 0);
    assert.equal(before.destruction.broken, 0);
    await key('g');
    await waitState('on the scooter', s => !s.player.onFoot);
    const input = { key:'w', code:'KeyW', windowsVirtualKeyCode:87 };
    await call('Input.dispatchKeyEvent', { type:'keyDown', ...input });
    try {
      await waitState('collision with the wooden shelter', s => s.fallen);
    } finally {
      await call('Input.dispatchKeyEvent', { type:'keyUp', ...input });
    }
    await capture('impact');
    const hit = await stats();
    assert.equal(hit.crash.last.reason, 'structure');
    assert.equal(hit.crash.wheelBodies, 2);
    assert.equal(hit.crash.ragdollBodies, 17);
    assert.equal(hit.crash.ragdollJoints, 16);
    assert.ok(hit.damage.bikeDent > 0 && hit.damage.detached >= 1);
    await key('Escape');
    await waitState('pause during the fall', s => s.phase === 'paused');
    const frozen = await stats();
    await delay(300);
    assert.deepEqual((await stats()).crash, frozen.crash);
    await click('#resume-button');
    await waitState('can lift the scooter', s => s.fallen && s.canRecover);
    await until('scooter has tipped over', async () => (await stats()).crash.maxTilt > 1.1, 5000);
    const fallen = await stats();
    assert.ok(fallen.destruction.broken >= 2 && fallen.destruction.debris > 0);
    assert.ok(Number.isFinite(fallen.crash.riderSpeed + fallen.crash.bikeSpeed));
    await capture('fallen');
    await key('t');
    const recovered = await waitState('back on the scooter', s => !s.fallen && !s.player.onFoot);
    const after = await stats();
    assert.equal(after.crash.ragdollBodies, 0);
    assert.equal(after.damage.detached, fallen.damage.detached);
    assert.equal(after.destruction.broken, fallen.destruction.broken);
    await key('w', 550);
    const riding = await state();
    assert.ok(Math.hypot(riding.player.x-recovered.player.x, riding.player.z-recovered.player.z) > .1);
    await capture('recovered');
    await key('Escape');
    await click('#restart-button');
    await waitState('new shift', s => s.phase === 'playing' && s.phoneOpen);
    const reset = await stats();
    assert.equal(reset.damage.maxDent + reset.damage.detached + reset.destruction.broken +
      reset.destruction.debris + reset.crash.count, 0);
    // A second run exercises grip loss without a wall or a scripted trigger.
    await click('.phone-accept');
    const job = await waitState('accepted order', s => s.order?.status === 'toRestaurant');
    await click('.phone-close');
    await key('y');
    const shift = { key:'Shift', code:'ShiftLeft', windowsVirtualKeyCode:16 };
    const turn = { key:'d', code:'KeyD', windowsVirtualKeyCode:68 };
    const down = k => call('Input.dispatchKeyEvent', {type:'keyDown', ...k, modifiers:8});
    try {
      await down(shift);
      await down(input);
      await waitState('wet straight at 50 km/h', s => s.player.speed >= 13.9);
      await down(turn);
      await waitState('wet corner slide', s => s.fallen);
    } finally {
      for (const k of [turn,input,shift]) await call('Input.dispatchKeyEvent', {type:'keyUp', ...k});
    }
    await waitState('scooter has slid to the ground', s => s.canRecover);
    const skid = await stats();
    assert.equal(skid.crash.last.reason, 'skid');
    assert.ok(skid.crash.maxTilt > 1.1);
    await capture('skid');
    const upright = await waitState('auto-recovered with order', s => !s.fallen, 24000);
    assert.equal(upright.order?.id, job.order.id);
    assert.ok(upright.time >= skid.crash.last.at + 8);
    assert.equal((await stats()).crash.ragdollBodies, 0);
    assert.deepEqual(errors, []);
    console.log('  Crash, pause, recovery, restart and wet slide with order passed', {
      speed: fallen.crash.speed, tiltDegrees: Math.round(fallen.crash.maxTilt * 180 / Math.PI),
      wetSlideDegrees: Math.round(skid.crash.maxTilt * 180 / Math.PI),
      dentMm: Math.round(fallen.damage.bikeDent * 1000), detached: fallen.damage.detached,
      broken: fallen.destruction.broken, debris: fallen.destruction.debris,
    });
  }
  async function testPhysics() {
    await click('#explore-button');
    await waitState('on foot in free roam',s=>s.phase==='playing' && s.player.onFoot);
    const stats=()=>evaluate('window.__omGame.getStats()');
    const props=()=>evaluate('window.__omGame.getProps()');
    const info=await stats();
    assert.match(info.engine,/^Rapier /);
    assert.equal(info.sensors,7);
    assert.deepEqual(new Set((await props()).map(p=>p.kind)),new Set(['cone','parcel','stool']));
    await delay(700);
    await capture('before-contact');
    const forward={key:'w',code:'KeyW',windowsVirtualKeyCode:87};
    const controls=[{key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16},forward];
    if (city!=='qinghe') controls.push({key:'a',code:'KeyA',windowsVirtualKeyCode:65});
    let hit;
    try {
      for (const k of controls) await call('Input.dispatchKeyEvent',{type:'keyDown',...k,modifiers:8});
      hit=await until('physical contact with a cone',async()=>{
        if(errors.length) throw Error(errors.join('\\n'));
        const s=await stats();
        return s.lastPlayerHit?.kind==='cone' && s.lastPlayerHit;
      },8000);
    } finally {
      for (const k of controls.reverse()) await call('Input.dispatchKeyEvent',{type:'keyUp',...k});
    }
    assert.ok(hit.impulse>0 && Number.isFinite(hit.impulse));
    await delay(360);
    const displaced=(await props()).find(p=>p.id===hit.id);
    const distance=Math.hypot(displaced.x-displaced.home.x,displaced.z-displaced.home.z);
    assert.ok(distance>.08,'the cone never left its resting place');
    await capture('after-contact');
    await key('Escape');
    await waitState('pause',s=>s.phase==='paused');
    const stopped=await stats(), frozen=await props();
    await delay(320);
    assert.equal((await stats()).steps,stopped.steps);
    assert.deepEqual(await props(),frozen);
    await click('#resume-button');
    await until('physics resumed',async()=> (await stats()).steps>stopped.steps+2);
    await key('Escape');
    await click('#restart-button');
    await waitState('restarted shift',s=>s.phase==='playing' && s.phoneOpen);
    const restored=(await props()).find(p=>p.id===hit.id);
    assert.ok(Math.hypot(restored.x-restored.home.x,restored.z-restored.home.z)<.02);
    assert.equal((await stats()).propHits,0);
    if (city === 'qinghe') {
      await click('.phone-close');
      await key('Escape');
      await click('#pause-options');
      await click('#audio-button');
      await click('#options .folio-close');
      await click('#resume-button');
      const held = async (input, fn) => {
        await call('Input.dispatchKeyEvent',{type:'keyDown',...input});
        try { await fn(); } finally { await call('Input.dispatchKeyEvent',{type:'keyUp',...input}); }
      };
      await held(forward,async()=> {
        await until('scooter moves the first cone', async()=> (await stats()).propHits>0,10000);
        await waitState('reach cruising speed',s=>s.player.speed>10);
      });
      const brake={key:' ',code:'Space',windowsVirtualKeyCode:32};
      await held(brake,async()=> {
        await until('fork compresses under braking',async()=> (await stats()).scooter.frontTravel>.014,4000);
        await capture('fork-compression');
        await waitState('stop on the street',s=>Math.abs(s.player.speed)<.01);
      });
      const resting=await stats();
      assert.ok(resting.tyreMarks>0 && resting.lastPlayerHit.impulse>0);
      await key('y');
      await until('wet pavement changes tyre grip',async()=> (await stats()).roadGrip<.86,4000);
      await held(forward,async()=> {
        await until('wheel spray in rain',async()=> (await stats()).effects.spray>0,5000);
        await capture('wet-street');
      });
      await key('y');
      await until('tyre grip returns as rain clears',async()=> (await stats()).roadGrip>.98,4000);
    }
    assert.deepEqual(errors,[],'offline physics test reported errors');
    console.log('  Engine / props / impulse / displacement / pause and reset OK:',info.engine,info.props,hit.impulse.toFixed(2),distance.toFixed(2),'m');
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
    if (values.story) { await testStory(); return; }
    if (values.interface) { await testInterface(); return; }
    if (values.studio) { await testStudio(); return; }
    if (values.media) { await testMedia(); return; }
    if (values.action) { await testAction(); return; }
    if (values.crash) { await testCrash(); return; }
    if (values.physics) { await testPhysics(); return; }
    if (values.crowd) { await walkIntoCrowd(); return; }
    if (values.landmark) { await visitLandmark(); return; }
    await click('#start-button');
    await waitState('open offers', s => s.phase === 'playing' && s.phoneOpen);
    await click('.phone-accept');
    await waitState('accepted order', s => s.order?.status === 'toRestaurant');
    await click('.phone-close');
    if(values.interior) {await testInterior();return;}
    await approach();
    await speak('店员');
    await key('e');
    await waitState('prepared order', s => s.order?.status === 'ready', 45000);
    await key('e');
    await waitState('loaded meal', s => s.order?.status === 'delivering' && s.bagCount === 1);
    console.log('  picked up meal; riding to gate');
    await approach();
    await speak('保安');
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
      await until('person beside the exploration spawn', () => evaluate('!document.getElementById("talk-prompt").hidden'));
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
