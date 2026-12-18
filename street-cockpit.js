import * as T from 'three';

// Both mirrors sample opposite halves of one rear-facing camera. Exclude the
// local bike and HUD markers when rendering the view, including its mirrors.
export function createCockpit({renderer,scene,rider,markers}) {
  let bars=rider.group.getObjectByName('scooter-handlebars');
  const camera=new T.PerspectiveCamera(49,2.9,.17,100);
  camera.layers.enable(3);
  const rear=new T.WebGLRenderTarget(580,200,{type:T.HalfFloatType});
  const pieces=[];
  const mirror=new T.MeshBasicMaterial({map:rear.texture,color:0xd6e4ef});
  for (const side of [-1,1]) {
    const disk=new T.CircleGeometry(1,48);
    const uv=disk.attributes.uv;
    for(let i=0;i<uv.count;i++) uv.setX(i,(side>0?.57:1)-uv.getX(i)*.57);
    const surface=new T.Mesh(disk,mirror);
    surface.scale.set(.061,.036,.001);
    surface.position.set(side*.367,.20,-.010);
    surface.visible=false;
    bars.add(surface);
    const mount=bars.getObjectByName(side>0?'right-mirror':'left-mirror');
    pieces.push({mount,surface,side});
  }
  const canvas=document.createElement('canvas');
  canvas.width=384;canvas.height=212;
  const texture=new T.CanvasTexture(canvas);
  texture.anisotropy=4;texture.colorSpace=T.SRGBColorSpace;
  const speedometer=new T.Mesh(new T.PlaneGeometry(.104,.059),new T.MeshBasicMaterial({map:texture}));
  speedometer.position.set(0,.055,-.021);
  speedometer.rotation.x=-1.20;
  bars.add(speedometer);
  let lastDigits='',lastRefresh=-1,refreshes=0;
  function renderScreen(state){
    const speed=Math.round(3.6*Math.abs(state.speed)),remaining=Math.round(state.battery);
    const digits=speed+'/'+remaining;
    if (digits===lastDigits) return;
    lastDigits=digits;
    const g=canvas.getContext('2d');
    g.fillStyle='#0a1e20';g.fillRect(0,0,384,212);
    g.fillStyle='#ceffea';g.font='bold 133px monospace';g.fillText(String(speed).padStart(2,'0'),20,132);
    g.font='bold 38px sans-serif';g.fillText('km/h',214,124);
    g.fillStyle='#82cba2';g.fillRect(27,162,Math.round(2.30*remaining),15);
    g.font='bold 30px monospace';g.fillText(remaining+'%',272,181);
    texture.needsUpdate=true;
  }
  function update(state,enabled) {
    if (bars.parent?.parent!==rider.group) {
      bars=rider.group.getObjectByName('scooter-handlebars');
      bars.add(speedometer);
      for(const piece of pieces){
        bars.add(piece.surface);
        piece.mount=bars.getObjectByName(piece.side>0?'right-mirror':'left-mirror');
      }
      lastRefresh=-1;
    }
    for (const {mount,surface} of pieces) surface.visible=enabled && mount.visible;
    renderScreen(state);
    if(!enabled||!pieces.some(d=>d.surface.visible)) { lastRefresh=-1;return; }
    if (state.time>=lastRefresh && state.time-lastRefresh<1/12) return;
    lastRefresh=state.time;
    camera.position.copy(rider.group.position);
    camera.position.y+=1.37;
    camera.rotation.set(-.065,state.heading+Math.PI,0,'YXZ');
    const hidden=[rider.group,...markers], visible=hidden.map(n=>n.visible);
    const old=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate;
    try {
      hidden.forEach(n=>n.visible=false);
      renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(rear);
      renderer.render(scene,camera);
      refreshes++;
    } finally {
      renderer.setRenderTarget(old);
      renderer.shadowMap.autoUpdate=auto;
      hidden.forEach((n,i)=>n.visible=visible[i]);
    }
  }
  function dispose() {
    rear.dispose();mirror.dispose();
    speedometer.material.dispose();texture.dispose();
    for(const m of [speedometer,...pieces.map(p=>p.surface)]) {m.geometry.dispose();m.removeFromParent();}
  }
  return {update,dispose,get refreshes(){return refreshes;}};
}
