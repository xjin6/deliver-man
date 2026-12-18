import assert from 'node:assert/strict';
import test from 'node:test';
import { createMusicPlayer, recordingsFor } from '../phone-audio/player.js';

class Media extends EventTarget {
  paused=true;
  currentTime=0;
  readyState=1;
  volume=1;
  src='';
  async play(){this.paused=false;}
  pause(){this.paused=true;}
  load(){this.currentTime=0;}
  removeAttribute(key){delete this[key];}
}

test('both phone editions contain the same three offline stereo recordings with localized titles',()=>{
  const cn=recordingsFor(false), en=recordingsFor(true);
  assert.equal(cn.length,3);
  assert.equal(new Set(cn.map(s=>s.genre)).size,3);
  for(const [i,track] of cn.entries()) {
    assert.notEqual(track.title,en[i].title);
    assert.equal(track.src,en[i].src);
    assert.match(track.src,/^data:audio\/mpeg;base64,/);
    assert.ok(track.duration>=90);
    const bytes=Buffer.from(track.src.split(',')[1],'base64');
    assert.ok(bytes.length>1000000);
    assert.ok(bytes.toString('ascii',0,3)==='ID3' || bytes[0]===0xff);
  }
});

test('phone music advances on track end, wraps both ways, and survives shift pause independently of manual pause',async()=>{
  const audio=new Media();
  const player=createMusicPlayer({audio});
  assert.equal(player.stats().playing,false);
  await player.toggle();
  assert.equal(player.stats().playing,true);
  player.seek(23);
  player.setPaused(true);
  assert.equal(player.stats().playing,false);
  assert.equal(player.stats().elapsed,23);
  player.setPaused(false);
  assert.equal(player.stats().playing,true);
  player.toggle();
  player.setPaused(true);
  player.setPaused(false);
  assert.equal(player.stats().playing,false);
  await player.select(-1);
  assert.equal(player.stats().track,2);
  audio.dispatchEvent(new Event('ended'));
  assert.equal(player.stats().track,0);
  player.seek(1e5);
  assert.equal(audio.currentTime,player.stats().duration);
  player.seek(-1);
  assert.equal(audio.currentTime,0);
  player.reset();
  assert.equal(player.stats().playing,false);
  assert.equal(player.stats().track,0);
  assert.equal(player.stats().elapsed,0);
  player.dispose();
});

test('notification ducking preserves the rider’s own volume and cancels old fades',async t=>{
  const audio=new Media();
  const player=createMusicPlayer({audio});
  t.after(player.dispose);
  player.setVolume(.7);
  player.setDucked(true);
  assert.ok(audio.volume<.21);
  assert.equal(player.stats().volume,.7);
  player.setDucked(false);
  assert.equal(audio.volume,.7);
  await player.toggle();
  player.setDucked(true);
  player.setVolume(.5);
  assert.equal(audio.volume,.13);
  player.setVolume(-1);
  assert.equal(player.stats().volume,0);
  player.setVolume(2);
  assert.equal(player.stats().volume,1);
  player.setVolume(NaN);
  assert.equal(player.stats().volume,1);
});

test('file imports stay in the current player, deduplicate and release the correct source',async t=>{
  const player=createMusicPlayer({audio:new Media()});
  t.after(player.dispose);
  const one=new File(['example'],'<sample>.mp3',{type:'audio/mpeg'});
  const two=new File(['example2'],'sample.mp3',{type:'audio/mpeg'});
  await player.addFiles([one,one,two]);
  assert.equal(player.stats().tracks,5);
  assert.equal(player.stats().title,'<sample>');
  assert.match(player.tracks[3].src,/^blob:/);
  await player.select(4);
  player.remove(3);
  assert.equal(player.stats().track,3);
  assert.equal(player.stats().title,'sample');
  assert.equal(player.stats().playing,true);
  player.remove(3);
  assert.equal(player.stats().playing,false);
  assert.equal(player.stats().tracks,3);
  player.remove(0);
  assert.equal(player.stats().tracks,3);
  await player.addFiles([new File(['!'],'ignore.txt',{type:'text/plain'})]);
  assert.ok(player.stats().alert);
});

test('an obsolete rejected playback cannot stop the next song',async()=>{
  const audio=new Media();
  const player=createMusicPlayer({audio});
  let reject;
  audio.play=()=>new Promise((resolve,no)=>{reject=no;});
  const first=player.toggle();
  audio.play=Media.prototype.play;
  await player.select(1);
  reject(Error('superseded'));
  await first;
  assert.equal(player.stats().track,1);
  assert.equal(player.stats().playing,true);
  assert.equal(player.stats().alert,'');
  player.dispose();
});
