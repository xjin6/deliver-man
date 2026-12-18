// The creator's fitted character is a built-in part of the one edition.
// No reference photograph, file path or external image is needed to render it.
import pack from './rider.json' with {type:'json'};
export const localRider=pack;
export const personalFace = 24;
export const guestFace=25;
export const faceCount=3;
export const isImported=face=>Number.isInteger(face)&&face>=guestFace&&face<guestFace+faceCount;
export const personalHair = 8;
export const cardigan = 12;
export const hasPersonalFace=(role,profile)=>(role==='player'&&profile?.face===personalFace)||
  ((role==='player'||role==='rider')&&isImported(profile?.face));
