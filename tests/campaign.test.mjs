import test from 'node:test';
import assert from 'node:assert/strict';
import { createCampaign } from '../story/campaign.js';
import { all, goals, lines, main, side, speakerNames } from '../story/script.js';
import recordings from '../story/voices.json' with { type:'json' };
import { createVoices } from '../speech/voices.js';

const stop={distance:2,clear:true,speed:0,foot:false,night:false};
const foot={...stop,foot:true};
const night={...stop,night:true};
const flat={room:{id:'c1',area:'flat',atCounter:true}};
const shot={...stop,framed:true};
// Three real one-pixel grayscale JPEGs. No canvas, network or personal photos.
const prefix='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAA';
const photos=[
  'B//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AIn//2Q==',
  'Av/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AL//Z',
  'B//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AZ3//2Q==',
].map(tail=>prefix+tail);

function session(initial=null,travelSeconds) {
  const saves=new Map();
  const store=()=>({getItem:key=>saves.get(key)??initial,setItem:(key,value)=>saves.set(key,value)});
  const load=(city='beijing')=>createCampaign({store,city,travelSeconds});
  return {load,c:load()};
}
function denied(c,context,proof) {
  const before=structuredClone(c.data);
  assert.equal(c.advance(context,proof),null);
  assert.deepEqual(c.data,before);
}
function guard(c,context,reason,proof) {
  assert.equal(c.status(context),reason);
  denied(c,context,proof);
}
function finishTape(c,answer='gate') {
  assert.ok(c.track('tape'));
  assert.equal(c.advance(stop,{answer}).line,answer==='gate'?'privacy':'search');
  return c.advance(stop);
}
function startRelay(c) {
  finishTape(c);
  c.track('voice');
  assert.equal(c.advance(flat,{answer:'cut'}).finished,true);
  c.track('signal');
  assert.equal(c.stage().site,'c2');
  denied(c,stop,{frequency:97.2});
  assert.equal(c.advance(stop,{frequency:97.3}).line,'relay');
  assert.equal(c.stage().site,'r2');
  guard(c,foot,'ride');
  guard(c,stop,'night');
  assert.equal(c.advance(night).pay,0);
  assert.equal(c.stage().site,'c4');
}
function takeMedicine(c) {
  assert.ok(c.track('aid'));
  assert.equal(c.stage().site,'c3');
  assert.equal(c.data.aidLeft,null);
  assert.equal(c.advance(stop).line,'pack');
  assert.equal(c.stage().site,'c1');
  assert.ok(c.data.aidLeft>0);
}

test('only chapter one and side jobs are open initially, and blocked attempts cannot mutate progress',()=>{
  const {c}=session();
  assert.deepEqual(all.filter(c.available),[main[0],...side]);
  assert.equal(c.status(stop),'none');
  assert.equal(c.track('unknown'),false);
  assert.equal(c.track('air'),false);
  assert.ok(c.track('tape'));
  assert.equal(c.stage().site,'r1');
  for (const [changes,reason] of [
    [{blocked:true},'busy'],[{room:flat.room},'outside'],[{distance:6.91},'travel'],
    [{clear:false},'travel'],[{cruise:true},'stop'],[{speed:-1.16},'stop'],[{car:true},'car'],
  ]) guard(c,{...stop,...changes},reason,{answer:'tea'});
  assert.equal(c.status({...stop,distance:6.9,speed:1.15}),'ready');
  denied(c,stop);
  denied(c,stop,{answer:'both'});
  assert.equal(c.track('voice'),false);
  assert.equal(c.data.tracked,'tape');
});

