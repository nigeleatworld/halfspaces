// Only captured views are included here. The full model and unit list stay private.
const path=name=>'/assets/unit3d/'+name+'.webp';
const preload=new Map();
function load(name){
  if(!preload.has(name)){
    if(preload.size>=10)preload.delete(preload.keys().next().value);
    const img=new Image();
    img.onerror=()=>{if(preload.get(name)===img)preload.delete(name)};
    img.src=path(name);
    preload.set(name,img);
  }
  return preload.get(name);
}

const descriptions={
  whole:['4 bedrooms + study','Furnished four-bedroom apartment with a study, seen from above'],
  living:['Living room','Living room with a sofa facing the television and a balcony beyond'],
  master:['Main bedroom','Furnished main bedroom'],
  'level-2':['Balcony','At level 2, trees and the pool deck are close to the balcony'],
  'level-8':['Balcony','From level 8, the long pool is visible between the blocks']
};
const pitch={living:-.15,master:-.192,'level-2':-.31,'level-8':-.31};
let library;
function panorama(T,canvas,stage){
  const options={antialias:true,alpha:true};
  const context=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
  if(!context)return null;
  const renderer=new T.WebGLRenderer({canvas,context,antialias:true});
  renderer.setPixelRatio(Math.min(2,Math.max(1.5,devicePixelRatio)));
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(70,1,.1,20);
  const geo=new T.SphereGeometry(5,96,48);
  geo.scale(-1,1,1);
  const material=new T.MeshBasicMaterial(), mesh=new T.Mesh(geo,material);
  mesh.rotation.y=-Math.PI/2;
  scene.add(mesh);
  let active;
  return (image,yaw,tilt)=>{
    if(active!==image){
      material.map?.dispose();
      material.map=new T.Texture(image);
      material.map.colorSpace=T.SRGBColorSpace;
      material.map.minFilter=T.LinearFilter;
      material.map.generateMipmaps=false;
      material.map.needsUpdate=material.needsUpdate=true;
      active=image;
    }
    const w=stage.clientWidth,h=stage.clientHeight;
    if(!w||!h)return;
    const size=renderer.getSize(new T.Vector2());
    if(size.x!==w||size.y!==h)renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.fov=camera.aspect<1.2?80:70;
    camera.rotation.set(tilt,-yaw,0,'YXZ');
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  };
}

function viewer(figure){
  const floors=figure.dataset.sample==='floors', stage=figure.querySelector('.u-stage');
  const nav=figure.querySelector('.u-nav'),hint=figure.querySelector('.u-hint');
  const choices=figure.querySelector('.u-choices'),label=figure.querySelector('.u-label');
  const canvas=stage.querySelector('canvas'),still=stage.querySelector('img');
  const modes=[...choices.children], circle=2*Math.PI;
  let mode=floors?'level-2':'whole', angle=0, drag=null, token=0, draw, image, frame=0;
  const currentFrame=()=>((Math.round(angle*48/circle)%48)+48)%48;
  function render(){
    if(mode==='whole'){
      const i=currentFrame();
      still.src=path('turn-'+i);
      for(const step of [-1,1,-2,2])load('turn-'+((i+48+step)%48));
    }else if(image&&draw){
      draw(image,angle,pitch[mode]);
      canvas.hidden=false;
    }
  }
  function requestDraw(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;render()});
  }
  async function show(name){
    const id=++token;
    if(!floors)angle=0;
    mode=figure.dataset.current=name;drag=null;image=null;
    const credit=figure.querySelector('.u-credit');
    if(credit)credit.hidden=name!=='level-8';
    canvas.hidden=true;
    still.src=path(name==='whole'?'turn-0':name);
    still.alt=descriptions[name][1];
    label.textContent=descriptions[name][0]+' · Level '+(name==='level-2'?2:8);
    for(const button of modes)button.setAttribute('aria-pressed',String(button.dataset.mode===name));
    nav.hidden=name!=='whole';
    hint.textContent=name==='whole'?'Drag to rotate':'Drag to look around';
    if(name==='whole')return;
    try{
      library??=import('./three-160.js');
      const pano=load(name+'-360');
      const [T]=await Promise.all([library,pano.decode()]);
      if(id!==token)return;
      draw??=panorama(T,canvas,stage);
      if(!draw)return; // Keep the selected still and hide rotation without WebGL.
      image=pano;
      render();
      nav.hidden=false;
    }catch{
      // When WebGL or the module is unavailable, the same camera stills
      // remain selectable, including both balcony levels.
      if(id===token){image=null;canvas.hidden=nav.hidden=true}
    }
  }
  function rotate(step){
    if(nav.hidden)return;
    angle+=step*(mode==='whole'?circle/48:Math.PI/12);
    requestDraw();
  }
  for(const button of modes)button.onclick=()=>show(button.dataset.mode);
  for(const button of nav.querySelectorAll('button'))button.onclick=()=>rotate(Number(button.dataset.step));
  stage.onpointerdown=e=>{
    if(nav.hidden||!e.isPrimary||e.target.closest('button')||e.button!==0)return;
    drag={x:e.clientX,angle};
    stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    angle=drag.angle+(drag.x-e.clientX)*(mode==='whole'?4.8:2.35)/stage.clientWidth;
    requestDraw();
  };
  stage.onpointercancel=stage.onpointerup=stage.onlostpointercapture=()=>{drag=null};
  stage.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;
    e.preventDefault();
    if(e.key==='Home'){angle=0;requestDraw()}
    else rotate(e.key==='ArrowLeft'?-1:1);
  };
  new ResizeObserver(()=>{if(image)requestDraw()}).observe(stage);
  choices.hidden=false;
  show(mode);
  if(floors){load('level-8');load('level-8-360')}
}
document.querySelectorAll('.u-view').forEach(viewer);
if(location.hash==='#contact'&&new URLSearchParams(location.search).get('from')==='unit3d'){
  const prompt=document.getElementById('prompt'),draft=document.getElementById('draft');
  if(prompt&&draft){
    prompt.textContent='Which document do you find yourself explaining to customers?';
    draft.placeholder='Hi Nigel, I usually walk customers through…';
  }
}
