import {main,all,goals} from './script.js';

function validPhoto(s) {
  if(typeof s!=='string'||s.length>=220000||!s.startsWith('data:image/jpeg;base64,/9j/'))return false;
  try{return atob(s.slice(s.indexOf(',')+1)).endsWith('\xff\xd9');}catch{return false;}
}
const fresh = () => ({tracked:null, steps:{}, answers:{}, done:[], photos:[], paid:[], programs:[], aidLeft:null, relayLeft:null});
const allowed=(id,data)=>all.includes(id)&&!data.done.includes(id)&&
  main.slice(0,Math.max(0,main.indexOf(id))).every(k=>data.done.includes(k));

function restore(source) {
  const data=fresh();
  if(!source || typeof source!=='object')return data;
  for(const id of all) {
    if(Array.isArray(source.paid)&&source.paid.includes(id))data.paid.push(id);
    if(!allowed(id,data))continue;
    const done=Array.isArray(source.done)&&source.done.includes(id);
    const index=source.steps?.[id];
    if(done){
      data.done.push(id);
      if(!data.paid.includes(id))data.paid.push(id);
    }
    else if(Number.isInteger(index)&&index>0&&index<goals[id].steps.length)data.steps[id]=index;
    if(done||data.steps[id]) {
      const choice=source.answers?.[id];
      if(goals[id].steps[0].choices?.some(([key])=>key===choice))data.answers[id]=choice;
      if(!done&&id==='voice'&&choice!=='erase')delete data.steps[id];
      if(!done&&id==='tape'&&!data.answers[id])delete data.steps[id];
    }
  }
  if(data.done.includes('aid'))data.answers.aid=source.answers?.aid==='thanks'?'thanks':'backup';
  data.programs=goals.air.steps[0].choices.map(([key])=>key).filter(key=>
    data.answers.air===key||Array.isArray(source.programs)&&source.programs.includes(key));
  const timer=(value)=>Number.isFinite(value)?Math.max(0,Math.min(value,1200)):0;
  if(data.steps.aid===1)data.aidLeft=timer(source.aidLeft);
  if(data.steps.signal===2)data.relayLeft=timer(source.relayLeft);
  if(allowed(source.tracked,data))data.tracked=source.tracked;
  const count=data.done.includes('album')?3:data.steps.album??0;
  if(Array.isArray(source.photos)) {
    for(const frame of source.photos.slice(0,count)){
      if(!validPhoto(frame))break;
      data.photos.push(frame);
    }
  }
  if(data.photos.length<count) {
    data.done=data.done.filter(k=>k!=='album');
    if(data.photos.length)data.steps.album=data.photos.length;
    else delete data.steps.album;
  }
  return data;
}

// All clocks use game seconds. Switching the tracked route must never reset
// the sealed-bag timer or the relay run. Moving interrupts quiet activities.
export function createCampaign({store,city,travelSeconds=()=>90}={}) {
  const key='courier.story.1.'+city;
  let data=fresh(),persistent=true,elapsed=0;
  try{data=restore(JSON.parse(store().getItem(key)));}catch{persistent=false;}
  function save() {
    elapsed=0;
    try{store().setItem(key,JSON.stringify(data));persistent=true;}catch{persistent=false;}
  }
  function track(id) {
    if(id!==null&&!allowed(id,data))return false;
    data.tracked=id;
    save();
    return true;
  }
  function restart() {
    const {paid,programs}=data;
    data={...fresh(),paid,programs};
    save();
  }
  function stage(id=data.tracked) {
    if(!allowed(id,data))return null;
    const step=data.steps[id]??0;
    const base=goals[id].steps[step];
    if(id==='tape'&&step===1&&data.answers.tape==='gate')
      return {...base,site:'c2',line:'gate',verb:['向门岗核实','Ask the guard']};
    if(id==='aid'&&step===1&&data.aidLeft===0)
      return {site:'c1',line:'backup',verb:['在楼下交给接应人','Meet the guard outside']};
    return base;
  }
  function choices() {
    return (stage()?.choices??[]).filter(([key])=>key!=='both'||data.answers.aid==='thanks');
  }
  function tick(dt) {
    if(!Number.isFinite(dt)||dt<=0)return false;
    let expired=false;
    for(const timer of ['aidLeft','relayLeft']) {
      if(!(data[timer]>0))continue;
      data[timer]=Math.max(0,data[timer]-dt);
      if(!data[timer])expired=true;
    }
    if(data.aidLeft>0||data.relayLeft>0)elapsed+=dt;
    if(expired||elapsed>4)save();
    return expired;
  }
  function status(c) {
    const goal=stage();
    if(!goal)return 'none';
    if(c.blocked)return 'busy';
    if(c.room) {
      if(!goal.flat||goal.site!==c.room.id)return 'outside';
      if(c.room.area!=='flat')return c.room.atLift?'lift':'lobby';
      return c.room.atCounter?'ready':'visit';
    }
    if(!(c.distance<=6.9)||!c.clear)return 'travel';
    if(c.cruise||Math.abs(c.speed)>1.15)return 'stop';
    if(c.car)return 'car';
    if(goal.flat)return 'enter';
    if(goal.foot&&!c.foot)return 'foot';
    if(goal.ride&&c.foot)return 'ride';
    if((goal.night&&!c.night)||(goal.day&&c.night))return goal.night?'night':'day';
    if(goal.rain&&!(c.rain>.12))return 'rain';
    if(goal.photo&&!c.framed)return 'aim';
    return 'ready';
  }
  function advance(c,{answer,frequency,still,photo}={}) {
    const id=data.tracked, goal=stage();
    if(!goal||status(c)!=='ready')return null;
    if(goal.choices&&!choices().some(([key])=>key===answer))return null;
    if(goal.tune&&frequency!==97.3)return null;
    if((goal.hold||goal.record)&&!(still>=3))return null;
    if(goal.photo) {
      if(!validPhoto(photo))return null;
      data.photos.push(photo);
    }
    if(goal.choices)data.answers[id]=answer;
    let line=goal.line;
    if(id==='tape'&&goal.choices)line=answer==='tea'?'search':'privacy';
    if(id==='voice'&&goal.choices)line=answer;
    if(id==='air')line=answer;
    if(goal.tune)line='relay';
    const step=(data.steps[id]??0)+1;
    const finished=step>=goals[id].steps.length||id==='voice'&&goal.choices&&answer==='cut';
    let pay=0;
    if(finished) {
      pay=goals[id].pay;
      if(id==='air'&&!data.programs.includes(answer))data.programs.push(answer);
      if(id==='aid') {
        data.answers.aid=line;
        if(line==='backup')pay=12;
        data.aidLeft=null;
      }
      if(id==='signal') {
        if(data.relayLeft>0)pay+=8;
        data.relayLeft=null;
      }
      if(data.paid.includes(id))pay=0;
      else data.paid.push(id);
      data.done.push(id);
      delete data.steps[id];
      data.tracked=null;
    } else {
      data.steps[id]=step;
      if(id==='aid')data.aidLeft=Math.max(120,Math.ceil(travelSeconds('c3','c1'))+75);
      if(id==='signal'&&step===2)data.relayLeft=Math.max(42,Math.ceil(travelSeconds('r2','c4'))+20);
    }
    save();
    return {id,line,finished:!!finished,pay};
  }
  return {track,stage,status,tick,advance,choices,save,restart,available:id=>allowed(id,data),
    get data(){return data;},get persistent(){return persistent;}};
}