for (const [answer,site,line] of [['gate','c2','privacy'],['tea','r2','search']]) {
  test('the '+answer+' clue survives untracking, a district switch and a reload',()=>{
    const {load,c}=session();
    c.track('tape');
    assert.deepEqual(c.advance(stop,{answer}),{id:'tape',line,finished:false,pay:0});
    assert.ok(c.track(null));
    assert.equal(c.stage(),null);
    assert.equal(c.stage('tape').site,site);
    assert.equal(load('shanghai').data.steps.tape,undefined);
    assert.ok(c.track('tape'));
    const next=load();
    assert.equal(next.stage().site,site);
    assert.equal(next.stage().line,answer);
    assert.deepEqual(next.advance(stop),{id:'tape',line:answer,finished:true,pay:16});
    assert.equal(next.track('tape'),false);
    assert.equal(next.available('voice'),true);
    assert.equal(next.available('signal'),false);
  });
}

test('Hua decides upstairs and erasing the recording requires a second visit and three quiet seconds',()=>{
  const {load,c}=session();
  finishTape(c);
  c.track('voice');
  guard(c,stop,'enter');
  guard(c,{room:{...flat.room,id:'c2'}},'outside');
  guard(c,{room:{id:'c1',area:'lobby'}},'lobby');
  guard(c,{room:{id:'c1',area:'lobby',atLift:true}},'lift');
  guard(c,{room:{...flat.room,atCounter:false}},'visit');
  assert.equal(c.advance(flat,{answer:'erase'}).finished,false);
  const resumed=load();
  assert.equal(resumed.data.answers.voice,'erase');
  assert.equal(resumed.stage().site,'r3');
  denied(resumed,stop,{still:2.99});
  assert.equal(resumed.advance(stop,{still:3}).pay,20);
  assert.equal(resumed.available('signal'),true);
});

test('two independent game clocks persist across pause, route changes and reloads',()=>{
  const routes=[];
  const {load,c}=session(null,(a,b)=>{
    routes.push([a,b]);
    return a==='c3'?103.4:38.2;
  });
  startRelay(c);
  takeMedicine(c);
  assert.deepEqual(routes,[['r2','c4'],['c3','c1']]);
  assert.equal(c.data.relayLeft,59);
  assert.equal(c.data.aidLeft,179);
  c.tick(5);
  assert.equal(load().data.aidLeft,174);
  c.track(null);
  for(const dt of [0,NaN,-5,Infinity]) assert.equal(c.tick(dt),false);
  c.tick(2.5);
  c.save();
  const resume=load();
  assert.equal(resume.data.relayLeft,51.5);
  assert.equal(resume.data.aidLeft,171.5);
  assert.equal(resume.tick(51.5),true);
  assert.equal(resume.tick(0),false);
  resume.track('signal');
  assert.equal(resume.advance(night).pay,28);
  assert.equal(resume.data.relayLeft,null);
  resume.track('aid');
  assert.equal(resume.data.aidLeft,120);
  assert.equal(resume.advance(flat).pay,30);
  assert.equal(resume.data.aidLeft,null);
  const onAir=load();
  assert.ok(onAir.track('air'));
  assert.ok(onAir.choices().some(([name])=>name==='both'));
  guard(onAir,stop,'night',{answer:'both'});
  assert.deepEqual(onAir.advance(night,{answer:'both'}),{id:'air',line:'both',finished:true,pay:42});
  assert.equal(load().data.answers.air,'both');
  onAir.restart();
  assert.deepEqual(load().data.programs,['both']);
});

for (const host of ['crew','kin']) {
  test(host+' can open the broadcast without the joint ending, and a timely relay pays a bonus',()=>{
    const {c,load}=session(null,()=>2);
    startRelay(c);
    assert.equal(c.data.relayLeft,42);
    c.tick(41.99);
    assert.equal(c.advance(night).pay,36);
    if (host==='kin') {
      takeMedicine(c);
      assert.equal(c.data.aidLeft,120);
      assert.equal(c.tick(120),true);
      assert.equal(c.tick(1),false);
      assert.equal(load().stage().line,'backup');
      guard(c,flat,'outside');
      assert.equal(c.advance(stop).pay,12);
    }
    const end=load();
    end.track('air');
    assert.deepEqual(end.choices().map(([key])=>key),['kin','crew']);
    denied(end,night,{answer:'both'});
    assert.equal(end.advance(night,{answer:host}).line,host);
    assert.equal(load().data.answers.air,host);
  });
}

