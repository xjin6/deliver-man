import baseClips from './clips.json' with {type:'json'};
import broadcast from '../story/voices.json' with {type:'json'};
import { articulation,rest } from './articulation.js';

const clips={...baseClips};
for(const [key,audio] of Object.entries(broadcast))clips['quest-'+key]={audio};

const talkClips = Object.keys(clips).filter(key=>key.startsWith('talk'));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));

// Most conversations are a relationship-dependent greeting followed by one
// of the authored lines. Select by text so edits to story order are safe.
export function dialogueClips({line='',role}) {
  const keys=[];
  for(let i=0;i<4;i++) {
    const key=role+'g'+i, recording=clips[key];
    if(recording && line.startsWith(recording.text)) {
      keys.push(key);
      line=line.slice(recording.text.length).trim();
      break;
    }
  }
  const found=talkClips.find(k=>line===clips[k].text);
  if(found) keys.push(found);
  return keys;
}

export function pickupClips(code) {
  if(clips['order'+code])return ['order'+code];
  return /^\d{4}$/.test(code)
    ? ['prefix',...Array.from(String(code),n=>'digit'+n),'suffix'] : ['roomCode'];
}

// Decode only voices the user actually encounters. A scene change, a new
// line, or the mute button invalidates both running and in-flight playback.
export function createVoices({duck=()=>{},makeContext=()=>new AudioContext()}={}) {
  let context,enabled=true,paused=false,disposed=false;
  let now=0,nextAmbient=1.45,active=null,entered=null,inDialogue=null,mutedByScene=false;
  let last=null,started=0,errors=0,ducked=false;
  const cache=new Map(), cooldown=new Map(), variants=new Map();
  function duckMusic(value) {
    if(value===ducked)return;
    ducked=value;
    duck(value);
  }
  function unlock() {
    if(disposed||!enabled||paused)return;
    try {
      context??=makeContext();
      if(context.state!=='running')context.resume().catch(()=>{errors++;});
    } catch {errors++;}
  }
  function decode(key) {
    if(cache.has(key))return cache.get(key);
    const data=Uint8Array.from(atob(clips[key].audio),c=>c.charCodeAt(0));
    const buffer=context.decodeAudioData(data.buffer);
    if(cache.size>=24)cache.delete(cache.keys().next().value);
    cache.set(key,buffer);
    buffer.catch(()=>cache.delete(key));
    return buffer;
  }
  function stop() {
    if(!active)return;
    const {sources,gain,pan}=active;
    active=null;
    for(const source of sources) {
      source.onended=null;
      source.stop();
      source.disconnect();
    }
    gain?.disconnect();
    pan?.disconnect();
    duckMusic(false);
  }
  function play(keys,kind,volume=.9,stereo=0,actor=null,replyPan=null,partner=null) {
    if(!enabled||paused||disposed||!context||!keys.length||keys.some(k=>!clips[k]))return false;
    stop();
    const job={keys,kind,actor,sources:[],duration:0,segments:[]};
    active=job;
    nextAmbient=now+11;
    Promise.all(keys.map(decode)).then(buffers=>{
      if(active!==job)return;
      const gain=job.gain=context.createGain();
      gain.gain.value=volume;
      const pan=job.pan=context.createStereoPanner?.();
      if(pan) {
        pan.pan.value=clamp(stereo,-.72,.72);
        gain.connect(pan).connect(context.destination);
      } else gain.connect(context.destination);
      const motion=buffers.map(articulation);
      let when=context.currentTime+.01;
      for (const [i,buffer] of buffers.entries()) {
        if (i===1 && replyPan!==null) {
          when+=.28;
          job.duration+=.28;
          pan?.pan.setValueAtTime(clamp(replyPan,-.72,.72),when);
        }
        const source=context.createBufferSource();
        source.buffer=buffer;
        source.connect(gain);
        source.start(when);
        job.segments.push({actor:i===1&&partner?partner:actor,
          at:when,end:when+buffer.duration,sample:motion[i]});
        job.sources.push(source);
        const seconds=buffer.duration+(keys[i].startsWith('digit')?.015:.066);
        job.duration+=seconds;
        when+=seconds;
      }
      job.sources.at(-1).onended=()=>{if(active===job)stop();};
      if(!paused)duckMusic(true);
      last={kind,actor,keys:keys.slice(),time:now,duration:job.duration};
      started++;
    }).catch(()=>{if(active===job){errors++;stop();}});
    return true;
  }
  function mouth(actor){
    if(!enabled||paused||!context)return null;
    const now=context.currentTime+.026;
    // Only the current speaker moves their lips. Keep listeners and the
    // selected actor quiet between lines, even while choices remain open.
    if(active) {
      for(const cue of active.segments){
        if(cue.actor===actor&&now>=cue.at&&now<cue.end)return cue.sample?.(now-cue.at)??null;
      }
    }
    return inDialogue?.actorId===actor||active?.actor===actor?rest:null;
  }
  function setEnabled(value) {
    if (enabled===!!value)return;
    enabled=!!value;
    if(enabled) {
      unlock();
      nextAmbient=now+.5;
      if(inDialogue)dialogue(inDialogue);
    } else {
      stop();
      context?.suspend().catch(()=>{});
    }
  }
  function setPaused(value) {
    paused=!!value;
    if(!context || !enabled)return;
    if(paused) {
      duckMusic(false);
      context.suspend().catch(()=>{});
    } else {
      unlock();
      if(active?.sources.length)duckMusic(true);
    }
  }
  function dialogue(line) {
    if(!line || line.phase!=='dialogue') {
      if(inDialogue)stop();
      inDialogue=null;
      nextAmbient=now+9;
      return;
    }
    inDialogue=line;
    play(dialogueClips(line),'dialogue',.91,0,line.actorId);
  }
  function handoff(action) {
    const key={waiting:'wait',ready:'ready',pickup:'pickup',delivered:entered==='flat'?'flatThanks':'delivered'}[action];
    if(key)play([key],'delivery',.9,0,entered?'indoor-0':null);
  }
  function enter(area) {
    stop();
    entered=area;
    if(!area){nextAmbient=now+3;return;}
    const key={lobby:'roomLobby',shop:'roomShop',flat:'roomFlat'}[area];
    if(key)play([key],'welcome',.72,0,'indoor-0');
  }
  function indoors(role,code,index=0) {
    const key=role==='clerk'?'roomClerk':role==='guard'?'roomGuard':
      entered==='flat'?'roomResident':'roomVisitor';
    play(code?pickupClips(code):[key],'indoor',.88,0,'indoor-'+index);
  }
  function update({state,street,crowd,night=false,rain=0,indoors=false,phoneOpen=false,fighting=false,driving=false}) {
    now=state.time;
    if(!context||!enabled||disposed||paused)return;
    if(fighting||phoneOpen) {
      if(!mutedByScene)stop();
      mutedByScene=true;
      nextAmbient=now+1.45;
      return;
    }
    mutedByScene=false;
    if(indoors||!street||inDialogue||state.mode!=='playing')return;
    if(active?.kind==='ambient' && (Math.abs(state.speed)>5 || (active.location&&distance(state,active.location)>8)))stop();
    if(active||now<nextAmbient || (driving && Math.abs(state.speed)>1.5))return;
    nextAmbient=now+.75;
    const ready=p=>now>=(cooldown.get(p.id)??0);
    const close=street.nearest(state,4.9,ready);
    const residents=close?[]:crowd.snapshot().filter(p=>p.kind==='person' && p.id.startsWith('pedestrian-') &&
      distance(p,state)<4.4&&ready(p)&&crowd.staticClear(state,p,.02));
    const person=close??residents.sort((a,b)=>distance(a,state)-distance(b,state))[0];
    if(!person)return;
    const category=person.role??(rain>.4?'rain':night?'night':'pedestrian');
    const index=variants.get(category)??0;
    const variation=index%(category==='pedestrian'?6:2);
    const key=category+variation;
    const d=distance(person,state);
    const side=p=>((p.x-state.x)*Math.cos(state.heading)-(p.z-state.z)*Math.sin(state.heading))/Math.max(1,distance(p,state));
    // Pair nearby people across a short, clear line. Responses are part of
    // the same cancellable timeline as the question, never a second player.
    const partner=residents.find(p=>p!==person && distance(person,p)<2.85 && crowd.staticClear(person,p,.02));
    const reply=({pedestrian:'answer',night:'lateanswer',rain:'wetanswer'})[category]+variation;
    const keys=partner&&clips[reply]?[key,reply]:[key];
    if(!play(keys,'ambient',clamp(.71-.093*d,.20,.66),side(person),person.id,partner?side(partner):null,partner?.id))return;
    active.location=person;
    if(close)street.react?.(person.id,'talk',now,1.91);
    if(partner)cooldown.set(partner.id,now+35);
    variants.set(category,index+1);
    cooldown.set(person.id,now+35);
    nextAmbient=now+12+index%3;
  }
  function tune(mhz) {
    if(!enabled||paused||disposed||!context?.createOscillator)return;
    const locked=mhz===97.3;
    const tones=locked?[1175,1760]:[215+Math.max(0,18-Math.abs(973-mhz*10))*13];
    for(const [i,hz] of tones.entries()){
      const at=context.currentTime+i*.135;
      const osc=context.createOscillator(),volume=context.createGain();
      osc.frequency.value=hz;
      volume.gain.setValueAtTime(.0001,at);
      volume.gain.exponentialRampToValueAtTime(locked?.08:.023,at+.006);
      volume.gain.exponentialRampToValueAtTime(.0001,at+(locked?.53:.05));
      osc.connect(volume).connect(context.destination);
      osc.onended=()=>{osc.disconnect();volume.disconnect();};
      osc.start(at);osc.stop(at+(locked?.54:.06));
    }
  }
  function reset() {
    stop();
    now=started=errors=0;
    last=entered=inDialogue=null;
    nextAmbient=1.45;
    paused=mutedByScene=false;
    variants.clear();
    cooldown.clear();
  }
  function dispose() {
    if(disposed)return;
    reset();
    disposed=true;
    cache.clear();
    context?.close().catch(()=>{});
  }
  function stats() {
    return {enabled,paused,playing:!!active?.sources.length&&!paused,context:context?.state??'idle',
      clips:Object.keys(clips).length,started,errors,last:last&&{...last,keys:[...last.keys]}};
  }
  return {unlock,setEnabled,setPaused,reset,dispose,update,dialogue,handoff,enter,indoors,stats,
    mouth,tune,story(key){unlock();return play(['quest-'+key],'story',.94,0,key);},
    stopStory(){if(active?.kind==='story')stop();},
    get enabled(){return enabled;}};
}
