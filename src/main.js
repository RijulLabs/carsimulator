import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const mount = document.querySelector('#world');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c6dc);
scene.fog = new THREE.FogExp2(0xa9c6dc, 0.0022);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 1400);
camera.position.set(112, 105, 142);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
mount.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdceeff, 0x52604b, 2.0));
const sun = new THREE.DirectionalLight(0xfff0d7, 3.1);
sun.position.set(-100, 180, 75);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left = -190; sun.shadow.camera.right = 190;
sun.shadow.camera.top = 190; sun.shadow.camera.bottom = -190;
sun.shadow.bias = -0.00018;
scene.add(sun);

const mats = {
 grass:new THREE.MeshStandardMaterial({color:0x66865a,roughness:1}),
 road:new THREE.MeshStandardMaterial({color:0x292f35,roughness:0.96}),
 sidewalk:new THREE.MeshStandardMaterial({color:0xaaa9a0,roughness:1}),
 line:new THREE.MeshStandardMaterial({color:0xe8e4d5,roughness:1}),
 darkLine:new THREE.MeshStandardMaterial({color:0xb8b6a9,roughness:1}),
 glass:new THREE.MeshStandardMaterial({color:0x7fa5b6,metalness:0.25,roughness:0.28}),
 trunk:new THREE.MeshStandardMaterial({color:0x604532,roughness:1}),
 leaf:[0x426b48,0x527b4b,0x6d8950,0x3f6249].map(c=>new THREE.MeshStandardMaterial({color:c,roughness:1}))
};
const boxGeo = new THREE.BoxGeometry(1,1,1);
const cylinderGeo = new THREE.CylinderGeometry(1,1,1,9);
const sphereGeo = new THREE.SphereGeometry(1,10,8);
function box(parent, x,y,z,w,h,d,material,cast=false){
 const m=new THREE.Mesh(boxGeo,material);m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;
}
function seeded(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;}}
const rand=seeded(92173);

// Ground and a connected city street grid.
box(scene,0,-1.1,0,620,1,620,mats.grass);
const roadWidth=18, block=62, span=310;
for(let p=-span;p<=span;p+=block){
 box(scene,p,0,0,roadWidth,.18,620,mats.road);
 box(scene,0,0,p,620,.18,roadWidth,mats.road);
 // sidewalks on both sides of each road
 for(const s of [-1,1]){
  box(scene,p+s*11.1,.12,0,4,.24,620,mats.sidewalk);
  box(scene,0,.12,p+s*11.1,620,.24,4,mats.sidewalk);
 }
 // broken centre lane markings
 for(let t=-300;t<300;t+=13){
  box(scene,p,.12,t,0.22,.035,6,mats.line);
  box(scene,t,.12,p,6,.035,0.22,mats.line);
 }
}

// Building blocks: varied heights, silhouettes, facades and rooftop details.
const buildingColors=[0xb7b1a5,0xc8c1b2,0x9daeb2,0xb9a28d,0x8d9a9c,0xd0c9bb,0x9a9990];
const windowMats=[0x668797,0x7899a6,0x536f7d].map(c=>new THREE.MeshStandardMaterial({color:c,metalness:.22,roughness:.32}));
const roofMat=new THREE.MeshStandardMaterial({color:0x555b5c,roughness:.95});
let buildingIndex=0;
for(let gx=-4;gx<=4;gx++) for(let gz=-4;gz<=4;gz++){
 if(Math.abs(gx)>4||Math.abs(gz)>4)continue;
 const cx=gx*block,cz=gz*block;
 // green courtyards and landscaped pockets in selected blocks
 const park=(Math.abs(gx*7+gz*3)%8===0);
 if(park){
  box(scene,cx,0.18,cz,39,.25,39,new THREE.MeshStandardMaterial({color:0x789568}));
  continue;
 }
 const count=3+Math.floor(rand()*4);
 for(let n=0;n<count;n++){
  const w=10+rand()*10,d=10+rand()*10;
  const x=cx+(rand()-.5)*35,z=cz+(rand()-.5)*35;
  const floors=2+Math.floor(Math.pow(rand(),1.7)*13);
  const h=floors*(2.8+rand()*.35);
  const base=buildingColors[Math.floor(rand()*buildingColors.length)];
  const wall=new THREE.MeshStandardMaterial({color:base,roughness:.88});
  box(scene,x,h/2+.35,z,w,h,d,wall,true);
  // Flat roof and small rooftop plant/equipment
  box(scene,x,h+.43,z,w+.15,.42,d+.15,roofMat);
  if(rand()>.35)box(scene,x+(rand()-.5)*w*.45,h+1.1,z+(rand()-.5)*d*.4,2.2,1.1,2.2,roofMat);
  // Repeated window bands on each visible face
  const winMat=windowMats[Math.floor(rand()*windowMats.length)];
  const rows=Math.max(1,Math.floor(h/3.2));
  const cols=Math.max(2,Math.floor(w/2.8));
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
   const wy=1.5+r*3.0;
   const wx=x-w/2+(c+.5)*w/cols;
   box(scene,wx,wy,z+d/2+.012,.95,1.25,.045,winMat);
   box(scene,wx,wy,z-d/2-.012,.95,1.25,.045,winMat);
  }
  const sideRows=Math.max(2,Math.floor(d/2.8));
  for(let r=0;r<rows;r++)for(let c=0;c<sideRows;c++){
   const wz=z-d/2+(c+.5)*d/sideRows,wy=1.5+r*3;
   box(scene,x+w/2+.012,wy,wz,.045,1.25,.95,winMat);
   box(scene,x-w/2-.012,wy,wz,.045,1.25,.95,winMat);
  }
  buildingIndex++;
 }
}

