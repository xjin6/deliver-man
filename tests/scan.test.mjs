import {test} from 'node:test';
import assert from 'node:assert/strict';
import {align,points,grid,solve,displacement,apertures} from '../portraits/scan/registration.js';
import {guest,previewScan,scanFor,readLibrary,packScan,release} from '../portraits/scan/identity.js';
import {createCharacter} from '../character-model.js';
import {personalLook,sanitizeLook,defaultLook} from '../cast.js';
import {guestFace,localRider} from '../portraits/local.js';

test('the creator is baked into a fresh install and registration ignores zoom and head roll',()=>{
  assert.ok(scanFor(personalLook));
  const theta=.302,c=Math.cos(theta),s=Math.sin(theta);
  const rotated=points.map(([x,y,z])=>[x*c-y*s+94,x*s+y*c-120,z].map(v=>v*.66));
  const a=align(points),b=align(rotated);
  const ref=solve([a]),sample=solve([b]);
  assert.equal(sample.length,grid.cols*grid.rows*3);
  assert.ok(sample.every((v,i)=>Math.abs(ref[i]-v)<=1));
  assert.ok(apertures([b]).every(x=>Math.abs(x)<.001));
  assert.throws(()=>align([]));
  assert.throws(()=>align(points.map(()=>[0,0,0])));
  assert.throws(()=>solve([]));
  assert.throws(()=>solve([a,b,a,b]));
});

test('jaw and eye landmarks affect the face, not the back of the head or the hands',()=>{
  const adjusted=points.map(([x,y,z])=>[500+(x-500)*(y>477?1.12:1),y,z]);
  const field=solve([align(adjusted)]);
  const atCheek=displacement(field,.047,1.537,-.112);
  assert.ok(atCheek[0]>.001);
  assert.deepEqual(displacement(field,0,1.537,.045),[0,0,0]);
  assert.deepEqual(displacement(field,.31,1.3,-.22),[0,0,0]);
});

test('three slots restore without the input image and malformed slots do not poison the rest',()=>{
  const raw=localRider.scan;
  const bank=readLibrary({scans:[raw,{...raw,field:'bad'},raw,raw],team:[2,1]});
  assert.equal(bank.scans.length,3);
  assert.equal(bank.scans[1],null);
  assert.deepEqual(bank.team,[2,null]);
  assert.deepEqual(packScan(bank.scans[0]),raw);
  assert.deepEqual(readLibrary({scans:[{field:raw.field,skin:'https://example.org/image'}]}).scans,[null,null,null]);
  assert.equal(sanitizeLook({face:guestFace}).face,personalLook.face);
});

test('a guest is shared only by their chosen avatars with separate pose weights',t=>{
  const original=guest(),bank=readLibrary({scans:[localRider.scan],team:[0,null]});
  const people=[];
  t.after(()=>{for(const p of people)p.dispose();previewScan(original);release(bank.scans[0]);});
  previewScan(bank);
  const profile={...defaultLook,face:guestFace};
  for(const role of ['player','rider','guard','clerk','civilian'])people.push(createCharacter({role,profile}));
  const skin=(i,role)=>people[i].group.getObjectByName(role+'-skin');
  const a=skin(0,'player'),b=skin(1,'rider');
  assert.equal(a.geometry,b.geometry);
  assert.notEqual(a.morphTargetInfluences,b.morphTargetInfluences);
  for(let i=2;i<people.length;i++)assert.notEqual(people[i].group.userData.portrait.face,guestFace);
  const blink=a.morphTargetDictionary.blink;
  const old=b.morphTargetInfluences[blink];
  people[0].update(.77,{motion:'talk'});
  assert.equal(b.morphTargetInfluences[blink],old);
  assert.ok(a.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(a.geometry.morphAttributes.position.every(m=>m.array.every(Number.isFinite)));
});