test('Marmalade needs a quiet approach on foot and a wet pickup unlocks the umbrella return',()=>{
  const {c,load}=session();
  c.track('cat');
  guard(c,stop,'foot',{still:5});
  denied(c,foot,{still:2.99});
  assert.equal(c.advance(foot,{still:3}).line,'crouch');
  guard(c,stop,'foot');
  c.track('rain');
  guard(c,{...stop,rain:.12},'rain');
  assert.equal(c.advance({...stop,rain:.13}).line,'share');
  const resumed=load();
  assert.equal(resumed.stage().site,'c2');
  assert.equal(resumed.advance(stop).pay,14);
  resumed.track('cat');
  assert.equal(resumed.stage().site,'c4');
  assert.equal(resumed.advance(foot).pay,18);
});

test('three framed photographs persist in order, from daytime noodles to the night gate',()=>{
  const {c,load}=session();
  c.track('album');
  guard(c,night,'day',{photo:photos[0]});
  guard(c,stop,'aim',{photo:photos[0]});
  for(const photo of [null,'','https://example.invalid/test.jpg','data:image/png;base64,AAAA',prefix+'a'.repeat(220000)]) {
    denied(c,shot,{photo});
  }
  assert.equal(c.advance(shot,{photo:photos[0]}).pay,0);
  const next=load();
  assert.equal(next.stage().site,'r2');
  next.advance(shot,{photo:photos[1]});
  guard(next,shot,'night',{photo:photos[2]});
  assert.equal(next.advance({...shot,night:true},{photo:photos[2]}).pay,25);
  assert.deepEqual(load().data.photos,photos);
});

test('a reward is paid once across alternate branches and district restarts',()=>{
  const {c,load}=session();
  assert.equal(finishTape(c).pay,16);
  takeMedicine(c);
  assert.equal(c.advance(flat).pay,30);
  c.restart();
  const replay=load();
  assert.deepEqual(replay.data.done,[]);
  assert.equal(replay.data.tracked,null);
  assert.equal(finishTape(replay,'tea').pay,0);
  takeMedicine(replay);
  replay.tick(replay.data.aidLeft);
  assert.equal(replay.advance(stop).pay,0);
  assert.equal(finishTape(load('guangzhou')).pay,16);
});

test('broken JSON, unavailable storage and out-of-order progress leave a playable campaign',()=>{
  for (const raw of ['{','null','[]',JSON.stringify({tracked:'air',done:['air','signal','unknown'],
    steps:{tape:9,cat:-1,aid:'1'},answers:{tape:'unknown'}})]) {
    const {c}=session(raw);
    assert.equal(c.stage(),null);
    assert.deepEqual(c.data.done,[]);
    assert.deepEqual(c.data.steps,{});
    assert.equal(finishTape(c).pay,16);
    assert.equal(c.persistent,true);
  }
  const unavailable=createCampaign({store:()=>{throw Error('Storage unavailable');}});
  assert.equal(finishTape(unavailable).pay,16);
  assert.equal(unavailable.persistent,false);
});

test('malformed completion and payment lists cannot unlock chapters or remove a reward',()=>{
  const {c}=session(JSON.stringify({done:'tape',paid:'air',tracked:'voice'}));
  assert.deepEqual(c.data.done,[]);
  assert.deepEqual(c.data.paid,[]);
  assert.equal(c.stage(),null);
});

test('an incomplete payment ledger retains completed rewards on restart',()=>{
  const {c}=session(JSON.stringify({done:['tape'],answers:{tape:'gate'}}));
  c.restart();
  assert.equal(finishTape(c).pay,0);
});