// Trees, bushes and street furniture along pavements and in green spaces.
function tree(x,z,scale=1){
 const group=new THREE.Group();group.position.set(x,0,z);group.scale.setScalar(scale);scene.add(group);
 const trunk=new THREE.Mesh(cylinderGeo,mats.trunk);trunk.position.y=2;trunk.scale.set(.38,4,.38);trunk.castShadow=true;group.add(trunk);
 const crown=new THREE.Mesh(sphereGeo,mats.leaf[Math.floor(rand()*mats.leaf.length)]);
 crown.position.y=5.1;crown.scale.set(2.1,2.6,2.0);crown.castShadow=true;group.add(crown);
}
function streetLamp(x,z,alongX=false){
 const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 const pole=new THREE.Mesh(cylinderGeo,new THREE.MeshStandardMaterial({color:0x343b3e,metalness:.65,roughness:.4}));
 pole.position.y=3.2;pole.scale.set(.09,6.4,.09);g.add(pole);
 const arm=box(g,alongX?-.65:0,6.25,alongX?0:-.65,alongX?1.4:.09,.09,alongX?.09:1.4,new THREE.MeshStandardMaterial({color:0x343b3e,metalness:.6}));
 const lamp=new THREE.Mesh(sphereGeo,new THREE.MeshStandardMaterial({color:0xffedc2,emissive:0xffd98b,emissiveIntensity:.35}));
 lamp.position.set(alongX?-1.2:0,6.1,alongX?0:-1.2);lamp.scale.set(.28,.13,.28);g.add(lamp);
}
for(let p=-span+20;p<=span-20;p+=27){
 for(let q=-span+20;q<=span-20;q+=block){
  if(rand()>.28)tree(p+(rand()-.5)*4,q+(rand()-.5)*5,.8+rand()*.45);
  if(rand()>.32)tree(q+(rand()-.5)*5,p+(rand()-.5)*4,.8+rand()*.4);
 }
}
for(let p=-span+30;p<=span-30;p+=block){
 for(let s of [-1,1]){
  streetLamp(p+s*14, p+8,true);
  streetLamp(p+8,p+s*14,false);
 }
}

// A few distant low hills give the skyline a natural horizon.
const hillMat=new THREE.MeshStandardMaterial({color:0x718c78,roughness:1});
for(let i=0;i<18;i++){
 const a=i/18*Math.PI*2,r=390+rand()*30;
 const hill=new THREE.Mesh(sphereGeo,hillMat);
 hill.position.set(Math.cos(a)*r,-8,Math.sin(a)*r);
 hill.scale.set(55+rand()*45,22+rand()*28,70+rand()*35);
 scene.add(hill);
}

// Slow, subtle camera drift keeps the environment alive without adding UI or gameplay systems.
const clock=new THREE.Clock();
function animate(){
 requestAnimationFrame(animate);
 const t=clock.getElapsedTime();
 camera.position.x=112+Math.sin(t*.035)*5;
 camera.position.z=142+Math.cos(t*.035)*5;
 camera.lookAt(0,5,0);
 renderer.render(scene,camera);
}
animate();
addEventListener('resize',()=>{
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 renderer.setSize(innerWidth,innerHeight);
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
});
