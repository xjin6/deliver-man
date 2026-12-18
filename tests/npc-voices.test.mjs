import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createVoices,dialogueClips,pickupClips} from '../speech/voices.js';
import clips from '../speech/clips.json' with {type:'json'};

const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup(decode) {
  const nodes=[], ducks=[];
  const node=()=>({connect:d=>d,disconnect(){}});
  const context={
    state:'running',currentTime:1,
    createGain:()=>({...node(),gain:{}}),
    createStereoPanner:()=>({...node(),pan:{setValueAtTime(){}}}),
    createBufferSource(){
      const source={...node(),start(time){this.at=time;},stop(){this.stopped=true;}};
      nodes.push(source);
      return source;
    },
    decodeAudioData:decode??(async()=>({duration:1})),
    async resume(){this.state='running';},
    async suspend(){this.state='suspended';},
    async close(){this.state='closed';},
  };
  const voices=createVoices({makeContext:()=>context,duck:on=>ducks.push(on)});
  voices.unlock();
  return {nodes,ducks,context,voices};
}

test('offline audio covers each authored opening line, greetings and arbitrary pickup codes', async()=>{
  const script=await readFile(new URL('../encounters.js',import.meta.url),'utf8');
  const lines=Array.from(script.matchAll(/title: '[^']+', line: '([^']+)'/g),m=>m[1]);
  assert.equal(lines.length,16);
  for(const line of lines){
    const ids=dialogueClips({line});
    assert.equal(clips[ids[0]].text,line);
    const greeting=clips.clerkg1.text;
    assert.deepEqual(dialogueClips({line:greeting+line,role:'clerk'}),['clerkg1',ids[0]]);
  }
  assert.deepEqual(pickupClips('1137'),['order1137']);
  assert.deepEqual(pickupClips('3027'),['prefix','digit3','digit0','digit2','digit7','suffix']);
  for(const clip of Object.values(clips)) {
    const bytes=Buffer.from(clip.audio,'base64');
    assert.equal(bytes.subarray(0,3).toString(),'ID3');
    assert.ok(bytes.length>1200);
    assert.ok(clip.text);
  }
});

test('dialogue replaces ambient audio, pauses without overlapping and releases ducking on mute',async()=>{
  const {voices,context,nodes,ducks}=setup();
  const ready={mode:'playing',x:0,z:0,speed:0,time:2,heading:0};
  const street={nearest:()=>({id:'clerk-r1',role:'clerk',x:1,z:1})};
  voices.update({state:ready,street});await flush();
  assert.equal(voices.stats().last.kind,'ambient');
  voices.dialogue({phase:'dialogue',line:clips.talk1.text,role:'guard'});
  await flush();
  assert.equal(nodes[0].stopped,true);
  assert.equal(voices.stats().last.kind,'dialogue');
  voices.setPaused(true);assert.equal(context.state,'suspended');
  assert.equal(ducks.at(-1),false);
  voices.setPaused(false);assert.equal(ducks.at(-1),true);
  voices.setEnabled(false);
  assert.equal(nodes.at(-1).stopped,true);
  assert.equal(ducks.at(-1),false);
  voices.setEnabled(true);await flush();
  assert.equal(voices.stats().playing,true);
  voices.dialogue(null);
  assert.equal(voices.stats().playing,false);
  voices.dispose();
  assert.equal(context.state,'closed');
});

test('street dialogue follows decoded syllables, including rests, handovers and pause',async()=>{
  const samples=Float32Array.from({length:24000},(_,i)=>i>5000&&i<13000?.4*Math.sin(i*2*Math.PI*265/24000):0);
  const {voices,nodes,context}=setup(async()=>({sampleRate:24000,duration:1,getChannelData:()=>samples}));
  voices.dialogue({actorId:'guard',role:'guard',phase:'dialogue',line:clips.talk1.text});
  await flush();
  const at=nodes[0].at;
  assert.equal(voices.mouth('guard').open,0);
  context.currentTime=at+.32;
  assert.ok(voices.mouth('guard').open>.8);
  assert.equal(voices.mouth('clerk'),null);
  voices.setPaused(true);
  assert.equal(voices.mouth('guard'),null);
  voices.setPaused(false);
  context.currentTime=at+.78;
  assert.equal(voices.mouth('guard').open,0);
  voices.dialogue(null);
  assert.equal(voices.mouth('guard'),null);
  voices.indoors('clerk','3027',1);await flush();
  context.currentTime=nodes[1].at+.32;
  assert.ok(voices.mouth('indoor-1').open>.8);
  assert.equal(voices.mouth('indoor-0'),null);
  voices.dispose();
});

test('an interrupted decode never speaks after a scene change',async()=>{
  const resolvers=[];
  const {voices,nodes}=setup(()=>new Promise(done=>resolvers.push(done)));
  voices.enter('shop');
  voices.indoors('clerk','1137');
  resolvers[0]({duration:2});
  await flush();assert.equal(nodes.length,0);
  voices.enter(null);
  resolvers[1]({duration:4});
  await flush();assert.equal(nodes.length,0);
  voices.reset();
  assert.equal(voices.stats().started,0);
});

test('passersby can answer each other, speech has a cooldown, and opening the phone stops it',async()=>{
  const {voices,nodes}=setup();
  const crowd={snapshot:()=>[1,2].map(x=>({x,z:1,id:'pedestrian-'+x,kind:'person'})),staticClear:()=>true};
  const street={nearest:()=>null};
  const state={x:0,z:0,heading:0,speed:0,time:3,mode:'playing'};
  voices.update({crowd,street,state});
  await flush();
  assert.deepEqual(voices.stats().last.keys,['pedestrian0','answer0']);
  assert.ok(nodes[1].at>nodes[0].at+nodes[0].buffer.duration);
  voices.update({crowd,street,state,phoneOpen:true});
  assert.ok(nodes.every(n=>n.stopped));
  state.time=21;voices.update({crowd,street,state});await flush();
  assert.equal(voices.stats().started,1);
  state.time=44;voices.update({crowd,street,state,rain:1});await flush();
  assert.deepEqual(voices.stats().last.keys,['rain0','wetanswer0']);
  voices.dispose();
});