test('a missing clue or inconsistent edit returns to the choice instead of skipping it',()=>{
  const tape=session(JSON.stringify({tracked:'tape',steps:{tape:1},answers:{tape:'unknown'}})).c;
  assert.equal(tape.stage().site,'r1');
  assert.deepEqual(tape.choices().map(([id])=>id),['tea','gate']);
  const edit=session(JSON.stringify({
    tracked:'voice',done:['tape'],steps:{voice:1},answers:{tape:'tea',voice:'cut'},
  })).c;
  assert.equal(edit.stage().line,'consent');
  denied(edit,flat);
  assert.equal(edit.advance(flat,{answer:'erase'}).finished,false);
});

test('broken timers keep deliveries playable and cannot manufacture an early finish bonus',()=>{
  const {c}=session(JSON.stringify({
    tracked:'aid',done:['tape','voice'],steps:{aid:1,signal:2},
    answers:{tape:'tea',voice:'erase'},aidLeft:'invalid',relayLeft:-2,
  }));
  assert.equal(c.stage().line,'backup');
  assert.equal(c.advance(stop).pay,12);
  assert.ok(c.track('signal'));
  assert.equal(c.advance(night).pay,28);
  assert.equal(c.stage('air').site,'c3');
});

test('missing or malformed album data cannot award three photographs for one image',()=>{
  const invalid='data:image/jpeg;base64,AAAA';
  const {c}=session(JSON.stringify({tracked:'album',steps:{album:2},photos:[invalid]}));
  assert.ok(c.track('album'));
  assert.equal(c.stage().site,'r1');
  denied(c,shot,{photo:invalid});
  assert.equal(c.advance(shot,{photo:photos[0]}).finished,false);
  const orphan=session(JSON.stringify({tracked:'album',photos})).c;
  assert.equal(orphan.data.photos.length,0);
});

test('a gap in a completed roll reopens the missing shots without paying for the album twice',()=>{
  const {c,load}=session(JSON.stringify({done:['album'],photos:[photos[0],null,photos[2]]}));
  assert.ok(c.track('album'));
  assert.equal(c.stage().site,'r2');
  assert.deepEqual(c.data.photos,photos.slice(0,1));
  c.advance(shot,{photo:photos[1]});
  assert.equal(c.advance({...shot,night:true},{photo:photos[2]}).pay,0);
  assert.deepEqual(load().data.photos,photos);
});

test('each authored line maps to a bilingual caption, a named speaker and a distinct MP3 buffer',async()=>{
  const ids=Object.keys(lines);
  assert.deepEqual(Object.keys(goals).sort(),[...all].sort());
  assert.deepEqual(Object.keys(recordings).sort(),ids.sort());
  assert.equal(new Set(Object.values(recordings)).size,ids.length);
  function bilingual([cn,en]) {
    assert.match(cn,/\p{Script=Han}/u);
    assert.match(en,/[a-z]/i);
  }
  for (const id of all) {
    const {title,intro,steps}=goals[id];
    bilingual(title);
    assert.ok(lines[intro],intro);
    for (const {verb,line,choices} of steps) {
      bilingual(verb);
      if (line) assert.ok(lines[line],line);
      for (const [key,...labels] of choices??[]) {
        assert.ok(lines[key],key);
        bilingual(labels);
      }
    }
  }
  let bytes;
  const audio={
    state:'running',currentTime:0,
    async decodeAudioData(data){bytes=Buffer.from(data);return {duration:1};},
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    createBufferSource:()=>({connect(){},disconnect(){},start(){},stop(){}}),
    async close(){},
  };
  const player=createVoices({makeContext:()=>audio});
  try {
    assert.equal(player.story('missing-clip'),false);
    for (const id of ids) {
      const [role,...captions]=lines[id];
      bilingual(speakerNames[role]);
      bilingual(captions);
      assert.ok(player.story(id));
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(player.stats().last.actor,id);
      assert.equal(bytes.toString('base64'),recordings[id]);
      assert.equal(bytes.toString('ascii',0,3),'ID3');
      assert.ok(bytes.length>1200);
    }
    player.stopStory();
    assert.equal(player.stats().playing,false);
    assert.equal(player.stats().errors,0);
  } finally {
    player.dispose();
  }
});
