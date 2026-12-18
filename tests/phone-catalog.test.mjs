import assert from 'node:assert/strict';
import test from 'node:test';
import { artworkURL, audiusTrack, searchAudius, streamURL } from '../phone-audio/audius.js';
import { createMusicPlayer } from '../phone-audio/player.js';

// No HTTP request is needed to exercise the public-read response contract.
const song={
  id:'a1234', title:'一起去看海', user:{name:'Blue Line'}, genre:'Rock',
  duration:185, is_streamable:true, is_available:true, access:{stream:true},
  permalink:'/blue_line/waves',cover_art_sizes:'Qm'+'a'.repeat(44),
  stream:{url:'https://example.org/expired'},artwork:{'150x150':'https://example.org/not-used'},
};
class AudioStub extends EventTarget {
  paused=true;
  readyState=1;
  currentTime=0;
  async play(){this.paused=false;}
  pause(){this.paused=true;}
  removeAttribute(key){delete this[key];}
  load(){this.currentTime=0;}
}

test('the broadcast adds one playable offline program per ending without interrupting music',async()=>{
  const audio=new AudioStub(),player=createMusicPlayer({audio});
  await player.toggle();
  const current=audio.src;
  player.broadcast('kin');player.broadcast('kin');player.broadcast('bad');
  assert.equal(audio.src,current);
  assert.equal(player.tracks.length,4);
  await player.broadcast('both',true);
  assert.match(audio.src,/^data:audio\/mpeg;base64,SUQ/);
  assert.equal(player.stats().artist,'FM 97.3');
  assert.equal(player.stats().playing,true);
  await player.broadcast('crew',true);
  assert.equal(player.stats().tracks,6);
  assert.equal(new Set(player.tracks.map(song=>song.src)).size,6);
  player.dispose();
});

test('only a submitted query requests Audius and the search stays on the public read endpoint',async()=>{
  let calls=0;
  const term='看海 + Blue Line & ?';
  const {signal}=new AbortController();
  const request=async(url,options)=>{
    calls++;
    assert.equal(url.origin+url.pathname,'https://api.audius.co/v1/tracks/search');
    assert.equal(url.searchParams.get('query'),term);
    assert.equal(url.searchParams.get('limit'),'12');
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.signal,signal);
    return Response.json({data:[song,null,song]});
  };
  assert.deepEqual(await searchAudius('  ',{request}),[]);
  assert.equal(calls,0);
  const results=await searchAudius(' '+term+' ',{request,signal});
  assert.equal(calls,1);
  assert.equal(results.length,1);
  const [track]=results;
  assert.equal(track.title,song.title);
  assert.equal(track.artist,song.user.name);
  assert.equal(track.page,'https://audius.co/blue_line/waves');
  assert.equal(track.src,'https://api.audius.co/v1/tracks/a1234/stream?app_name=TideMusic');
  assert.equal(artworkURL(track.art),'https://creatornode.audius.co/content/'+song.cover_art_sizes+'/150x150.jpg');
  assert.equal(artworkURL('../other'),null);
  assert.equal(streamURL('../track'),null);
});

test('gated tracks stay locked and deleted or malformed tracks never appear',()=>{
  for(const fields of [{is_streamable:false},{is_streamable:undefined},{is_stream_gated:true},
    {stream_conditions:{purchase:{}}},{is_available:false},{access:{stream:false}},{allowed_api_keys:['private']}]) {
    assert.equal(audiusTrack({...song,...fields}).src,null);
  }
  for(const fields of [{id:'a/b'},{id:123},{title:'   '},{user:null},{is_delete:true},{is_unlisted:true},
    {is_scheduled_release:true},{permalink:'//other.example/path'},{permalink:'/\\other.example/path'}]) {
    assert.equal(audiusTrack({...song,...fields}),null);
  }
});

test('empty, rate-limited, invalid and offline responses are distinguishable',async()=>{
  assert.deepEqual(await searchAudius('abc',{request:async()=>Response.json({data:[]})}),[]);
  await assert.rejects(searchAudius('abc',{request:async()=>new Response(null,{status:429})}),{status:429});
  await assert.rejects(searchAudius('abc',{request:async()=>Response.json({})}),/Invalid Audius/);
  await assert.rejects(searchAudius('abc',{request:async()=>{throw Error('offline');}}),/offline/);
});

test('remote queue mixes with offline tracks, deduplicates and respects pause, voice, skip and removal',async t=>{
  const audio=new AudioStub();
  const player=createMusicPlayer({audio});
  t.after(player.dispose);
  const first=audiusTrack(song), second=audiusTrack({...song,id:'b1234'});
  player.addStream({...first,src:'https://example.org/blocked'});
  player.addStream(audiusTrack({...song,is_stream_gated:true}));
  assert.equal(player.stats().tracks,3);
  player.addStream(first,false);
  assert.equal(player.stats().playing,false);
  assert.equal(audio.src,undefined);
  await player.addStream(first);
  player.addStream(second,false);
  assert.equal(player.stats().tracks,5);
  assert.equal(player.stats().provider,'Audius');
  assert.equal(audio.src,first.src);
  player.seek(55);
  player.setPaused(true);
  player.setVolume(.5);
  player.setDucked(true);
  assert.equal(audio.volume,.13);
  assert.ok(audio.paused);
  player.setPaused(false);
  assert.equal(player.stats().elapsed,55);
  audio.dispatchEvent(new Event('ended'));
  assert.equal(audio.src,second.src);
  player.remove(3);
  assert.equal(player.stats().track,3);
  assert.equal(player.stats().playing,true);
  player.remove(3);
  assert.equal(player.stats().tracks,3);
  assert.equal(player.stats().playing,false);
  assert.equal(player.stats().provider,null);
  assert.equal(audio.src,undefined);
});

test('a stalled or failed stream can retry, and late failures cannot interrupt local audio',async t=>{
  const audio=new AudioStub();
  const player=createMusicPlayer({audio,english:true});
  t.after(player.dispose);
  const song1=audiusTrack(song);
  audio.play=async()=>{throw Error('offline');};
  await player.addStream(song1);
  assert.match(player.stats().alert,/Audius/);
  assert.equal(player.stats().loading,false);
  audio.play=AudioStub.prototype.play;
  await player.toggle();
  assert.equal(audio.src,song1.src);
  assert.equal(player.stats().alert,'');
  audio.dispatchEvent(new Event('waiting'));
  assert.ok(player.stats().loading);
  audio.dispatchEvent(new Event('playing'));
  assert.equal(player.stats().loading,false);
  let reject;
  audio.play=()=>new Promise((_,fail)=>{reject=fail;});
  const stale=player.select(3);
  assert.ok(player.stats().loading);
  audio.play=AudioStub.prototype.play;
  await player.select(0);
  reject(Error('superseded'));
  await stale;
  assert.equal(player.stats().playing,true);
  assert.equal(player.stats().track,0);
  assert.equal(player.stats().alert,'');
  assert.equal(player.stats().loading,false);
});
