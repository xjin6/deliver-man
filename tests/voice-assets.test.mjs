import test from 'node:test';
import assert from 'node:assert/strict';
import clips from '../speech/clips.json' with {type:'json'};
import story from '../story/voices.json' with {type:'json'};
import fm from '../story/fm.json' with {type:'json'};

// Read frame boundaries without a browser or external decoder. The Chinese
// voice bank uses MPEG-2 Layer III at 24 kHz, with 576 samples per frame.
function duration(key,base64) {
  const data=Buffer.from(base64,'base64');
  assert.equal(data.toString('ascii',0,3),'ID3',key);
  const tag=data.subarray(6,10).reduce((size,b)=>size*128+b,0);
  const rates=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  let cursor=10+tag,frames=0;
  while(cursor<data.length) {
    assert.equal(data.readUInt16BE(cursor)&0xfffe,0xfff2,key);
    const mode=data[cursor+2],rate=rates[mode>>4];
    assert.equal((mode>>2)&3,1,key);
    assert.equal(data[cursor+3]>>6,3,key);
    assert.ok(rate>=64,key);
    cursor+=Math.floor(72000*rate/24000)+((mode>>1)&1);
    frames++;
  }
  assert.equal(cursor,data.length,key+' truncated frame');
  return frames*576/24000;
}

test('Chinese dialogue assets are complete, distinct and bounded in length',()=>{
  const bank=Object.entries(clips).map(([key,{audio}])=>[key,audio]);
  bank.push(...Object.entries(story));
  assert.equal(new Set(bank.map(([,data])=>data)).size,bank.length);
  for(const [key,data] of bank) {
    const seconds=duration(key,data);
    assert.ok(seconds>.18&&seconds<(key.startsWith('digit')?1.1:12),key+' '+seconds);
  }
});

test('all three FM endings contain a different full minute of offline audio',()=>{
  assert.deepEqual(Object.keys(fm).sort(),['both','crew','kin']);
  assert.equal(new Set(Object.values(fm)).size,3);
  for(const [id,url] of Object.entries(fm)) {
    assert.match(url,/^data:audio\/mpeg;base64,/);
    assert.ok(Math.abs(duration(id,url.split(',')[1])-60)<.1,id);
  }
});
