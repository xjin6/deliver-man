import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

const { smoothstep: ease, lerp, clamp } = MathUtils;
const unit = n => Number.isFinite(n) ? clamp(n,0,1) : 0;
const pulse = (t,a,b,c,d) => ease(t,a,b)*(1-ease(t,c,d));
export const PUNCH_CONTACT = .43;

// A local layer over the existing gait. A clip is sampled at the game clock's
// phase so recovering a dropped render frame cannot move a contact in time.
// The simulation is the sole owner of the character's world transform.
export function createFightMotion(rig) {
  const {group,bones,joints,byName,limbs,leadingHand,skin,eyes,lashes,
    localRotations,worldPositions,applyRotation,local,world,solve}=rig;
  const root=byName.get('root'), waist=byName.get('spine03'), chest=byName.get('spine01');
  const head=byName.get('head'),neck=byName.get('neck01'),jaw=byName.get('jaw');
  const stature=joints[head].y/1.574;
  const basePosition=new Vector3(), worldFoot=new Vector3();
  const previous=bones.map(()=>new Quaternion());
  const basis=new Matrix4(), length=new Vector3(), radial=new Vector3(), normal=new Vector3();
  const exp=skin.morphTargetDictionary,weights=skin.morphTargetInfluences;
  // Thumb joints oppose the other digits. Solve each phalanx in the
  // avatar's own palm basis rather than curling it around the finger axis.
  const thumbs=limbs.map(({hand,fingers,side})=>{
    const [a,b,c]=fingers[0];
    normal.crossVectors(hand.radial,hand.along).multiplyScalar(side);
    const axis=(u,v,w)=>new Vector3().copy(hand.radial).multiplyScalar(u)
      .addScaledVector(hand.along,v).addScaledVector(normal,w).normalize();
    const align=(start,end,toward)=>new Quaternion().setFromUnitVectors(
      new Vector3().subVectors(joints[end],joints[start]).normalize(),toward);
    const first=align(a,b,axis(.18,.73,.67));
    const second=align(b,c,axis(-.75,.47,.44));
    return [first,first.clone().invert().multiply(second),
      new Quaternion().setFromAxisAngle(hand.radial,-side*.28)];
  });
  const relaxed=new Quaternion();
  let strength=0,block=0;

  function blend(i,amount) {
    localRotations[i].copy(bones[i].quaternion).slerp(previous[i],1-amount);
    applyRotation(i);
  }
  function pose(i,amount,x,y,z) {
    local(i,x,y,z);
    blend(i,amount);
  }
  function floorY(x,z,floorAt) {
    if (!floorAt) return 0;
    worldFoot.set(x,0,z).applyMatrix4(group.matrixWorld);
    const y=floorAt(worldFoot.x,worldFoot.z);
    return Number.isFinite(y) ? clamp((y-group.matrixWorld.elements[13])/group.scale.y,-.18,.18) : 0;
  }

  function apply(time,dt,fight,walk,floorAt) {
    const action=fight?.action, p=unit(fight?.phase);
    const side=fight?.side<0?-1:1;
    const active=fight?unit(fight.weight??1):0;
    const reset=!(dt>=0 && dt<=.30);
    // Preserve the anticipation when the first pose comes from a walk.
    // A newly visible actor can also join an already running motion.
    const snap=reset || (strength===0 && (p>.16 || !dt));
    const rate=snap?1:1-Math.exp(-dt*28);
    strength=lerp(strength,active,rate);
    block=lerp(block,action==='guard'?1:0,snap?1:1-Math.exp(-dt*21));
    if (strength<.001) {strength=0;return;}
    for (let i=0;i<bones.length;i++) previous[i].copy(bones[i].quaternion);
    basePosition.copy(bones[root].position);

    const swing=action==='punch', fall=action==='down';
    const wind=swing?pulse(p,0,.145,.145,.32):0;
    const reach=swing?pulse(p,.145,PUNCH_CONTACT,.46,.91):0;
    const turn=swing?pulse(p,.086,.379,.418,.88)-wind*.28:0;
    const follow=swing?pulse(p,.23,.48,.5,.93):0;
    const recoil=action==='hit'?pulse(p,0,.17,.24,.87):fall?pulse(p,0,.066,.079,.245):0;
    const stagger=action==='hit'?pulse(p,.054,.26,.32,1):fall?pulse(p,0,.15,.22,.32):0;
    const fold=fall?pulse(p,.046,.239,.75,.98):0;
    const recline=fall?pulse(p,.16,.32,.648,.805):0;
    const sitting=fold*(1-recline);
    const rise=fall?pulse(p,.71,.805,.827,.955):0;
    const brace=fall?pulse(p,.121,.226,.785,.894):0;
    const rebound=fall?pulse(p,.293,.333,.334,.38):0;
    const settle=fall?pulse(p,.238,.267,.282,.316):0;
    const idle=1-Math.max(turn,block,fold,stagger);
    const breathe=Math.sin(4.17*time+leadingHand)*idle;
    const shift=Math.sin(2.84*time+leadingHand)*idle;
    // A planted animation foot and the pelvis must retain the same blend.
    // Moving just the hips would drag the stance shoe several centimetres.
    const hips=strength*(1-walk*(1-fold));
    const dip=.062+.021*block+.034*wind+.032*stagger+.006*breathe;
    const bias=side*(-.043*turn+.038*wind+.048*stagger+.061*sitting)+.023*shift;
    const load=-.02-.077*follow+.032*wind+.071*stagger;
    const y=lerp(joints[root].y-dip*stature,.207-(rig.pouch?.082:.095)*recline+.025*rebound+.014*settle,fold);
    bones[root].position.set(bias,y,lerp(joints[root].z+load*stature,.171-.199*recline,fold))
      .lerp(basePosition,1-hips);
    const twist=side*(.69*turn-.28*stagger);
    const lean=-.144-.158*follow-.079*block+.337*recoil;
    const rolling=side*(.054*recoil-.065*turn+.067*rise);
    pose(root,hips,.06*stagger+.33*sitting+1.50*recline,.32*twist-.076*leadingHand*(1-fold),rolling*.4);
    pose(waist,strength,.52*lean-.285*sitting-.34*rise+.259*recline,.27*twist,rolling*.41+.012*shift);
    // Leave room for the tied hair at the back of the neck on the way down.
    pose(chest,strength,.48*lean-.18*sitting-.25*rise+(rig.ponytail?-.085:.108)*recline,.41*twist,.52*rolling);
    const glance=rig.ponytail ? 1.12 : .26;
    pose(neck,strength,.056+.144*recoil-.104*recline+.22*rise,-.35*twist+.08*side*recoil+.33*glance*recline*side,-rolling*.34);
    pose(head,strength,.037+.179*recoil+.09*follow-(rig.ponytail?.025:.24)*recline+.19*rise,
      -.58*twist+.249*recoil*side+.67*glance*recline*side+.022*breathe,.114*side*recoil);
    pose(jaw,strength,-.033*reach-.078*recoil,0,0);

    for (const limb of limbs) {
      const {side:s,leg,arm,hand,fromRest,fingers,spread}=limb;
      const lead=s===leadingHand?1:-1;
      const striking=side===s;
      const extension=striking?reach:0, withdrawing=striking?wind:reach*.6;
      const recovering=rise*(striking?1:.3);
      const flex=leg.lenA+leg.lenB;
      // During the fall one foot folds in sooner than the other, with the
      // ankle rolling onto the heel as the body tips onto its back.
      const ankleX=s*stature*(.19+.03*fold+.052*side*s*recline);
      const ankleZ=lerp(-lead*.164*stature+.059*stagger*(1-lead),
        -flex*(.264+.111*lead+.57*recline)+.082*recovering,fold);
      const footPitch=1.27*recline+.34*sitting-.18*reach*(lead<0?1:0)*(1-fold);
      const floor=floorY(ankleX,ankleZ,floorAt);
      const support=Math.max(.074,joints[leg.c].y*Math.cos(footPitch)+
        Math.max(.06*Math.sin(footPitch),-.183*Math.sin(footPitch)));
      const ankleY=floor+support+.007+.042*stagger*(lead<0?1:0);
      solve(leg,ankleX,ankleY,ankleZ,s*(.20+.04*fold),fold,-1+.98*fold);
      world(leg.c,footPitch,-s*(.10+.128*sitting),s*.12*recline);
      for (const i of [leg.a,leg.b,leg.c]) blend(i,hips);

      const rib=worldPositions[chest];
      const shoulder=joints[arm.a].y-joints[chest].y;
      const handX=lerp(.169+.016*lead-.071*block+.039*withdrawing,.03,extension);
      const handY=lerp(shoulder-.072+.018*lead+.16*block+.01*breathe,shoulder+.131,extension);
      const handZ=lerp(-.292-.035*lead+.033*block+.075*withdrawing,-.88,extension);
      const tx=lerp(rib.x+s*stature*handX,s*(.353+.052*recline),brace);
      const ty=lerp(rib.y+handY,.072+.019*recline+.055*recovering,brace);
      const tz=lerp(rib.z+stature*handZ,.327-.218*recline-.12*recovering,brace);
      solve(arm,tx,ty,tz,s*(.43+.17*follow+.59*brace),-.96+.74*brace,.115+.55*brace);
      // Construct the palm in character space, independently of elbow roll.
      // The hand rig has a different thumb axis on each side.
      length.set(-s*(.081+.093*block-.21*brace),.81-.65*extension-.92*brace,-.49-.51*extension-.51*brace).normalize();
      radial.set(-s*(.18+.81*(extension+brace)),.34-.28*extension,.68-.67*(extension+brace));
      radial.addScaledVector(length,-radial.dot(length)).normalize();
      normal.crossVectors(radial,length);
      localRotations[arm.c].setFromRotationMatrix(basis.makeBasis(radial,length,normal)).multiply(fromRest);
      applyRotation(arm.c,true);
      for (const i of [arm.a,arm.b,arm.c]) blend(i,strength);
      const grip=1-.75*brace-.21*recoil;
      fingers.forEach((digits,i)=>{
        const curl=(1.24+.042*i)*grip;
        digits.forEach((id,k)=>{
          const q=bones[id].quaternion;
          if (!i) q.slerpQuaternions(relaxed,thumbs[s<0?0:1][k],grip);
          else {
            q.setFromAxisAngle(hand.radial,s*curl*(k===0?.76:k===1?1.12:.82));
            if (!k) q.multiply(spread[i]);
          }
          q.slerp(previous[id],1-strength);
        });
      });
    }
    const blink=weights[exp.blink];
    weights[exp.blink]=lerp(blink,Math.max(blink,.15+.24*block+.71*recoil+.72*recline),strength);
    lashes.morphTargetInfluences[0]=weights[exp.blink];
    weights[exp.smile]*=1-strength;
    weights[exp.tense]=lerp(weights[exp.tense],.33+.29*reach+.49*recoil+.15*block,strength);
    weights[exp.speech]=lerp(weights[exp.speech],.11*reach+.31*recoil,strength);
    eyes.morphTargetInfluences[0]*=1-.91*strength;
  }
  return { apply,get active(){return strength>.001;} };
}
