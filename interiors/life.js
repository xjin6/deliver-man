import * as T from 'three';

const brass=0xbd9456, red=0x9e3121, pine=0x214d46, walnut=0x654127;
const ink=0x263531, paper=0xffedc9, tau=Math.PI*2;
const towards=[Math.PI/2,0,0];

// Small moving details live outside the fitted furniture batches. Positions
// are local to this floor, and every clock follows the city's shift time.
export function roomLife({scene,plan,place,art,english}) {
  const {frame,box:b,cylinder:c,ball,sign}=art;
  const text=(cn,en)=>english?en:cn;
  const shop=plan.area==='shop', flat=plan.area==='flat', office=plan.variant===3;
  const root=new T.Group();
  root.name='room-life';
  scene.add(root);
  const updates=[], resources=new Set();
  const keep=item=>{resources.add(item);return item;};
  const movingMetal=keep(new T.MeshStandardMaterial({roughness:.47,metalness:.28}));
  const part=new T.Object3D();
  function machinery(name,x,y,z,yaw,count,shape) {
    const mesh=keep(new T.InstancedMesh(keep(shape),movingMetal,count));
    mesh.name=name;
    mesh.position.set(x,y,z);
    mesh.rotation.y=yaw;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  }
  function move(mesh,index,angle,r,z,w,h,d) {
    part.position.set(-Math.sin(angle)*r,Math.cos(angle)*r,z);
    part.rotation.set(0,0,angle);
    part.scale.set(w,h,d);
    part.updateMatrix();
    mesh.setMatrixAt(index,part.matrix);
  }
  function clock(x,y,z) {
    c(walnut,x,y,z,.68,.085,'paint',towards);
    c(brass,x,y,z+.046,.637,.018,'metal',towards);
    c(paper,x,y,z+.059,.615,.013,'paint',towards);
    for(let i=0;i<60;i++) {
      const a=tau*i/60;
      b(i%15?ink:red,x-Math.sin(a)*.269,y+Math.cos(a)*.269,z+.068,
        i%5?.004:.014,i%5?.012:.052,.005,'paint',[0,0,a]);
    }
    c(brass,x,y,z+.108,.046,.028,'metal',towards);
    const hands=machinery('shift-clock',x,y,z+.079,0,3,new T.BoxGeometry());
    [ink,ink,red].forEach((color,i)=>hands.setColorAt(i,new T.Color(color)));
    updates.push(t=>{
      const minute=17*60+42+t/6;
      move(hands,0,-tau*minute/720,.076,0,.027,.18,.008);
      move(hands,1,-tau*minute/60,.111,.009,.019,.26,.006);
      move(hands,2,-tau*minute,.085,.016,.008,.352,.004);
      hands.instanceMatrix.needsUpdate=true;
    });
  }
  function fan(x,y,z,yaw) {
    frame(x,y,z,yaw,()=>{
      b(pine,0,-.08,0,.26,.42,.085);
      c(ink,0,0,.124,.158,.255,'metal',towards);
      for(let j=0;j<32;j++) {
        const a=tau*j/32;
        b(0x73786c,-Math.sin(a)*.16,Math.cos(a)*.16,.327,.005,.303,.008,'metal',[0,0,a]);
        b(pine,-Math.sin(a)*.314,Math.cos(a)*.314,.269,.063,.014,.123,'paint',[0,0,a]);
      }
      c(0x577365,0,0,.33,.144,.05,'metal',towards);
      c(brass,0,0,.362,.104,.019,'metal',towards);
      c(paper,0,0,.376,.061,.012,'paint',towards);
      c(walnut,.065,-.583,.096,.004,.596);
      ball(0xf1d597,.065,-.892,.096,.034,.05,.034);
    });
    const hub=machinery('wall-fan',x+.276*Math.sin(yaw),y,z+.276*Math.cos(yaw),
      yaw,3,new T.SphereGeometry(.5,15,8));
    for(let k=0;k<3;k++)hub.setColorAt(k,new T.Color(0x487669));
    updates.push(t=>{
      for(let k=0;k<3;k++)move(hub,k,t*8.6+tau*k/3,.157,0,.127,.272,.029);
      hub.instanceMatrix.needsUpdate=true;
    });
  }
  function steam(sources) {
    // A single draw for all rising plumes. The feathered density falls
    // off as the vapour expands above the pot and drifts toward the fan.
    const count=sources.length*9;
    const geometry=keep(new T.BufferGeometry());
    const xyz=new T.Float32BufferAttribute(new Float32Array(count*3),3);
    const age=new T.Float32BufferAttribute(new Float32Array(count),1);
    geometry.setAttribute('position',xyz);geometry.setAttribute('age',age);
    const material=keep(new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:`
        attribute float age; varying float life;
        void main() {
          life=age;
          vec4 view=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*view;
          gl_PointSize=clamp((58.+145.*age)/max(.3,-view.z),3.,176.);
        }`,
      fragmentShader:`
        varying float life;
        void main() {
          float d=distance(gl_PointCoord,vec2(.5));
          float density=(1.-smoothstep(.0,.49,d))*sin(3.14159*life);
          gl_FragColor=vec4(1.,.96,.89,.109*density);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    const vapour=new T.Points(geometry,material);
    vapour.name='noodle-steam';vapour.frustumCulled=false;
    vapour.layers.set(3);root.add(vapour);
    updates.push(t=>{
      for(let i=0;i<count;i++) {
        const [x,y,z]=sources[i%sources.length], u=(i*.618+t*(.52+.038*(i%6)))%1;
        const a=i*2.4+t*2.7;
        xyz.setXYZ(i,x+Math.sin(a)*(.036+.045*u)+.102*u*u,y+.48*u,z+.059*Math.cos(a));
        age.setX(i,u);
      }
      xyz.needsUpdate=age.needsUpdate=true;
    });
  }
  function noticeBoard(x,z,yaw,home) {
    frame(x,1.98,z,yaw,()=>{
      b(walnut,0,0,0,2.57,1.36,.058);
      b(0xb48c5d,0,0,.034,2.48,1.27,.019);
      sign(0,.44,.056,2.32,.24,[home?text('街坊邻里  ·  暖心服务','NEIGHBORHOOD SERVICES'):text('物业服务  ·  便民信息','RESIDENT INFORMATION')],{bg:'#295348'});
      const headings=[text('周末义诊','Health clinic'),text('旧物交换','Book swap'),text('邻里茶会','Tea club')];
      const details=[text('社区活动室','Community room'),text('一楼大厅','Main lobby'),text('中心花园','Garden')];
      for (let i=0;i<3;i++) {
        const px=(i-1)*.77;
        b(i===1?0xd0e0cd:paper,px,-.149,.053,.682,.765,.015,'paint',[0,0,.034*(i-1)]);
        sign(px,-.14,.069,.597,.58,[headings[i],['08:30','10:00','15:30'][i],details[i]],
          {ink:'#583729',bg:i===1?'#ceddca':'#f7ebcd',border:false});
        ball(i===1?pine:red,px,.186,.072,.038,.038,.032);
      }
    });
  }
  function tassel(x,z) {
    c(brass,x,3.197,z,.007,.709);
    ball(0x982313,x,2.64,z,.347,.443,.347);
    for(let k=-7;k<=7;k++){
      const d=Math.sqrt(1-(k/8)**2)*.354;
      c(k%3===0?0xb62b14:0xc53516,x,2.64+k*.027,z,d,.022);
    }
    for(const side of [-1,1]) {
      c(walnut,x,2.64+side*.215,z,.144,.052);
      c(brass,x,2.64+side*.207,z,.166,.014,'metal');
    }
    ball(0xe9b356,x,2.378,z,.047,.065,.047);
    for(let i=-3;i<=3;i++) c(0xb12116,x+i*.005,2.273,z,.008,.158,'paint',[0,0,i*.034]);
  }
  function bamboo() {
    frame(5.194,1.98,-1.016,-Math.PI/2,()=>{
      b(walnut,0,0,0,1.30,1.256,.058);
      b(paper,0,0,.036,1.227,1.184,.018);
      c(0xbd462d,.278,.266,.053,.275,.012,'paint',towards);
      for(let i=-1;i<=1;i++) {
        const lean=.16+i*.194, shade=[0x7a875d,0x344f3e,0x53745a][i+1];
        for(let j=0;j<5;j++) {
          const y=-.443+j*.201, x=i*.102-.116+(y+.47)*lean;
          b(shade,x,y,.064,.024,.196,.006,'paint',[0,0,-lean]);
          if(j===0)continue;
          const side=(i+j)%2?1:-1;
          b(shade,x+side*.059,y+.005,.065,.146,.007,.006,'paint',[0,0,.45*side]);
          for(let k=0;k<3;k++)ball(shade,x+side*(.116+k*.048),y+.052-.022*k,.072,.038,.165,.008,
            'paint',[0,0,side*(k*.58-.66)]);
        }
      }
      b(red,.472,-.437,.055,.076,.124,.012);
    });
  }
  if(shop) {
    fan(-5.19,2.53,-2.44,Math.PI/2);
    clock(4.698,2.852,-5.631);
    for (const side of [-1,1]) {
      tassel(side*1.889,-2.46);
      frame(side*5.197,0,-.883,-side*Math.PI/2,()=>{
        sign(0,1.89,.011,1.52,.90,[text('小店心意','ON THE HOUSE'),
          plan.variant===1?text('热汤免费续','Free broth refills'):plan.variant===2?
            text('热茶免费续','Free tea refills'):text('面包可加热','Warming available')],
          {bg:'#f4e3bc',ink:'#903d24'});
      });
    }
    if(plan.variant===1) steam([
      ...Array.from({length:7},(_,i)=>[-2.25+i*.737,1.434,-5.18]),
      ...Array.from({length:3},(_,i)=>[-1.85+i*.54,1.249,-2.42]),
    ]);
    // Stacks of soup spoons or saucers on the unoccupied register shelf.
    for(let i=0;i<5;i++)c(paper,.94,1.078+i*.024,-2.42,.203,.033,'china',[],true);
    c(pine,.644,1.158,-2.41,.102,.18,'china');
    for(let i=-4;i<=4;i++)c(0xb77e43,.644+i*.009,1.263,-2.41,.007,.278,'paint',[.05,0,-i*.035]);
  } else if(flat) {
    clock(-3.061,2.278,-5.627);
    fan(5.193,2.574,-2.41,-Math.PI/2);
    bamboo();
    // The lamp occupies the recess immediately behind the sofa back.
    const x=5.105,z=-1.05;
    c(walnut,x,.043,z,.177,.08);
    c(brass,x,.811,z,.029,1.569,'metal');
    b(brass,x-.138,1.58,z,.304,.028,.028,'metal');
    c(0xf9cd89,x-.282,1.62,z,.479,.413,'paint',[Math.PI,0,0],true);
    c(0xffdda8,x-.282,1.413,z,.446,.024,'light');
    const lamp=new T.PointLight(0xffad59,1.2,2.46,1.62);
    lamp.position.set(x-.32,1.33,z);root.add(lamp);
    updates.push((t,night)=>{lamp.intensity=night?3.68:1.12;});
    frame(-3.22,0,1.189,Math.PI,()=>{
      sign(0,1.95,.021,.76,.897,[text('十 二 月','DECEMBER'),'17',text('冬  ·  宜团圆','Gather together')],
        {bg:'#f7e5bd',ink:'#9c291a'});
      b(red,0,2.383,.034,.78,.052,.039);
    });
    // Dog-eared magazines on the tea table.
    for(let i=0;i<3;i++) {
      b([pine,paper,0xb95030][i],2.86,.501+i*.026,-2.436,.291,.025,.331,'paint',[0,.18*i,0]);
    }
    if(!office)tassel(1.31,1.065);
  } else {
    fan(5.191,2.45,-2.047,-Math.PI/2);
    clock(-2.908,1.948,-5.642);
    noticeBoard(5.192,.54,-Math.PI/2,!office);
    for (const side of [-1,1])if(!office)tassel(side*1.728,-4.814);
    // Sign-in booklet, spine and pen at the free end of the reception desk.
    b(0x394842,-4.04,1.179,-3.44,.344,.031,.263);
    b(paper,-4.04,1.198,-3.44,.324,.015,.249);
    for(let i=-2;i<=2;i++) b(0xb09f81,-4.04,1.207,-3.44+i*.039,.286,.002,.004);
    c(pine,-4.096,1.216,-3.45,.014,.19,'paint',[1.57,.33,0]);
    sign(-4.41,1.89,-5.636,1.077,.72,[place.name,text('来访请登记','Please sign in')],
      {bg:'#33453b',ink:'#ffdfab'});
  }
  art.finish();
  function update(time,dt,night) {
    for(const fn of updates) fn(time,night);
  }
  update(0,0,false);
  return { update,dispose(){
    root.removeFromParent();
    for(const obj of resources)obj.dispose();
    resources.clear();updates.length=0;
  }};
}
