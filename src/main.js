import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';
import * as CANNON from 'https://cdn.jsdelivr.net/npm/cannon-es@0.20.0/dist/cannon-es.js';
import { EffectComposer } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/SSAOPass.js';
import { AfterimagePass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/AfterimagePass.js';
import { UnrealBloomPass } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/environments/RoomEnvironment.js';
import { Reflector } from 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/objects/Reflector.js';

const mount = document.querySelector('#world');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa9c6dc);
scene.fog = new THREE.FogExp2(0xa9c6dc, 0.0022);

const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 1400);
camera.position.set(112, 105, 142);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.info.autoReset=false;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.0));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
mount.appendChild(renderer.domElement);

// A studio-style environment gives clearcoat a real reflection source,
// so the lacquer layer reads as glossy paint instead of only a numeric setting.
const pmremGenerator = new THREE.PMREMGenerator(renderer);
const studioEnvironment = new RoomEnvironment();
scene.environment = pmremGenerator.fromScene(studioEnvironment,0.04).texture;
scene.environmentIntensity = 0.72;
studioEnvironment.dispose();

// Ray-marched volumetric fog volume. A low-cost 24-step shader creates
// depth variation and soft density pockets without external fog textures.
const volumetricFog = new THREE.Mesh(
 new THREE.SphereGeometry(1,32,24),
 new THREE.ShaderMaterial({
  uniforms:{
   uCameraLocal:{value:new THREE.Vector3()},
   uTime:{value:0},
   uDensity:{value:0.19},
   uFogColor:{value:new THREE.Color(0xb9c8cf)}
  },
  vertexShader:`varying vec3 vFogLocalPosition;
void main(){
 vFogLocalPosition=position;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}`,
  fragmentShader:`varying vec3 vFogLocalPosition;
uniform vec3 uCameraLocal;
uniform float uTime;
uniform float uDensity;
uniform vec3 uFogColor;
float fogHash(vec3 p){
 return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);
}
float fogNoise(vec3 p){
 vec3 i=floor(p),f=fract(p);
 f=f*f*(3.0-2.0*f);
 float a=fogHash(i),b=fogHash(i+vec3(1,0,0));
 float c=fogHash(i+vec3(0,1,0)),d=fogHash(i+vec3(1,1,0));
 float e=fogHash(i+vec3(0,0,1)),g=fogHash(i+vec3(1,0,1));
 float h=fogHash(i+vec3(0,1,1)),j=fogHash(i+vec3(1,1,1));
 return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),
            mix(mix(e,g,f.x),mix(h,j,f.x),f.y),f.z);
}
void main(){
 vec3 ray=normalize(vFogLocalPosition-uCameraLocal);
 float b=dot(uCameraLocal,ray);
 float c=dot(uCameraLocal,uCameraLocal)-1.0;
 float exitDistance=max(0.0,-b+sqrt(max(0.0,b*b-c)));
 float opticalDepth=0.0;
 const int STEPS=24;
 float stepLength=exitDistance/float(STEPS);
 for(int i=0;i<STEPS;i++){
  float t=(float(i)+0.5)*stepLength;
  vec3 p=uCameraLocal+ray*t;
  float clouds=fogNoise(p*19.0+vec3(0.0,uTime*0.012,0.0));
  float wisps=fogNoise(p*43.0-vec3(uTime*0.008));
  float heightFade=smoothstep(-0.85,0.25,p.y)*(1.0-smoothstep(0.55,1.0,p.y));
  float density=mix(0.55,1.35,clouds)*mix(0.72,1.18,wisps)*heightFade;
  opticalDepth+=density*stepLength* uDensity;
 }
 float alpha=1.0-exp(-opticalDepth*2.8);
 gl_FragColor=vec4(uFogColor,clamp(alpha,0.0,0.48));
}`,
  transparent:true,
  depthWrite:false,
  depthTest:false,
  side:THREE.BackSide,
  blending:THREE.NormalBlending,
  toneMapped:false
 })
);
volumetricFog.position.set(0,12,0);
volumetricFog.scale.set(390,58,390);
volumetricFog.renderOrder=20;
scene.add(volumetricFog);
pmremGenerator.dispose();

// Screen-space ambient occlusion adds contact shading in corners, under the car,
// around wheels, between building details and where objects meet the ground.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene,camera));
const ssaoPass = new SSAOPass(scene,camera,innerWidth,innerHeight);
ssaoPass.kernelRadius = 7;
ssaoPass.minDistance = 0.001;
ssaoPass.maxDistance = 0.12;
composer.addPass(ssaoPass);
// Temporal motion blur: subtle frame persistence that scales with vehicle speed.
const motionBlurPass = new AfterimagePass();
motionBlurPass.uniforms['damp'].value = 0.82;
composer.addPass(motionBlurPass);
// Emissive bloom makes lamps, brake lights, signals and illuminated displays glow.
const emissiveBloomPass = new UnrealBloomPass(new THREE.Vector2(innerWidth,innerHeight),0.72,0.42,0.78);
composer.addPass(emissiveBloomPass);
// Expensive cinematic effects start disabled; High Graphics enables them together.
ssaoPass.enabled=false;
motionBlurPass.enabled=false;
emissiveBloomPass.enabled=false;
volumetricFog.visible=false;

scene.add(new THREE.HemisphereLight(0xdceeff, 0x52604b, 2.0));
const sun = new THREE.DirectionalLight(0xfff0d7, 3.1);
sun.position.set(-100, 180, 75);
sun.castShadow = true;
sun.shadow.mapSize.set(1024,1024);
sun.shadow.camera.left = -125; sun.shadow.camera.right = 125;
sun.shadow.camera.top = 125; sun.shadow.camera.bottom = -125;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 300;
sun.shadow.bias = -0.00012;
sun.shadow.normalBias = 0.025;
sun.shadow.radius = 3;
sun.shadow.blurSamples = 8;
scene.add(sun);

const black = new THREE.MeshStandardMaterial({color:0x171c20,roughness:.72});
const glass = new THREE.MeshStandardMaterial({color:0x243e4b,metalness:.35,roughness:.2});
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
// Static scene-level boxes are collected and rendered as InstancedMeshes.
// Dynamic groups (car, traffic, cockpit, airport and signals) keep normal meshes.
const staticSceneBoxBatches=new Map();
function box(parent, x,y,z,w,h,d,material,cast=false){
 if(parent===scene&&material?.isMaterial){
  const key=material.uuid+(cast?':cast':':static');
  let batch=staticSceneBoxBatches.get(key);
  if(!batch){
   batch={material,cast,items:[]};
   staticSceneBoxBatches.set(key,batch);
  }
  batch.items.push({x,y,z,w,h,d});
  return null;
 }
 const m=new THREE.Mesh(boxGeo,material);m.position.set(x,y,z);m.scale.set(w,h,d);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;
}
function buildStaticSceneBoxBatches(){
 const dummy=new THREE.Object3D();
 staticSceneBoxBatches.forEach((batch,key)=>{
  if(!batch.items.length)return;
  const instances=new THREE.InstancedMesh(boxGeo,batch.material,batch.items.length);
  instances.name='Instanced static scene boxes '+key;
  instances.castShadow=batch.cast;
  instances.receiveShadow=true;
  batch.items.forEach((item,index)=>{
   dummy.position.set(item.x,item.y,item.z);
   dummy.scale.set(item.w,item.h,item.d);
   dummy.rotation.set(0,0,0);
   dummy.updateMatrix();
   instances.setMatrixAt(index,dummy.matrix);
  });
  instances.instanceMatrix.needsUpdate=true;
  instances.computeBoundingSphere();
  scene.add(instances);
 });
}
function seeded(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;}}
const rand=seeded(92173);

// Rigid-body world: static city geometry and dynamic vehicles share one collision space.
const physicsWorld=new CANNON.World({gravity:new CANNON.Vec3(0,-9.82,0)});
physicsWorld.broadphase=new CANNON.SAPBroadphase(physicsWorld);
physicsWorld.solver.iterations=10;
physicsWorld.allowSleep=true;
const roadPhysicsMaterial=new CANNON.Material('road');
const vehiclePhysicsMaterial=new CANNON.Material('vehicle');
const buildingPhysicsMaterial=new CANNON.Material('building');
physicsWorld.defaultContactMaterial.friction=.55;
physicsWorld.defaultContactMaterial.restitution=.015;
physicsWorld.addContactMaterial(new CANNON.ContactMaterial(vehiclePhysicsMaterial,roadPhysicsMaterial,{friction:.82,restitution:.015}));
function addStaticBox(x,y,z,hx,hy,hz,material=buildingPhysicsMaterial){
 const body=new CANNON.Body({mass:0,material});
 body.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(.04,hx),Math.max(.04,hy),Math.max(.04,hz))));
 body.position.set(x,y,z);
 body.isDrivableSurface=material===roadPhysicsMaterial;
 physicsWorld.addBody(body);
 return body;
}
const groundBody=new CANNON.Body({mass:0,material:roadPhysicsMaterial});
groundBody.addShape(new CANNON.Box(new CANNON.Vec3(310,.5,310)));
groundBody.position.set(0,-.5,0);
groundBody.isDrivableSurface=true;
physicsWorld.addBody(groundBody);
// Invisible perimeter walls keep vehicles inside the playable city.
addStaticBox(-312,8,0,.8,8,312);addStaticBox(312,8,0,.8,8,312);
addStaticBox(0,8,-312,312,8,.8);addStaticBox(0,8,312,312,8,.8);

// Ground and a connected city street grid.
const laneDashInstances=[];
function queueLaneDash(x,y,z,w,h,d){laneDashInstances.push({x,y,z,w,h,d});}
box(scene,0,-.5,0,620,1,620,mats.grass);
const roadWidth=18, block=62, span=310;
for(let p=-span;p<=span;p+=block){
 box(scene,p,0,0,roadWidth,.18,620,mats.road);
 box(scene,0,0,p,620,.18,roadWidth,mats.road);
 addStaticBox(p,0,0,roadWidth/2,.09,310,roadPhysicsMaterial);
 addStaticBox(0,0,p,310,.09,roadWidth/2,roadPhysicsMaterial);
 // sidewalks on both sides of each road
 for(const s of [-1,1]){
  box(scene,p+s*11.1,.12,0,4,.24,620,mats.sidewalk);
  box(scene,0,.12,p+s*11.1,620,.24,4,mats.sidewalk);
  addStaticBox(p+s*11.1,.12,0,2,.12,310);
  addStaticBox(0,.12,p+s*11.1,310,.12,2);
 }
 // broken centre lane markings
 for(let t=-300;t<300;t+=13){
  queueLaneDash(p,.12,t,0.22,.035,6);
  queueLaneDash(t,.12,p,6,.035,0.22);
 }
}

// Render all road dashes with one instanced draw call instead of over a thousand meshes.
const laneMarkings=new THREE.InstancedMesh(boxGeo,mats.line,laneDashInstances.length);
laneMarkings.name='Instanced road lane markings';
laneMarkings.castShadow=false;
laneMarkings.receiveShadow=false;
const laneDashDummy=new THREE.Object3D();
laneDashInstances.forEach((item,index)=>{
 laneDashDummy.position.set(item.x,item.y,item.z);
 laneDashDummy.scale.set(item.w,item.h,item.d);
 laneDashDummy.rotation.set(0,0,0);
 laneDashDummy.updateMatrix();
 laneMarkings.setMatrixAt(index,laneDashDummy.matrix);
});
laneMarkings.instanceMatrix.needsUpdate=true;
scene.add(laneMarkings);

// Building blocks: varied heights, silhouettes, facades and rooftop details.
const buildingColors=[0xb7b1a5,0xc8c1b2,0x9daeb2,0xb9a28d,0x8d9a9c,0xd0c9bb,0x9a9990];
const buildingWallMaterials=buildingColors.map(color=>new THREE.MeshStandardMaterial({color,roughness:.88}));
const windowMats=[0x668797,0x7899a6,0x536f7d].map(c=>new THREE.MeshStandardMaterial({color:c,metalness:.22,roughness:.32}));
const roofMat=new THREE.MeshStandardMaterial({color:0x555b5c,roughness:.95});
const parkMat=new THREE.MeshStandardMaterial({color:0x789568,roughness:1});
const shopSignMat=new THREE.MeshStandardMaterial({color:0x203d4b,emissive:0x071a22,emissiveIntensity:.35});
const doorFrameMat=new THREE.MeshStandardMaterial({color:0x555e61,metalness:.35,roughness:.65});
// Batch repeated facade windows into instanced meshes to reduce draw calls.
const windowBatches=windowMats.map(()=>[]);
function queueWindow(x,y,z,w,h,d,materialIndex){
 windowBatches[materialIndex].push({x,y,z,w,h,d});
}
let buildingIndex=0;
// Roads run on a 62-unit grid. Place buildings in the blocks BETWEEN roads.
for(let gx=-5;gx<5;gx++) for(let gz=-5;gz<5;gz++){
 const blockMinX=gx*block,blockMinZ=gz*block;
 const cx=blockMinX+block/2,cz=blockMinZ+block/2;
 // Dedicated space for the hospital, police station and airport.
 const airportParcel=blockMinX<305&&blockMinX+block>135&&blockMinZ<255&&blockMinZ+block>165;
 const landmarkParcel=(gx===-2&&gz===0)||(gx===2&&gz===0);
 if(airportParcel||landmarkParcel)continue;

 // Courtyards fit inside the safe margins between sidewalks.
 const park=(Math.abs(gx*7+gz*3)%8===0);
 if(park){
  box(scene,cx,.18,cz,34,.25,34,parkMat);
  addStaticBox(cx,.18,cz,17,.125,17);
  continue;
 }

 // Four fixed, separated parcels prevent neighbouring buildings overlapping.
 const parcels=[[-9,-9],[9,-9],[-9,9],[9,9]];
 const count=2+Math.floor(rand()*3);
 for(let i=0;i<parcels.length;i++){
  const j=i+Math.floor(rand()*(parcels.length-i));
  [parcels[i],parcels[j]]=[parcels[j],parcels[i]];
 }
 for(let n=0;n<count;n++){
  const [ox,oz]=parcels[n];
  const w=12+rand()*3,d=12+rand()*3;
  const x=cx+ox+(rand()-.5),z=cz+oz+(rand()-.5);
  const floors=2+Math.floor(Math.pow(rand(),1.7)*13);
  const h=floors*(2.8+rand()*.35);
  const wall=buildingWallMaterials[Math.floor(rand()*buildingWallMaterials.length)];
  box(scene,x,h/2,z,w,h,d,wall,true);
  addStaticBox(x,h/2,z,w/2,h/2,d/2);
  // Flat roof and small rooftop plant/equipment.
  box(scene,x,h+.21,z,w+.15,.42,d+.15,roofMat);
  if(rand()>.35)box(scene,x+(rand()-.5)*w*.45,h+.97,z+(rand()-.5)*d*.4,2.2,1.1,2.2,roofMat);
  // Repeated windows on all four visible faces.
  const winMatIndex=Math.floor(rand()*windowMats.length);
  const winMat=windowMats[winMatIndex];
  const rows=Math.max(1,Math.floor(h/3.2));
  const cols=Math.max(2,Math.floor(w/2.8));
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
   const wy=1.5+r*3.0;
   const wx=x-w/2+(c+.5)*w/cols;
   queueWindow(wx,wy,z+d/2+.012,.95,1.25,.045,winMatIndex);
   queueWindow(wx,wy,z-d/2-.012,.95,1.25,.045,winMatIndex);
  }
  const sideRows=Math.max(2,Math.floor(d/2.8));
  for(let r=0;r<rows;r++)for(let c=0;c<sideRows;c++){
   const wz=z-d/2+(c+.5)*d/sideRows,wy=1.5+r*3;
   queueWindow(x+w/2+.012,wy,wz,.045,1.25,.95,winMatIndex);
   queueWindow(x-w/2-.012,wy,wz,.045,1.25,.95,winMatIndex);
  }
  // Ground-floor entrance, framed glass door and storefront sign.
  box(scene,x,1.48,z+d/2+.075,1.35,2.12,.09,windowMats[1]);
  box(scene,x-.76,1.48,z+d/2+.09,.12,2.35,.16,doorFrameMat);
  box(scene,x+.76,1.48,z+d/2+.09,.12,2.35,.16,doorFrameMat);
  box(scene,x,2.78,z+d/2+.14,2.35,.34,.14,shopSignMat);
  box(scene,x,2.78,z+d/2+.23,1.55,.055,.025,doorFrameMat);
  if(h>13&&rand()>.55){
   const balconyY=5.1+Math.floor(rand()*2)*3;
   box(scene,x,balconyY,z+d/2+.18,w*.72,.1,.55,doorFrameMat);
   box(scene,x-w*.36,balconyY+.48,z+d/2+.4,.08,.9,.08,doorFrameMat);
   box(scene,x+w*.36,balconyY+.48,z+d/2+.4,.08,.9,.08,doorFrameMat);
   box(scene,x,balconyY+.86,z+d/2+.4,w*.72,.08,.08,doorFrameMat);
  }
  buildingIndex++;
 }
}
// Build one InstancedMesh per facade-glass material. Every window keeps its
// original transform and size, but shares a single GPU draw call per material.
const windowInstanceCounts=windowBatches.map(batch=>batch.length);
const windowDummy=new THREE.Object3D();
windowBatches.forEach((instances,materialIndex)=>{
 if(!instances.length)return;
 const windows=new THREE.InstancedMesh(boxGeo,windowMats[materialIndex],instances.length);
 windows.name='City facade windows '+materialIndex;
 windows.castShadow=false;
 windows.receiveShadow=true;
 for(let i=0;i<instances.length;i++){
  const item=instances[i];
  windowDummy.position.set(item.x,item.y,item.z);
  windowDummy.scale.set(item.w,item.h,item.d);
  windowDummy.rotation.set(0,0,0);
  windowDummy.updateMatrix();
  windows.setMatrixAt(i,windowDummy.matrix);
 }
 windows.instanceMatrix.needsUpdate=true;
 scene.add(windows);
});

// Trees, bushes and street furniture along pavements and in green spaces.
// Keep individual tree transforms, but render trunks/crowns as instanced batches.
const treeInstances=[];
function tree(x,z,scale=1){
 const leafIndex=Math.floor(rand()*mats.leaf.length);
 treeInstances.push({x,z,scale,leafIndex});
 addStaticBox(x,2*scale,z,.24*scale,2*scale,.24*scale);
}
function buildTreeInstances(){
 const dummy=new THREE.Object3D();
 const trunks=new THREE.InstancedMesh(cylinderGeo,mats.trunk,treeInstances.length);
 trunks.name='Instanced street tree trunks';
 trunks.castShadow=true;trunks.receiveShadow=true;
 treeInstances.forEach((tree,index)=>{
  dummy.position.set(tree.x,2*tree.scale,tree.z);
  dummy.scale.set(.38*tree.scale,4*tree.scale,.38*tree.scale);
  dummy.rotation.set(0,0,0);dummy.updateMatrix();
  trunks.setMatrixAt(index,dummy.matrix);
 });
 trunks.instanceMatrix.needsUpdate=true;
 trunks.computeBoundingSphere();
 scene.add(trunks);
 for(let leafIndex=0;leafIndex<mats.leaf.length;leafIndex++){
  const selected=treeInstances.filter(tree=>tree.leafIndex===leafIndex);
  if(!selected.length)continue;
  const crowns=new THREE.InstancedMesh(sphereGeo,mats.leaf[leafIndex],selected.length);
  crowns.name='Instanced street tree crowns '+leafIndex;
  crowns.castShadow=true;crowns.receiveShadow=true;
  selected.forEach((tree,index)=>{
   dummy.position.set(tree.x,5.1*tree.scale,tree.z);
   dummy.scale.set(2.1*tree.scale,2.6*tree.scale,2.0*tree.scale);
   dummy.rotation.set(0,0,0);dummy.updateMatrix();
   crowns.setMatrixAt(index,dummy.matrix);
  });
  crowns.instanceMatrix.needsUpdate=true;
  crowns.computeBoundingSphere();
  scene.add(crowns);
 }
}

// Queue streetlights into three shared batches: pole, arm and emissive bulb.
const streetLampData=[];
function streetLamp(x,z,alongX=false){
 streetLampData.push({x,z,alongX});
}
function buildStreetLampInstances(){
 if(!streetLampData.length)return;
 const poleMat=new THREE.MeshStandardMaterial({color:0x343b3e,metalness:.65,roughness:.4});
 const armMat=new THREE.MeshStandardMaterial({color:0x343b3e,metalness:.6});
 const lampMat=new THREE.MeshStandardMaterial({color:0xffedc2,emissive:0xffd98b,emissiveIntensity:.35});
 const dummy=new THREE.Object3D();
 const poles=new THREE.InstancedMesh(cylinderGeo,poleMat,streetLampData.length);
 const arms=new THREE.InstancedMesh(boxGeo,armMat,streetLampData.length);
 const bulbs=new THREE.InstancedMesh(sphereGeo,lampMat,streetLampData.length);
 poles.name='Instanced streetlight poles';arms.name='Instanced streetlight arms';bulbs.name='Instanced streetlight bulbs';
 poles.castShadow=true;arms.castShadow=true;bulbs.castShadow=false;
 poles.receiveShadow=true;arms.receiveShadow=true;bulbs.receiveShadow=false;
 streetLampData.forEach((lamp,index)=>{
  dummy.position.set(lamp.x,3.2,lamp.z);
  dummy.scale.set(.09,6.4,.09);dummy.rotation.set(0,0,0);dummy.updateMatrix();
  poles.setMatrixAt(index,dummy.matrix);

  dummy.position.set(lamp.x+(lamp.alongX?-.65:0),6.25,lamp.z+(lamp.alongX?0:-.65));
  dummy.scale.set(lamp.alongX?1.4:.09,.09,lamp.alongX?.09:1.4);
  dummy.updateMatrix();arms.setMatrixAt(index,dummy.matrix);

  dummy.position.set(lamp.x+(lamp.alongX?-1.2:0),6.1,lamp.z+(lamp.alongX?0:-1.2));
  dummy.scale.set(.28,.13,.28);
  dummy.updateMatrix();bulbs.setMatrixAt(index,dummy.matrix);
 });
 for(const batch of [poles,arms,bulbs]){
  batch.instanceMatrix.needsUpdate=true;
  batch.computeBoundingSphere();
  scene.add(batch);
 }
}
// Plant trees at controlled sidewalk positions, halfway between junctions.
const roadsideBlockCenters=[];
let roadsideIndex=0;
for(let start=-span;start<span;start+=block,roadsideIndex++){
 if(roadsideIndex%2===0)roadsideBlockCenters.push(start+block/2);
}
for(let road=-span+block;road<=span-block;road+=block){
 for(const side of [-1,1]){
  for(const along of roadsideBlockCenters){
   const x=road+side*11.1,z=along;
   const airportClearance=x>130&&x<315&&z>155&&z<270;
   const hospitalClearance=Math.abs(x+93)<17&&Math.abs(z-31)<15;
   const policeClearance=Math.abs(x-155)<16&&Math.abs(z-31)<14;
   if(!airportClearance&&!hospitalClearance&&!policeClearance)tree(x,z,.9+rand()*.18);

   const hx=along,hz=road+side*11.1;
   const horizontalAirportClearance=hx>130&&hx<315&&hz>155&&hz<270;
   const horizontalHospitalClearance=Math.abs(hx+93)<17&&Math.abs(hz-31)<15;
   const horizontalPoliceClearance=Math.abs(hx-155)<16&&Math.abs(hz-31)<14;
   if(!horizontalAirportClearance&&!horizontalHospitalClearance&&!horizontalPoliceClearance)tree(hx,hz,.9+rand()*.18);
  }
 }
}
buildTreeInstances();
for(let p=-span+30;p<=span-30;p+=block){
 for(let s of [-1,1]){
  streetLamp(p+s*14, p+8,true);
  streetLamp(p+8,p+s*14,false);
 }
}
buildStreetLampInstances();

// A few distant low hills give the skyline a natural horizon.
const hillMat=new THREE.MeshStandardMaterial({color:0x718c78,roughness:1});
for(let i=0;i<18;i++){
 const a=i/18*Math.PI*2,r=390+rand()*30;
 const hill=new THREE.Mesh(sphereGeo,hillMat);
 hill.position.set(Math.cos(a)*r,-8,Math.sin(a)*r);
 hill.scale.set(55+rand()*45,22+rand()*28,70+rand()*35);
 scene.add(hill);
}

// Landmark district: hospital, police station and a working airport.
function landmark(x,z,w,d,height,wallColor,sign){
 const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);
 const wall=new THREE.MeshStandardMaterial({color:wallColor,roughness:.82});
 box(g,0,height/2,0,w,height,d,wall,true);
 addStaticBox(x,height/2,z,w/2,height/2,d/2);
 box(g,0,height+.25,0,w+.5,.5,d+.5,roofMat);
 for(let yy=2.3;yy<height-1;yy+=2.7)for(let xx=-w/2+2;xx<w/2-1;xx+=3.3){
  box(g,xx,yy,d/2+.03,1.4,1.25,.06,windowMats[1]);
  box(g,xx,yy,-d/2-.03,1.4,1.25,.06,windowMats[1]);
 }
 const board=new THREE.MeshStandardMaterial({color:0x123b55,emissive:0x061522});
 box(g,0,height+1.2,d/2+.35,w*.72,1.35,.22,board);
 // Simple raised lettering-like bars to make the sign visible at a distance.
 for(let i=0;i<sign.length;i++)box(g,(i-(sign.length-1)/2)*1.15,height+1.2,d/2+.49,.65,.12,.05,new THREE.MeshStandardMaterial({color:0xffffff,emissive:0x777777}));
 return g;
}
landmark(-93,31,28,23,13,0xd8e1df,'HOSPITAL');
landmark(155,31,26,22,11,0xc9c9c5,'POLICE');
const airport=new THREE.Group();airport.position.set(220,0,220);scene.add(airport);
box(airport,0,.05,0,165,.12,62,new THREE.MeshStandardMaterial({color:0x33383d,roughness:.95}));
addStaticBox(220,.05,220,82.5,.06,31,roadPhysicsMaterial);
for(let z=-24;z<=24;z+=12)box(airport,0,.13,z,3,.04,5,mats.line);
for(let x=-72;x<=72;x+=12)box(airport,x,.13,0,5,.04,.35,mats.line);
const terminalMat=new THREE.MeshStandardMaterial({color:0xb8c5c8,metalness:.25,roughness:.55});
box(airport,-65,6,-48,42,12,25,terminalMat,true);
addStaticBox(155,6,172,21,6,12.5);
box(airport,-65,12.2,-48,44,.5,27,roofMat);
for(let x=-82;x<=-48;x+=5)box(airport,x,6.2,-35.35,3.8,7,.08,glass);
const tower= new THREE.Group();tower.position.set(48,0,-48);airport.add(tower);
box(tower,0,11,0,5,22,5,terminalMat,true);
addStaticBox(268,11,172,2.5,11,2.5);
box(tower,0,23,0,10,2,10,roofMat);
box(tower,0,25,0,9,2,9,glass);
for(let x=-3;x<=3;x+=2)box(tower,x,25,4.6,1.2,1.2,.1,windowMats[0]);
const plane=new THREE.Group();airport.add(plane);
const fuselage=new THREE.Mesh(new THREE.CylinderGeometry(.85,.85,15,12),new THREE.MeshStandardMaterial({color:0xf2f3f2,metalness:.25,roughness:.35}));
fuselage.rotation.x=Math.PI/2;plane.add(fuselage);
box(plane,0,.15,0,30,.22,4,new THREE.MeshStandardMaterial({color:0xdce4e8,metalness:.3,roughness:.35}),true);
box(plane,0,.1,5.7,8,.18,3,new THREE.MeshStandardMaterial({color:0xdce4e8}));
for(const x of [-5,5]){const engine=new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,2.2,12),black);engine.rotation.x=Math.PI/2;engine.position.set(x,-.45,0);plane.add(engine);}
plane.position.set(0,1.7,-5);
let planeProgress=0,planeLanding=true;

// Traffic signals at the main junction, with alternating green phases.
const signalHeads=[];
function trafficSignal(x,z,rot=0,axis='z'){
 const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=rot;scene.add(g);
 const poleMat=new THREE.MeshStandardMaterial({color:0x343a3d,metalness:.5});
 const pole=new THREE.Mesh(cylinderGeo,poleMat);pole.position.y=4;pole.scale.set(.12,8,.12);g.add(pole);
 addStaticBox(x,3.2,z,.12,3.2,.12);
 box(g,0,7.4,0,.75,2.1,.6,black);
 const lamps=[];
 for(let i=0;i<3;i++){const m=new THREE.Mesh(new THREE.SphereGeometry(.2,12,10),new THREE.MeshStandardMaterial({color:0x333333,emissive:0x000000}));m.position.set(0,8.05-i*.62,.34);g.add(m);lamps.push(m);}
 signalHeads.push({lamps,axis});
}
trafficSignal(11,11,0,'z');trafficSignal(-11,-11,Math.PI,'x');
trafficSignal(53,53,0,'z');trafficSignal(71,71,Math.PI,'x');
let trafficPhase=0;
function setSignal(lamps,active){lamps.forEach((m,i)=>{const on=i===active;m.material.color.set(on?[0xff3028,0xffc52f,0x22d36b][i]:0x24292b);m.material.emissive.set(on?[0x8b0800,0x725000,0x006b27][i]:0x000000);});}
function makeTrafficCar(color,x,z,heading){
 // AI vehicles keep individual Cannon rigid bodies; only their rendering is batched.
 const body=new CANNON.Body({mass:1150,material:vehiclePhysicsMaterial,linearDamping:.035,angularDamping:.82});
 body.addShape(new CANNON.Box(new CANNON.Vec3(1,.82,1.95)));
 body.position.set(x,.91,z);
 body.quaternion.setFromEuler(0,heading,0);
 body.angularFactor.set(0,0,0);
 body.allowSleep=false;
 physicsWorld.addBody(body);
 return {body,color};
}
const traffic=[];
for(let i=0;i<7;i++){
 const z=-250+i*68,laneX=-62+(i%2)*124;
 const vehicle=makeTrafficCar([0x2877b9,0xe5e5e0,0xe5a12b,0x323b47][i%4],laneX,z,Math.PI);
 traffic.push({...vehicle,z,laneX,axis:'z',speed:8+(i%3)*2});
}
for(let i=0;i<5;i++){
 const x=-250+i*70;
 const vehicle=makeTrafficCar([0x2d8b62,0xeeeeee,0x8b4ca1][i%3],x,62,-Math.PI/2);
 traffic.push({...vehicle,z:x,laneZ:62,axis:'x',speed:7+(i%2)*2});
}

// Track real impacts. Road and runway contacts are normal tyre support and
// must not trigger the collision-recovery timer.
traffic.forEach(vehicle=>{
 vehicle.impactTimer=0;
 vehicle.body.addEventListener('collide',event=>{
  if(event.body?.isDrivableSurface)return;
  vehicle.impactTimer=Math.max(vehicle.impactTimer,.9);
 });
});

// Render each AI vehicle from independently updated InstancedMeshes. This keeps
// all 12 rigid bodies/colliders while reducing repeated body/window/wheel draws.
const trafficBodyBatches=new Map();
const trafficBodyInstanceByVehicle=new Map();
const trafficGlassBatch=new THREE.InstancedMesh(boxGeo,glass,traffic.length);
const trafficWheelGeometry=new THREE.CylinderGeometry(.36,.36,.2,12);
const trafficWheelBatch=new THREE.InstancedMesh(trafficWheelGeometry,black,traffic.length*4);
trafficGlassBatch.name='Instanced AI traffic windows';
trafficWheelBatch.name='Instanced AI traffic wheels';
trafficGlassBatch.castShadow=false;
trafficGlassBatch.receiveShadow=true;
trafficGlassBatch.frustumCulled=false;
trafficWheelBatch.castShadow=true;
trafficWheelBatch.receiveShadow=true;
trafficWheelBatch.frustumCulled=false;
const trafficVisualDummy=new THREE.Object3D();
traffic.forEach((vehicle,vehicleIndex)=>{
 const colorKey=String(vehicle.color);
 if(!trafficBodyBatches.has(colorKey)){
  const material=new THREE.MeshStandardMaterial({color:vehicle.color,metalness:.35,roughness:.4});
  const mesh=new THREE.InstancedMesh(boxGeo,material,traffic.filter(v=>v.color===vehicle.color).length);
  mesh.name='Instanced AI traffic body '+colorKey;
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  scene.add(mesh);
  trafficBodyBatches.set(colorKey,{mesh,nextIndex:0});
 }
 const batch=trafficBodyBatches.get(colorKey);
 vehicle.bodyBatchMesh=batch.mesh;
 vehicle.bodyBatchIndex=batch.nextIndex++;
 vehicle.glassBatchIndex=vehicleIndex;
 vehicle.wheelBatchStart=vehicleIndex*4;
});
for(const batch of trafficBodyBatches.values())batch.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
trafficGlassBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
trafficWheelBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
scene.add(trafficGlassBatch,trafficWheelBatch);
const trafficBodyBatchCount=trafficBodyBatches.size+2;

function updateTrafficVisuals(){
 const up=new THREE.Vector3();
 const bodyOffset=new THREE.Vector3(0,0,0);
 const glassOffset=new THREE.Vector3(0,.60,-.15);
 const wheelOffsets=[
  new THREE.Vector3(-.9,-.45,-1.2),
  new THREE.Vector3(.9,-.45,-1.2),
  new THREE.Vector3(-.9,-.45,1.2),
  new THREE.Vector3(.9,-.45,1.2)
 ];
 const wheelLocalRotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(0,0,Math.PI/2));
 for(const vehicle of traffic){
  const body=vehicle.body;
  const position=new THREE.Vector3(body.position.x,body.position.y,body.position.z);
  const rotation=new THREE.Quaternion(body.quaternion.x,body.quaternion.y,body.quaternion.z,body.quaternion.w);

  trafficVisualDummy.position.copy(position).add(up.copy(bodyOffset).applyQuaternion(rotation));
  trafficVisualDummy.quaternion.copy(rotation);
  trafficVisualDummy.scale.set(1.9,.7,3.8);
  trafficVisualDummy.updateMatrix();
  vehicle.bodyBatchMesh.setMatrixAt(vehicle.bodyBatchIndex,trafficVisualDummy.matrix);

  trafficVisualDummy.position.copy(position).add(up.copy(glassOffset).applyQuaternion(rotation));
  trafficVisualDummy.quaternion.copy(rotation);
  trafficVisualDummy.scale.set(1.55,.65,1.8);
  trafficVisualDummy.updateMatrix();
  trafficGlassBatch.setMatrixAt(vehicle.glassBatchIndex,trafficVisualDummy.matrix);

  for(let wheel=0;wheel<4;wheel++){
   trafficVisualDummy.position.copy(position).add(up.copy(wheelOffsets[wheel]).applyQuaternion(rotation));
   trafficVisualDummy.quaternion.copy(rotation).multiply(wheelLocalRotation);
   trafficVisualDummy.scale.set(1,1,1);
   trafficVisualDummy.updateMatrix();
   trafficWheelBatch.setMatrixAt(vehicle.wheelBatchStart+wheel,trafficVisualDummy.matrix);
  }
 }
 for(const batch of trafficBodyBatches.values())batch.mesh.instanceMatrix.needsUpdate=true;
 trafficGlassBatch.instanceMatrix.needsUpdate=true;
 trafficWheelBatch.instanceMatrix.needsUpdate=true;
}

// Pedestrians keep their walking cycle, but their repeated body parts are instanced.
const pedestrians=[];
const skinMat=new THREE.MeshStandardMaterial({color:0xc58e68});
const pedestrianShirtMaterials=[0x2d5f9a,0x9a4439,0x3c7851,0x9b7a31].map(
 color=>new THREE.MeshStandardMaterial({color,roughness:.88})
);
const pedestrianTorsoGeometry=new THREE.CapsuleGeometry(.22,.55,3,6);
const pedestrianLegGeometry=new THREE.CylinderGeometry(.07,.08,.65,6);
for(let i=0;i<18;i++){
 pedestrians.push({
  x:i%2?14:-14,
  z:-250+i*28,
  phase:i*.7,
  dir:1,
  shirtIndex:i%4
 });
}
const pedestrianTorsoBatches=[];
const pedestrianDummy=new THREE.Object3D();
for(let shirtIndex=0;shirtIndex<pedestrianShirtMaterials.length;shirtIndex++){
 const selected=pedestrians.filter(p=>p.shirtIndex===shirtIndex);
 const batch=new THREE.InstancedMesh(pedestrianTorsoGeometry,pedestrianShirtMaterials[shirtIndex],selected.length);
 batch.name='Instanced pedestrian torsos '+shirtIndex;
 batch.castShadow=true;
 batch.receiveShadow=true;
 batch.frustumCulled=false;
 selected.forEach((p,index)=>{
  p.torsoBatch=batch;p.torsoIndex=index;
  pedestrianDummy.position.set(p.x,1.05,p.z);
  pedestrianDummy.rotation.set(0,0,0);
  pedestrianDummy.scale.set(1,1,1);
  pedestrianDummy.updateMatrix();
  batch.setMatrixAt(index,pedestrianDummy.matrix);
 });
 batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
 batch.instanceMatrix.needsUpdate=true;
 scene.add(batch);
 pedestrianTorsoBatches.push(batch);
}
const pedestrianHeadBatch=new THREE.InstancedMesh(sphereGeo,skinMat,pedestrians.length);
pedestrianHeadBatch.name='Instanced pedestrian heads';
pedestrianHeadBatch.castShadow=true;
pedestrianHeadBatch.receiveShadow=true;
pedestrianHeadBatch.frustumCulled=false;
const pedestrianLegBatch=new THREE.InstancedMesh(pedestrianLegGeometry,black,pedestrians.length*2);
pedestrianLegBatch.name='Animated instanced pedestrian legs';
pedestrianLegBatch.castShadow=true;
pedestrianLegBatch.receiveShadow=true;
pedestrianLegBatch.frustumCulled=false;
pedestrianLegBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pedestrians.forEach((p,index)=>{
 p.headIndex=index;
 pedestrianDummy.position.set(p.x,1.65,p.z);
 pedestrianDummy.rotation.set(0,0,0);
 pedestrianDummy.scale.set(.22,.25,.22);
 pedestrianDummy.updateMatrix();
 pedestrianHeadBatch.setMatrixAt(index,pedestrianDummy.matrix);
 p.legIndices=[];
 for(let side=0;side<2;side++){
  const legIndex=index*2+side;
  p.legIndices.push(legIndex);
  pedestrianDummy.position.set(p.x+(side===0?-.13:.13),.38,p.z);
  pedestrianDummy.rotation.set(0,0,0);
  pedestrianDummy.scale.set(1,1,1);
  pedestrianDummy.updateMatrix();
  pedestrianLegBatch.setMatrixAt(legIndex,pedestrianDummy.matrix);
 }
});
pedestrianHeadBatch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pedestrianHeadBatch.instanceMatrix.needsUpdate=true;
pedestrianLegBatch.instanceMatrix.needsUpdate=true;
scene.add(pedestrianHeadBatch,pedestrianLegBatch);
const pedestrianBatchCount=pedestrianTorsoBatches.length+2;

// Premium sports sedan: exterior bodywork and a complete visible cockpit.
const car=new THREE.Group();scene.add(car);car.position.set(0,.03,0);
// Cannon's forward axis is local +Z. Keep the rendered car facing its original
// local -Z direction by counter-rotating the visual model under the physics root.
const carModel=new THREE.Group();carModel.rotation.y=Math.PI;car.add(carModel);
// The player vehicle is a real dynamic rigid body. Its collider includes the
// lower wheel envelope so it stays grounded while retaining a stable chassis.
const carBody=new CANNON.Body({mass:1450,material:vehiclePhysicsMaterial,linearDamping:.035,angularDamping:.48});
carBody.addShape(new CANNON.Box(new CANNON.Vec3(1.16,.56,2.35)));
carBody.position.set(0,1.06,0);
carBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0,1,0),Math.PI);
carBody.allowSleep=false;
// Four raycast wheels add spring suspension, compression damping and tyre friction.
const playerVehicle=new CANNON.RaycastVehicle({
 chassisBody:carBody,
 indexRightAxis:0,
 indexForwardAxis:2,
 indexUpAxis:1
});
const wheelConnections=[
 // Cannon's +Z end is the car's nose after the chassis is rotated 180 degrees.
 new CANNON.Vec3(-1.05,-.18,1.55),
 new CANNON.Vec3(1.05,-.18,1.55),
 new CANNON.Vec3(-1.05,-.18,-1.55),
 new CANNON.Vec3(1.05,-.18,-1.55)
];
const wheelOptions={
 radius:.49,
 directionLocal:new CANNON.Vec3(0,-1,0),
 suspensionStiffness:42,
 suspensionRestLength:.30,
 frictionSlip:3.6,
 dampingRelaxation:2.3,
 dampingCompression:4.4,
 maxSuspensionForce:120000,
 rollInfluence:.06,
 axleLocal:new CANNON.Vec3(1,0,0),
 maxSuspensionTravel:.22,
 customSlidingRotationalSpeed:30,
 useCustomSlidingRotationalSpeed:true
};
wheelConnections.forEach(connection=>playerVehicle.addWheel({
 ...wheelOptions,
 chassisConnectionPointLocal:connection
}));
playerVehicle.addToWorld(physicsWorld);
const paint=new THREE.MeshPhysicalMaterial({
 color:0xf0bd08,metalness:.62,roughness:.19,
 clearcoat:1,clearcoatRoughness:.035,envMapIntensity:1.15,
 specularIntensity:1,specularColor:0xffffff
});
const trim=new THREE.MeshStandardMaterial({color:0x101519,metalness:.65,roughness:.3});
const rubber=new THREE.MeshStandardMaterial({color:0x101214,roughness:.92});
const chrome=new THREE.MeshStandardMaterial({color:0xb9c4c9,metalness:.9,roughness:.18});
const windowGlass=new THREE.MeshPhysicalMaterial({color:0x193342,metalness:.25,roughness:.12,transparent:true,opacity:.72,clearcoat:1});
const leather=new THREE.MeshStandardMaterial({color:0x171c20,roughness:.82});
const redLeather=new THREE.MeshStandardMaterial({color:0x6e211d,roughness:.7});
const dashMat=new THREE.MeshStandardMaterial({color:0x20282d,roughness:.55});
const screenMat=new THREE.MeshStandardMaterial({color:0x061522,emissive:0x07324b,emissiveIntensity:.8,metalness:.2,roughness:.2});
const headLampMat=new THREE.MeshStandardMaterial({color:0xeaf5ff,emissive:0xc8e8ff,emissiveIntensity:1.5});
const tailLampMat=new THREE.MeshStandardMaterial({color:0x9e1010,emissive:0xe21b12,emissiveIntensity:1.4});
box(carModel,0,1.03,0,2.42,.72,4.75,paint,true);
box(carModel,0,1.37,-1.65,2.28,.24,1.1,paint,true);
box(carModel,0,1.37,1.72,2.28,.24,1.15,paint,true);
box(carModel,0,1.73,-.35,1.92,.88,2.65,paint,true);
box(carModel,0,1.77,-.42,1.88,.68,2.55,windowGlass);
box(carModel,0,2.16,-.38,1.9,.1,2.62,paint,true);
// Front/rear bumpers, grille, badge, diffuser and detailed light bars.
box(carModel,0,.78,-2.39,2.32,.28,.18,trim);
box(carModel,0,.99,-2.49,1.18,.3,.08,trim);
for(let x=-.48;x<=.48;x+=.16)box(carModel,x,.99,-2.54,.045,.22,.025,chrome);
box(carModel,0,1.1,-2.59,.16,.16,.06,chrome);
box(carModel,0,.78,2.4,2.3,.28,.18,trim);
for(const x of [-.91,.91]){
 box(carModel,x,1.18,-2.42,.48,.2,.12,headLampMat);
 box(carModel,x,1.18,2.42,.48,.2,.12,tailLampMat);
 box(carModel,x,1.55,-.8,.09,.9,.1,trim);
 // Side mirrors and door handles.
 const mirror=box(carModel,x*1.16,1.85,-1.18,.3,.2,.42,paint,true);
 box(carModel,x*1.16,1.85,-.96,.25,.12,.04,chrome);
 box(carModel,x*1.01,1.27,.1,.045,.08,.5,chrome);
}
// Lamborghini-inspired aero package: low splitter, sharp side skirts, vents and rear wing.
const aero=new THREE.MeshStandardMaterial({color:0x090d10,metalness:.72,roughness:.26});
const carbon=new THREE.MeshStandardMaterial({color:0x171c20,metalness:.48,roughness:.34});
box(carModel,0,.62,-2.48,2.48,.12,.42,aero,true);
box(carModel,0,.58,2.48,2.42,.16,.38,aero,true);
for(const x of [-1,1]){
 box(carModel,x*1.16,.72,0,.16,.18,3.65,aero,true);
 box(carModel,x*1.02,1.22,-1.65,.38,.12,.72,paint,true);
 box(carModel,x*1.13,1.22,-1.12,.12,.12,.55,carbon,true);
 box(carModel,x*1.205,1.12,.72,.045,.34,.82,aero,true);
 box(carModel,x*1.23,1.13,.72,.035,.16,.52,trim);
 for(let j=0;j<3;j++)box(carModel,x*.55,1.405,-1.92+j*.12,.3,.025,.035,aero);
}
for(const x of [-.72,.72]){
 const crease=box(carModel,x,1.405,-1.98,.035,.035,.72,chrome);
 crease.rotation.y=x<0?-.14:.14;
 box(carModel,x,1.03,-2.53,.55,.09,.12,headLampMat);
}
box(carModel,0,.68,2.53,1.7,.18,.22,carbon,true);
for(let x=-.65;x<=.65;x+=.32)box(carModel,x,.58,2.66,.045,.25,.34,chrome);
for(const x of [-.72,.72]){
 box(carModel,x,1.58,2.05,.09,.42,.12,aero,true);
 box(carModel,x,1.82,2.12,.16,.08,.22,chrome);
}
box(carModel,0,1.79,2.12,2.12,.12,.42,aero,true);
box(carModel,0,1.86,2.12,2.08,.045,.35,paint,true);
for(const x of [-1,1]){
 box(carModel,x*1.2,.67,.25,.08,.08,2.25,carbon);
 box(carModel,x*1.19,1.01,-.3,.045,.12,.65,chrome);
}
// High-poly wheel assemblies: dense tire/rim topology, brake hardware and sculpted arches.
const wheelGroups=[];
const brakeDiscMat=new THREE.MeshStandardMaterial({color:0x899196,metalness:.88,roughness:.32});
const brakeCaliperMat=new THREE.MeshStandardMaterial({color:0xb3261e,metalness:.55,roughness:.3});
const wheelArchMat=new THREE.MeshStandardMaterial({color:0x0b1013,metalness:.48,roughness:.3});
// Order matches the raycast vehicle: front-left, front-right, rear-left, rear-right.
for(const z of [-1.55,1.55])for(const x of [1.05,-1.05]){
 const wheelGroup=new THREE.Group();
 wheelGroup.position.set(x,.55,z);
 carModel.add(wheelGroup);
 wheelGroups.push(wheelGroup);

 const tire=new THREE.Mesh(new THREE.CylinderGeometry(.49,.49,.3,64,2),rubber);
 tire.rotation.z=Math.PI/2;tire.castShadow=true;tire.receiveShadow=true;wheelGroup.add(tire);
 const rim=new THREE.Mesh(new THREE.CylinderGeometry(.335,.335,.322,64,2),chrome);
 rim.rotation.z=Math.PI/2;rim.castShadow=true;wheelGroup.add(rim);
 const disc=new THREE.Mesh(new THREE.CylinderGeometry(.255,.255,.055,48,2),brakeDiscMat);
 disc.rotation.z=Math.PI/2;wheelGroup.add(disc);
 const hub=new THREE.Mesh(new THREE.CylinderGeometry(.105,.105,.34,32),trim);
 hub.rotation.z=Math.PI/2;wheelGroup.add(hub);

 // Ten double-sided spokes sit in the wheel's Y-Z plane, around its X axle.
 for(const side of [-1,1])for(let j=0;j<10;j++){
  const angle=j*Math.PI/5;
  const spoke=new THREE.Mesh(new THREE.BoxGeometry(.045,.245,.052),chrome);
  spoke.position.set(side*.164,Math.cos(angle)*.19,Math.sin(angle)*.19);
  spoke.rotation.x=angle;wheelGroup.add(spoke);
  const lug=new THREE.Mesh(new THREE.SphereGeometry(.018,12,8),chrome);
  lug.position.set(side*.19,Math.cos(angle)*.12,Math.sin(angle)*.12);
  wheelGroup.add(lug);
 }
 const caliper=new THREE.Mesh(new THREE.BoxGeometry(.12,.2,.13),brakeCaliperMat);
 caliper.position.set(x>0?-.105:.105,.1,-.16);wheelGroup.add(caliper);

 // Smooth tubular arch trim follows the suspension's wheel path.
 const archPoints=[];
 for(let j=0;j<=32;j++){
  const angle=Math.PI-j*Math.PI/32;
  archPoints.push(new THREE.Vector3(x*1.01,.55+Math.sin(angle)*.555,z+Math.cos(angle)*.555));
 }
 const archCurve=new THREE.CatmullRomCurve3(archPoints);
 const arch=new THREE.Mesh(new THREE.TubeGeometry(archCurve,64,.035,10,false),wheelArchMat);
 arch.castShadow=true;carModel.add(arch);
}

// Cockpit shell: seats, headrests, center console, dashboard and windshield frame.
const cabin=new THREE.Group();carModel.add(cabin);
box(cabin,0,1.43,-.55,1.78,.12,2.35,leather);
for(const x of [-.52,.52]){
 const seat=box(cabin,x,1.43,-.15,.68,.2,.78,leather);
 box(cabin,x,1.92,.15,.68,1.05,.2,redLeather);
 box(cabin,x,2.48,.16,.58,.42,.18,leather);
 box(cabin,x,1.52,.53,.72,.13,.4,leather);
}
box(cabin,0,1.48,.65,.32,.24,1.25,dashMat);
box(cabin,0,1.67,-1.48,1.9,.48,.38,dashMat);
box(cabin,0,1.78,-1.29,1.25,.24,.035,screenMat);
for(const x of [-.83,.83])box(cabin,x,1.78,-1.27,.2,.2,.04,trim);
box(cabin,0,1.94,-1.46,1.95,.09,.4,leather);
// Driver instrument binnacle and glowing gauge faces.
box(cabin,-.57,1.94,-1.22,.76,.34,.12,trim);
for(const x of [-.77,-.37]){
 const gauge=new THREE.Mesh(new THREE.CircleGeometry(.13,24),screenMat);
 gauge.position.set(x,1.96,-1.15);cabin.add(gauge);
 const needle=box(cabin,x,1.96,-1.12,.018,.18,.025,headLampMat);needle.rotation.z=-.35;
}
box(cabin,.48,1.82,-1.22,.48,.3,.08,screenMat);
for(const x of [-.52,.52]){
 box(cabin,x,1.55,-1.4,.08,.55,.08,trim);
 box(cabin,x,1.4,-1.43,.16,.08,.08,chrome);
}
// Steering column and a real torus steering wheel, with three spokes and horn pad.
const steeringPivot=new THREE.Group();steeringPivot.position.set(-.58,1.72,-1.12);cabin.add(steeringPivot);
const steeringWheel=new THREE.Mesh(new THREE.TorusGeometry(.34,.045,12,40),leather);steeringPivot.add(steeringWheel);
const steeringHub=new THREE.Mesh(new THREE.CylinderGeometry(.11,.11,.09,20),chrome);steeringHub.rotation.x=Math.PI/2;steeringHub.position.z=.01;steeringPivot.add(steeringHub);
for(let i=0;i<3;i++){
 const angle=i*Math.PI*2/3;
 const spoke=box(steeringPivot,Math.cos(angle)*.18,Math.sin(angle)*.18,.015,.035,.37,.045,chrome);
 spoke.rotation.z=angle-Math.PI/2;
}
// Gear selector, handbrake, cup holders and dashboard controls.
box(cabin,.42,1.48,-.25,.5,.13,.72,trim);
const gearStick=new THREE.Group();gearStick.position.set(.42,1.58,-.22);cabin.add(gearStick);
const gearRod=new THREE.Mesh(new THREE.CylinderGeometry(.045,.055,.35,10),chrome);gearRod.position.y=.12;gearStick.add(gearRod);
const gearKnob=new THREE.Mesh(new THREE.SphereGeometry(.12,16,12),leather);gearKnob.position.y=.31;gearStick.add(gearKnob);
for(const x of [.2,.62]){const cup=new THREE.Mesh(new THREE.CylinderGeometry(.1,.09,.08,16),trim);cup.position.set(x,1.58,.15);cabin.add(cup);}
box(cabin,0,1.46,.5,.3,.08,.42,leather);
// Pedal box with accelerator and brake plates.
const pedals=new THREE.Group();pedals.position.set(-.15,.8,-1.08);cabin.add(pedals);
const brakePedal=box(pedals,.18,.12,0,.16,.34,.09,chrome);
const gasPedal=box(pedals,-.12,.12,-.02,.13,.28,.08,chrome);
// Door panels and interior handles.
for(const x of [-.91,.91]){
 box(cabin,x,1.48,-.15,.1,.38,1.5,leather);
 box(cabin,x*1.01,1.61,-.25,.12,.045,.3,chrome);
}
// Front/rear glass, pillars, roof rails and mirrors create a complete cabin silhouette.
box(carModel,0,1.78,-1.73,1.68,.63,.055,windowGlass);
box(carModel,0,1.78,1.03,1.65,.62,.05,windowGlass);
for(const x of [-.91,.91]){
 box(carModel,x,1.83,-1.68,.1,.85,.12,paint);
 box(carModel,x,1.83,1.0,.1,.85,.12,paint);
 box(carModel,x,2.12,-.35,.1,.16,2.55,paint);
}
// High-detail cabin finish: layered dashboard, vents, trim, controls and glazing.
const softTouch=new THREE.MeshStandardMaterial({color:0x292e32,roughness:.88});
const brushedMetal=new THREE.MeshStandardMaterial({color:0x778187,metalness:.82,roughness:.28});
const buttonMat=new THREE.MeshStandardMaterial({color:0x080d11,metalness:.25,roughness:.35});
const amberDisplay=new THREE.MeshStandardMaterial({color:0x152a31,emissive:0x0b4655,emissiveIntensity:1.1});
const stitchMat=new THREE.MeshStandardMaterial({color:0xb45c4d,roughness:.9});
// Sculpted dashboard upper pad and passenger-side trim.
box(cabin,0,2.04,-1.55,1.98,.12,.46,softTouch);
box(cabin,.48,1.91,-1.305,.78,.035,.025,brushedMetal);
for(const x of [-.82,-.32,.32,.82]){
  box(cabin,x,1.83,-1.265,.24,.09,.045,buttonMat);
  box(cabin,x,1.84,-1.237,.1,.018,.012,brushedMetal);
}
// Air vents with individual horizontal vanes.
for(const x of [-.86,-.28,.28,.86]){
  box(cabin,x,1.91,-1.275,.27,.13,.045,trim);
  for(let j=0;j<4;j++)box(cabin,x,1.875+j*.022,-1.245,.22,.009,.012,brushedMetal);
}
// Center stack, climate dials, hazard switch and tactile media buttons.
box(cabin,.12,1.54,-1.36,.55,.48,.11,softTouch);
box(cabin,.12,1.68,-1.295,.42,.19,.025,amberDisplay);
for(const x of [-.02,.24]){
  const dial=new THREE.Mesh(new THREE.CylinderGeometry(.065,.065,.035,20),brushedMetal);
  dial.rotation.x=Math.PI/2;dial.position.set(x,1.43,-1.285);cabin.add(dial);
  const dialFace=new THREE.Mesh(new THREE.CircleGeometry(.047,20),buttonMat);
  dialFace.position.set(x,1.43,-1.26);cabin.add(dialFace);
}
const hazard=box(cabin,.12,1.79,-1.27,.11,.07,.035,new THREE.MeshStandardMaterial({color:0x8e211c,emissive:0x4a0805}));
hazard.rotation.z=Math.PI/4;
// Detailed instrument cluster with bezel rings, ticks and separate needles.
for(const x of [-.77,-.37]){
  const bezel=new THREE.Mesh(new THREE.TorusGeometry(.145,.018,8,32),brushedMetal);
  bezel.position.set(x,1.96,-1.135);cabin.add(bezel);
  for(let i=0;i<9;i++){
    const a=(i/8)*Math.PI*1.55-Math.PI*.78;
    const tick=box(cabin,x+Math.cos(a)*.112,1.96+Math.sin(a)*.112,-1.125,.012,.025,.012,chrome);
    tick.rotation.z=-a;
  }
}
// Dashboard stitching and leather seams.
for(let i=0;i<24;i++)box(cabin,-.88+i*.076,2.105,-1.36,.035,.008,.012,stitchMat);
for(const x of [-.91,.91]){
  // Door armrests, window switches and brushed door pulls.
  box(cabin,x*.98,1.52,-.02,.12,.12,.82,softTouch);
  for(let j=0;j<3;j++)box(cabin,x*.99,1.59,-.25+j*.13,.035,.025,.075,buttonMat);
  box(cabin,x*.99,1.69,-.32,.045,.035,.24,brushedMetal);
}
// Side glazing, roof lining, sun visors and rear-view mirror.
for(const x of [-.94,.94]){
  const sideWindow=box(carModel,x,1.91,-.28,.025,.57,1.55,windowGlass);
  sideWindow.material=windowGlass;
  box(cabin,x*.78,2.12,-1.27,.28,.07,.34,leather);
}
box(cabin,0,2.13,-1.28,.38,.07,.16,leather);
box(cabin,0,2.19,-1.48,.34,.09,.08,trim);
box(cabin,0,2.12,-1.54,.31,.045,.06,chrome);
// Seat bolsters, headrest seams and seat-belt hardware.
for(const x of [-.52,.52]){
  box(cabin,x-.27,1.88,.12,.09,.75,.28,leather);
  box(cabin,x+.27,1.88,.12,.09,.75,.28,leather);
  for(let j=0;j<5;j++)box(cabin,x-.22+j*.11,2.34,.055,.012,.18,.012,stitchMat);
  const belt=new THREE.Mesh(new THREE.BoxGeometry(.045,.9,.035),new THREE.MeshStandardMaterial({color:0x30383d,roughness:1}));
  belt.position.set(x<0?-.79:.79,1.85,.42);belt.rotation.z=x<0?-.28:.28;cabin.add(belt);
}
// Realistic mirror housings with reflective-looking blue glass.
for(const x of [-1.28,1.28]){
  const mirrorArm=box(carModel,x*.86,1.72,-1.05,.24,.055,.12,trim);
  const mirrorCase=box(carModel,x,1.83,-1.06,.34,.2,.43,paint,true);
  box(carModel,x,1.84,-.835,.27,.13,.025,glass);
}
// Windscreen wipers and washer nozzles at the cowl.
for(const x of [-.48,.48]){
  const wiper=box(carModel,x,1.49,-1.79,.025,.025,.62,trim);
  wiper.rotation.y=x<0?-.16:.16;
  box(carModel,x,1.51,-2.05,.045,.025,.08,chrome);
}
// Footwell carpet, dead pedal and textured pedal faces.
box(cabin,0,.91,-.91,1.25,.08,.5,new THREE.MeshStandardMaterial({color:0x111518,roughness:1}));
box(pedals,-.39,.13,.02,.15,.37,.09,trim);
for(const pedal of [brakePedal,gasPedal]){
  for(let j=0;j<3;j++)box(pedals,pedal.position.x,.12+j*.07,.05,.09,.018,.012,trim);
}
// Console stitching, rotary controller and cup-holder metallic rims.
for(let i=0;i<8;i++)box(cabin,.42,1.56,.0+i*.07,.36,.009,.012,stitchMat);
const controller=new THREE.Mesh(new THREE.CylinderGeometry(.105,.105,.045,24),brushedMetal);
controller.position.set(.42,1.61,.43);cabin.add(controller);
const controllerFace=new THREE.Mesh(new THREE.CircleGeometry(.075,24),trim);
controllerFace.rotation.x=-Math.PI/2;controllerFace.position.set(.42,1.635,.43);cabin.add(controllerFace);
for(const x of [.2,.62]){
  const rim=new THREE.Mesh(new THREE.TorusGeometry(.095,.012,8,24),chrome);
  rim.rotation.x=Math.PI/2;rim.position.set(x,1.625,.15);cabin.add(rim);
}
// Steering-wheel thumb grips and multifunction buttons.
for(const x of [-.25,.25]){
  box(steeringPivot,x,-.03,.035,.12,.09,.065,trim);
  for(let j=0;j<2;j++)box(steeringPivot,x+(x<0?.025:-.025),-.03+j*.035,.075,.025,.018,.012,chrome);
}

// Batch immutable direct-child meshes in the exterior and cockpit by geometry,
// material and shadow state. Animated sub-groups (wheels, steering and pedals)
// are left untouched so their transforms continue to work normally.
function instanceDirectMeshes(parent,label){
 const batches=new Map();
 for(const child of [...parent.children]){
  if(!child.isMesh||child.children.length||Array.isArray(child.material)||child.material.transparent)continue;
  child.updateMatrix();
  const key=[
   child.geometry.uuid,child.material.uuid,
   child.castShadow?1:0,child.receiveShadow?1:0,child.renderOrder
  ].join('|');
  if(!batches.has(key)){
   batches.set(key,{
    geometry:child.geometry,material:child.material,
    cast:child.castShadow,receive:child.receiveShadow,
    renderOrder:child.renderOrder,meshes:[]
   });
  }
  batches.get(key).meshes.push(child);
 }
 let created=0,instances=0;
 batches.forEach((batch,key)=>{
  if(batch.meshes.length<2)return;
  const meshBatch=new THREE.InstancedMesh(batch.geometry,batch.material,batch.meshes.length);
  meshBatch.name=label+' batch '+created;
  meshBatch.castShadow=batch.cast;
  meshBatch.receiveShadow=batch.receive;
  meshBatch.renderOrder=batch.renderOrder;
  batch.meshes.forEach((mesh,index)=>{
   mesh.updateMatrix();
   meshBatch.setMatrixAt(index,mesh.matrix);
   parent.remove(mesh);
  });
  meshBatch.instanceMatrix.needsUpdate=true;
  meshBatch.computeBoundingSphere();
  parent.add(meshBatch);
  created++;
  instances+=batch.meshes.length;
 });
 return {batches:created,instances};
}
const carExteriorBatchStats=instanceDirectMeshes(carModel,'Car exterior');
const cockpitBatchStats=instanceDirectMeshes(cabin,'Cockpit static detail');

// Real-time planar reflection on a compact road surface beneath the car.
// A modest render target keeps the mirror effect practical on lower-end devices.
const roadReflection = new Reflector(new THREE.PlaneGeometry(9,14), {
 textureWidth: 512,
 textureHeight: 512,
 clipBias: 0.003,
 color: 0x87949b
});
roadReflection.rotation.x = -Math.PI / 2;
roadReflection.position.set(car.position.x, 0.105, car.position.z);
roadReflection.renderOrder = 1;
roadReflection.visible=false;
scene.add(roadReflection);

// Camera anchors: driver eye point and a chase camera point.
const eyePoint=new THREE.Vector3(-.12,2.0,-.62);
const lookPoint=new THREE.Vector3(-.12,1.98,-12);
const controls = document.createElement('div');
controls.className='drive-ui';
controls.innerHTML='<div class="drive-top"><div class="drive-title">CITY DRIVE <span>COCKPIT EDITION</span><button id="quality" class="quality">HIGH GRAPHICS: OFF</button></div><div class="drive-status"><span id="gear">P</span><span id="lights">LIGHTS OFF</span><div class="speed-box"><b id="speed">0</b><small>KM/H</small></div></div></div><div class="drive-bottom"><div class="control-cluster"><button data-key="ArrowLeft" class="round">◀</button><button data-key="ArrowRight" class="round">▶</button><button id="cameraMode" class="utility">COCKPIT VIEW</button></div><div class="control-cluster"><button data-key="ArrowDown" class="brake">BRAKE</button><button data-key="ArrowUp" class="accelerate">THROTTLE</button><button id="handbrake" class="utility">HANDBRAKE</button></div></div><div class="drive-help">DRAG MOUSE TO ORBIT · SCROLL TO ZOOM · WASD DRIVE · C COCKPIT · L LIGHTS · R RESET</div><div class="cockpit-actions"><button id="lightsBtn">LIGHTS</button><button id="hornBtn">HORN</button></div>';
document.body.appendChild(controls);
const speedReadout=document.querySelector('#speed');
const gearReadout=document.querySelector('#gear');
let cameraMode='third',headlightsOn=false,handbrakeOn=false;
const headlights=[];
for(const x of [-.72,.72]){const lamp=new THREE.SpotLight(0xdceeff,0,75,Math.PI/7,.35,1.5);lamp.position.set(x,1.2,-2.35);lamp.target.position.set(x,0,-22);carModel.add(lamp);carModel.add(lamp.target);headlights.push(lamp);}
let renderFrameCount=0,lastSimulationDelta=0;
const held=new Set();
// Local browser-test diagnostics. This is never exposed on the published site.
if(location.hostname==='127.0.0.1'||location.hostname==='localhost'){
 Object.defineProperty(window,'__CITY_DRIVE_DEBUG__',{
  configurable:true,
  value:()=>({
   heldKeys:Array.from(held),
   playerPosition:[carBody.position.x,carBody.position.y,carBody.position.z],
   playerVelocity:[carBody.velocity.x,carBody.velocity.y,carBody.velocity.z],
   playerQuaternion:[carBody.quaternion.x,carBody.quaternion.y,carBody.quaternion.z,carBody.quaternion.w],
   wheels:playerVehicle.wheelInfos.map(w=>({
    inContact:w.isInContact,
    rayHit:w.raycastResult.hasHit,
    suspensionLength:w.suspensionLength,
    engineForce:w.engineForce,
    brake:w.brake,
    frictionSlip:w.frictionSlip
   })),
   resetHoldSeconds,
   renderFrameCount,
   lastSimulationDelta,
   renderStats:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures},
   batching:{staticBatchCount:staticSceneBoxBatches.size,staticBoxes:Array.from(staticSceneBoxBatches.values()).reduce((sum,batch)=>sum+batch.items.length,0),trees:treeInstances.length,windows:windowInstanceCounts.reduce((sum,count)=>sum+count,0),carExterior:carExteriorBatchStats,cockpit:cockpitBatchStats,trafficVehicles:traffic.length,trafficVisualBatches:trafficBodyBatchCount,pedestrians:pedestrians.length,pedestrianBatches:pedestrianBatchCount},
   graphics:{highQuality,shadows:renderer.shadowMap.enabled,proceduralNoise:highQuality,ssao:ssaoPass.enabled,motionBlur:motionBlurPass.enabled,bloom:emissiveBloomPass.enabled,reflection:roadReflection.visible,volumetricFog:volumetricFog.visible},
   physicsBodies:physicsWorld.bodies.length
  })
 });
 Object.defineProperty(window,'__CITY_DRIVE_COLLISION_PROBE__',{
  configurable:true,
  value:runCollisionProbes
 });
}
addEventListener('keydown',e=>{if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight',' '].includes(e.key))e.preventDefault();if(e.repeat)return;if(e.key.toLowerCase()==='c')toggleCamera();if(e.key.toLowerCase()==='l')toggleLights();if(e.key.toLowerCase()==='r')resetPlayerCar();if(e.key===' ')handbrakeOn=true;held.add(e.key.toLowerCase());held.add(e.key);});
addEventListener('keyup',e=>{held.delete(e.key.toLowerCase());held.delete(e.key);if(e.key===' ')handbrakeOn=false;});
addEventListener('blur',()=>{held.clear();handbrakeOn=false;});
function toggleCamera(){
 cameraMode=cameraMode==='first'?'third':'first';
 document.querySelector('#cameraMode').textContent=cameraMode==='first'?'THIRD PERSON':'COCKPIT VIEW';
}
function toggleLights(){
 headlightsOn=!headlightsOn;
 headlights.forEach(l=>l.intensity=headlightsOn?5.5:0);
 document.querySelector('#lights').textContent=headlightsOn?'LIGHTS ON':'LIGHTS OFF';
}
document.querySelector('#cameraMode').addEventListener('click',toggleCamera);
document.querySelector('#lightsBtn').addEventListener('click',toggleLights);
document.querySelector('#handbrake').addEventListener('pointerdown',()=>handbrakeOn=true);
document.querySelector('#handbrake').addEventListener('pointerup',()=>handbrakeOn=false);
document.querySelector('#handbrake').addEventListener('pointerleave',()=>handbrakeOn=false);
document.querySelector('#hornBtn').addEventListener('click',()=>{document.querySelector('#hornBtn').textContent='BEEP!';setTimeout(()=>document.querySelector('#hornBtn').textContent='HORN',450);});
controls.querySelectorAll('button[data-key]').forEach(btn=>{
 const k=btn.dataset.key;
 const down=e=>{e.preventDefault();held.add(k);};
 const up=e=>{e.preventDefault();held.delete(k);};
 btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);
 btn.addEventListener('pointerleave',up);btn.addEventListener('pointercancel',up);
});
let steerAngle=0,highQuality=false,resetHoldSeconds=0;
function resetPlayerCar(){
 carBody.position.set(0,1.06,0);carBody.velocity.setZero();carBody.angularVelocity.setZero();
 carBody.force.setZero();carBody.torque.setZero();
 carBody.quaternion.setFromAxisAngle(new CANNON.Vec3(0,1,0),Math.PI);
 carBody.aabbNeedsUpdate=true;carBody.wakeUp();steerAngle=0;
 resetHoldSeconds=1.25;
 for(let i=0;i<4;i++){
  playerVehicle.applyEngineForce(0,i);
  playerVehicle.setBrake(0,i);
  playerVehicle.setSteeringValue(0,i);
  playerVehicle.wheelInfos[i].rotation=0;
 }
}

function runCollisionProbes(){
 const saveBody=body=>({
  position:body.position.clone(),
  quaternion:body.quaternion.clone(),
  velocity:body.velocity.clone(),
  angularVelocity:body.angularVelocity.clone(),
  force:body.force.clone(),
  torque:body.torque.clone()
 });
 const restoreBody=(body,state)=>{
  body.position.copy(state.position);
  body.quaternion.copy(state.quaternion);
  body.velocity.copy(state.velocity);
  body.angularVelocity.copy(state.angularVelocity);
  body.force.copy(state.force);
  body.torque.copy(state.torque);
  body.aabbNeedsUpdate=true;
  body.wakeUp();
 };
 const playerState=saveBody(carBody);
 const trafficStates=traffic.map(v=>saveBody(v.body));
 const trafficImpactTimers=traffic.map(v=>v.impactTimer);
 const savedControls=playerVehicle.wheelInfos.map(w=>({engineForce:w.engineForce,brake:w.brake,steering:w.steering}));
 const results={};
 const heading=new CANNON.Quaternion();
 heading.setFromAxisAngle(new CANNON.Vec3(0,1,0),Math.PI);
 try{
  held.clear();handbrakeOn=false;resetHoldSeconds=0;
  for(let i=0;i<4;i++){
   playerVehicle.applyEngineForce(0,i);
   playerVehicle.setBrake(0,i);
   playerVehicle.setSteeringValue(0,i);
  }
  traffic.forEach(v=>{v.body.velocity.setZero();v.body.angularVelocity.setZero();});

  // The hospital has a static collider at (-93, 6.5, 31), with its near
  // facade at z=42.5. The car approaches it head-on from the road-side.
  const hospitalCollider=physicsWorld.bodies.find(body=>
   body.mass===0&&Math.abs(body.position.x+93)<.01&&Math.abs(body.position.z-31)<.01
  );
  let hitHospital=false;
  const onHospitalCollision=event=>{if(event.body===hospitalCollider)hitHospital=true;};
  carBody.addEventListener('collide',onHospitalCollision);
  carBody.position.set(-93,1.06,46);
  carBody.quaternion.copy(heading);
  carBody.velocity.set(0,0,-18);
  carBody.angularVelocity.setZero();
  for(let i=0;i<30&&!hitHospital;i++)physicsWorld.step(1/60);
  carBody.removeEventListener('collide',onHospitalCollision);
  results.building={
   colliderFound:Boolean(hospitalCollider),
   collisionEvent:hitHospital,
   startZ:46,
   endZ:carBody.position.z,
   stoppedBeforeWall:carBody.position.z>43
  };

  // Place one AI traffic car ahead of the player on a clear stretch of road.
  // Both retain their real rigid-body colliders during this controlled impact.
  const target=traffic[0].body;
  let hitTraffic=false;
  const onTrafficCollision=event=>{if(event.body===target)hitTraffic=true;};
  carBody.addEventListener('collide',onTrafficCollision);
  target.position.set(-62,.91,100);
  target.quaternion.copy(heading);
  target.velocity.setZero();target.angularVelocity.setZero();
  carBody.position.set(-62,1.06,106);
  carBody.quaternion.copy(heading);
  carBody.velocity.set(0,0,-12);
  carBody.angularVelocity.setZero();
  for(let i=0;i<30&&!hitTraffic;i++)physicsWorld.step(1/60);
  carBody.removeEventListener('collide',onTrafficCollision);
  const preControllerTrafficSpeed=target.velocity.length();
  updateTrafficAI(1/60,0);
  const postControllerTrafficVelocity=[target.velocity.x,target.velocity.y,target.velocity.z];
  results.traffic={
   collisionEvent:hitTraffic,
   playerEndZ:carBody.position.z,
   trafficEndZ:target.position.z,
   trafficVelocity:[target.velocity.x,target.velocity.y,target.velocity.z],
   preControllerTrafficSpeed,
   postControllerTrafficVelocity,
   trafficImpulse:target.velocity.length()>.05,
   impactRecoveryActive:traffic[0].impactTimer>0,
   impulsePreservedAfterAI:Math.hypot(postControllerTrafficVelocity[0],postControllerTrafficVelocity[2])>.1,
   trafficMoved:Math.abs(target.position.z-100)>.05
  };
 }finally{
  restoreBody(carBody,playerState);
  traffic.forEach((v,index)=>{restoreBody(v.body,trafficStates[index]);v.impactTimer=trafficImpactTimers[index];});
  for(let i=0;i<savedControls.length;i++){
   playerVehicle.applyEngineForce(savedControls[i].engineForce,i);
   playerVehicle.setBrake(savedControls[i].brake,i);
   playerVehicle.setSteeringValue(savedControls[i].steering,i);
  }
 }
 return results;
}


// Mouse/touch orbit camera: drag to circle the supercar; wheel to zoom.
let orbitYaw=0,orbitPitch=.28,orbitRadius=11.5,dragging=false,lastPointerX=0,lastPointerY=0;
renderer.domElement.style.cursor='grab';
renderer.domElement.addEventListener('pointerdown',e=>{
 if(cameraMode!=='third')return;
 dragging=true;lastPointerX=e.clientX;lastPointerY=e.clientY;
 renderer.domElement.setPointerCapture(e.pointerId);
 renderer.domElement.style.cursor='grabbing';
});
renderer.domElement.addEventListener('pointermove',e=>{
 if(!dragging||cameraMode!=='third')return;
 const dx=e.clientX-lastPointerX,dy=e.clientY-lastPointerY;
 lastPointerX=e.clientX;lastPointerY=e.clientY;
 orbitYaw-=dx*.006;
 orbitPitch=THREE.MathUtils.clamp(orbitPitch+dy*.004,-.12,1.05);
});
function stopOrbit(e){
 dragging=false;renderer.domElement.style.cursor='grab';
 if(e.pointerId!==undefined&&renderer.domElement.hasPointerCapture(e.pointerId))renderer.domElement.releasePointerCapture(e.pointerId);
}
renderer.domElement.addEventListener('pointerup',stopOrbit);
renderer.domElement.addEventListener('pointercancel',stopOrbit);
renderer.domElement.addEventListener('wheel',e=>{
 if(cameraMode!=='third')return;
 e.preventDefault();
 orbitRadius=THREE.MathUtils.clamp(orbitRadius+e.deltaY*.012,4.8,24);
},{passive:false});

// Procedural world-space surface noise: adds subtle natural grain without image textures.
function addProceduralNoise(material){
 if(!material || !material.isMeshStandardMaterial || material.transparent) return;
 const roughness=material.roughness ?? .6;
 const metalness=material.metalness ?? 0;
 // Rough surfaces receive more visible grain; glossy paint and metal stay restrained.
 const strength=THREE.MathUtils.clamp(.012+roughness*.045-metalness*.018,.008,.065);
 material.onBeforeCompile=shader=>{
  shader.uniforms.uSurfaceNoiseStrength={value:strength};
  shader.uniforms.uSurfaceNoiseEnabled={value:highQuality?1.0:0.0};
  material.userData.surfaceNoiseUniforms??=[];
  material.userData.surfaceNoiseUniforms.push(shader.uniforms.uSurfaceNoiseEnabled);
  shader.vertexShader=shader.vertexShader.replace(
   '#include <common>',
   '#include <common>\nvarying vec3 vSurfaceNoisePosition;'
  );
  shader.vertexShader=shader.vertexShader.replace(
   '#include <worldpos_vertex>',
   '#include <worldpos_vertex>\nvSurfaceNoisePosition = worldPosition.xyz;'
  );
  shader.fragmentShader=shader.fragmentShader.replace(
   '#include <common>',
   `#include <common>
varying vec3 vSurfaceNoisePosition;
uniform float uSurfaceNoiseStrength;
uniform float uSurfaceNoiseEnabled;
float surfaceHash(vec3 p){
 p=fract(p*.3183099+vec3(.1,.2,.3));
 p*=17.0;
 return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
float surfaceNoise(vec3 p){
 vec3 i=floor(p),f=fract(p);
 f=f*f*(3.0-2.0*f);
 return mix(mix(mix(surfaceHash(i),surfaceHash(i+vec3(1,0,0)),f.x),
                mix(surfaceHash(i+vec3(0,1,0)),surfaceHash(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(surfaceHash(i+vec3(0,0,1)),surfaceHash(i+vec3(1,0,1)),f.x),
                mix(surfaceHash(i+vec3(0,1,1)),surfaceHash(i+vec3(1,1,1)),f.x),f.y),f.z);
}`
  );
  // Multi-scale procedural roughness: varies the highlight response across each surface.
  shader.fragmentShader=shader.fragmentShader.replace(
   '#include <roughnessmap_fragment>',
   `#include <roughnessmap_fragment>
if(uSurfaceNoiseEnabled>0.5){
 float roughnessBroad=surfaceNoise(vSurfaceNoisePosition*1.7);
 float roughnessGrain=surfaceNoise(vSurfaceNoisePosition*13.5);
 float roughnessVariation=(roughnessBroad-.5)*.16+(roughnessGrain-.5)*.09;
 roughnessFactor=clamp(roughnessFactor+roughnessVariation,0.045,1.0);
}`
  );
  shader.fragmentShader=shader.fragmentShader.replace(
   '#include <color_fragment>',
   `#include <color_fragment>
if(uSurfaceNoiseEnabled>0.5){
 float surfaceGrain=surfaceNoise(vSurfaceNoisePosition*2.35);
 float surfaceFine=surfaceNoise(vSurfaceNoisePosition*11.0);
 float surfaceVariation=(surfaceGrain-.5)*1.35+(surfaceFine-.5)*.32;
 diffuseColor.rgb*=1.0+surfaceVariation*uSurfaceNoiseStrength;
}`
  );
  // Derivative-based procedural bump mapping: creates fine normal detail without image files.
  shader.fragmentShader=shader.fragmentShader.replace(
   '#include <normal_fragment_maps>',
   `#include <normal_fragment_maps>
if(uSurfaceNoiseEnabled>0.5){
 float proceduralHeight=surfaceNoise(vSurfaceNoisePosition*5.2)*.72
                     +surfaceNoise(vSurfaceNoisePosition*22.0)*.28;
 vec3 noiseViewDx=dFdx(-vViewPosition);
 vec3 noiseViewDy=dFdy(-vViewPosition);
 vec3 noiseR1=cross(noiseViewDy,normal);
 vec3 noiseR2=cross(normal,noiseViewDx);
 float noiseDet=dot(noiseViewDx,noiseR1);
 float noiseSafeDet=max(abs(noiseDet),1e-5);
 vec3 noiseGradient=(sign(noiseDet)/noiseSafeDet)*
                    (dFdx(proceduralHeight)*noiseR1+dFdy(proceduralHeight)*noiseR2);
 normal=normalize(abs(noiseDet)*normal-noiseGradient*uSurfaceNoiseStrength*1.8);
}`
  );
 };
 material.customProgramCacheKey=()=> 'maviyo-procedural-noise-normal-roughness-v4-'+strength.toFixed(4);
 material.needsUpdate=true;
}
// Finalize all queued static city boxes before compiling procedural materials.
buildStaticSceneBoxBatches();

const noisyMaterials=new Set();
function setProceduralNoiseEnabled(enabled){
 noisyMaterials.forEach(material=>{
  const uniforms=material.userData.surfaceNoiseUniforms||[];
  uniforms.forEach(uniform=>{uniform.value=enabled?1.0:0.0;});
 });
}
scene.traverse(object=>{
 if(!object.isMesh) return;
 const list=Array.isArray(object.material)?object.material:[object.material];
 for(const material of list){
  if(material && !noisyMaterials.has(material)){
   noisyMaterials.add(material);
   addProceduralNoise(material);
  }
 }
});
const clock=new THREE.Clock();
document.querySelector('#quality').addEventListener('click',()=>{
 highQuality=!highQuality;
 setProceduralNoiseEnabled(highQuality);
 renderer.setPixelRatio(Math.min(devicePixelRatio,highQuality?1.6:1.0));
 renderer.shadowMap.enabled=highQuality;
 renderer.shadowMap.autoUpdate=highQuality;
 sun.shadow.needsUpdate=true;
 sun.shadow.mapSize.set(highQuality?2048:1024,highQuality?2048:1024);
 sun.shadow.radius=highQuality?7:3;
 sun.shadow.blurSamples=highQuality?16:8;
 ssaoPass.enabled=highQuality;
 motionBlurPass.enabled=highQuality;
 emissiveBloomPass.enabled=highQuality;
 roadReflection.visible=highQuality;
 volumetricFog.visible=highQuality;
 sun.shadow.needsUpdate=true;
 ssaoPass.kernelRadius=highQuality?10:6.5;
 ssaoPass.maxDistance=highQuality?.16:.11;
 scene.fog.density=highQuality?.0017:.0022;
 document.querySelector('#quality').textContent='HIGH GRAPHICS: '+(highQuality?'ON':'OFF');
});
function updateTrafficAI(dt,t){
 const lightPhase=Math.floor(t/12)%2;
 traffic.forEach(v=>{
  const b=v.body;
  const recovering=v.impactTimer>0;
  if(recovering)v.impactTimer=Math.max(0,v.impactTimer-dt);
  // Blend towards lane targets. After a collision this is deliberately gentle,
  // so physical impact velocity survives and the car recovers instead of snapping.
  const blend=Math.min(1,dt*(recovering?1.2:5.0));
  if(v.axis==='z'){
   const stopForRed=v.laneX===62&&lightPhase===1&&b.position.z>43&&b.position.z<55;
   const targetSpeed=stopForRed?0:v.speed;
   const targetLateral=THREE.MathUtils.clamp((v.laneX-b.position.x)*.8,-2,2);
   b.velocity.z+=(targetSpeed-b.velocity.z)*blend;
   b.velocity.x+=(targetLateral-b.velocity.x)*blend;
   if(b.position.z>300){b.position.z=-300;b.position.x=v.laneX;b.velocity.z=0;}
  }else{
   const stopForRed=v.laneZ===62&&lightPhase===0&&b.position.x>43&&b.position.x<55;
   const targetSpeed=stopForRed?0:v.speed;
   const targetLateral=THREE.MathUtils.clamp((v.laneZ-b.position.z)*.8,-2,2);
   b.velocity.x+=(targetSpeed-b.velocity.x)*blend;
   b.velocity.z+=(targetLateral-b.velocity.z)*blend;
   if(b.position.x>300){b.position.x=-300;b.position.z=v.laneZ;b.velocity.x=0;}
  }
 });
}

function animate(){
 requestAnimationFrame(animate);
 const dt=Math.min(clock.getDelta(),.04),t=clock.elapsedTime;
 renderFrameCount++;lastSimulationDelta=dt;
 volumetricFog.material.uniforms.uTime.value=t;
 const forward=held.has('w')||held.has('ArrowUp');
 const reverse=held.has('s')||held.has('ArrowDown');
 const left=held.has('a')||held.has('ArrowLeft');
 const right=held.has('d')||held.has('ArrowRight');
 // Rear-wheel drive, four-wheel braking and speed-sensitive front-wheel steering.
 const forwardAxis3D=carBody.quaternion.vmult(new CANNON.Vec3(0,0,1));
 const forwardAxis=new CANNON.Vec3(forwardAxis3D.x,0,forwardAxis3D.z);
 if(forwardAxis.lengthSquared()<1e-6)forwardAxis.set(0,0,1);else forwardAxis.normalize();
 const currentForwardSpeed=carBody.velocity.x*forwardAxis.x+carBody.velocity.z*forwardAxis.z;
 const resetHolding=resetHoldSeconds>0;
 const steering=(left?1:0)-(right?1:0);
 const steeringLimit=.48*THREE.MathUtils.clamp(1-Math.abs(currentForwardSpeed)/58,.38,1);
 steerAngle=THREE.MathUtils.damp(steerAngle,steering*steeringLimit,5,dt);
 playerVehicle.setSteeringValue(steerAngle,0);
 playerVehicle.setSteeringValue(steerAngle,1);
 for(let i=0;i<4;i++){
  playerVehicle.applyEngineForce(0,i);
  playerVehicle.setBrake(resetHolding?15000:0,i);
  playerVehicle.wheelInfos[i].frictionSlip=(handbrakeOn&&i>=2)?1.0:3.6;
 }
 if(forward&&!resetHolding&&currentForwardSpeed<42){
  playerVehicle.applyEngineForce(-6200,2);
  playerVehicle.applyEngineForce(-6200,3);
 }
 if(reverse&&!resetHolding){
  if(currentForwardSpeed>1.2){
   for(let i=0;i<4;i++)playerVehicle.setBrake(5200,i);
  }else if(currentForwardSpeed>-9){
   playerVehicle.applyEngineForce(3600,2);
   playerVehicle.applyEngineForce(3600,3);
  }
 }
 if(handbrakeOn){
  playerVehicle.setBrake(8500,2);
  playerVehicle.setBrake(8500,3);
 }
 updateTrafficAI(dt,t);
 // Fixed-step rigid-body simulation resolves the car, traffic and city collisions.
 physicsWorld.step(1/60,dt,4);
 if(resetHoldSeconds>0){
  resetHoldSeconds=Math.max(0,resetHoldSeconds-dt);
  carBody.velocity.x=0;carBody.velocity.z=0;
  carBody.angularVelocity.setZero();
 }
 if(carBody.position.y<-5)resetPlayerCar();
 const playerForward3D=carBody.quaternion.vmult(new CANNON.Vec3(0,0,1));
 const playerForward=new CANNON.Vec3(playerForward3D.x,0,playerForward3D.z);
 if(playerForward.lengthSquared()<1e-6)playerForward.set(0,0,1);else playerForward.normalize();
 let velocity=carBody.velocity.x*playerForward.x+carBody.velocity.z*playerForward.z;
 if(velocity>42){
  carBody.velocity.x-=playerForward.x*(velocity-42);
  carBody.velocity.z-=playerForward.z*(velocity-42);
 }
 if(velocity<-9){
  carBody.velocity.x-=playerForward.x*(velocity+9);
  carBody.velocity.z-=playerForward.z*(velocity+9);
 }
 velocity=carBody.velocity.x*playerForward.x+carBody.velocity.z*playerForward.z;
 const visualOriginOffset=carBody.quaternion.vmult(new CANNON.Vec3(0,1.03,0));
 car.position.set(carBody.position.x-visualOriginOffset.x,carBody.position.y-visualOriginOffset.y,carBody.position.z-visualOriginOffset.z);
 car.quaternion.set(carBody.quaternion.x,carBody.quaternion.y,carBody.quaternion.z,carBody.quaternion.w);
 car.updateMatrixWorld(true);
 const visualWorldQuaternion=carModel.getWorldQuaternion(new THREE.Quaternion());
 const chassisInverse=visualWorldQuaternion.clone().invert();
 for(let i=0;i<4;i++){
  playerVehicle.updateWheelTransform(i);
  const wheelTransform=playerVehicle.wheelInfos[i].worldTransform;
  const wheelWorldPosition=new THREE.Vector3(wheelTransform.position.x,wheelTransform.position.y,wheelTransform.position.z);
  wheelGroups[i].position.copy(carModel.worldToLocal(wheelWorldPosition));
  const wheelWorldQuaternion=new THREE.Quaternion(
   wheelTransform.quaternion.x,wheelTransform.quaternion.y,
   wheelTransform.quaternion.z,wheelTransform.quaternion.w
  );
  wheelGroups[i].quaternion.copy(chassisInverse.clone().multiply(wheelWorldQuaternion));
 }
 tailLampMat.emissiveIntensity=(reverse||handbrakeOn)?3.2:1.4;
 speedReadout.textContent=Math.round(Math.abs(velocity)*3.6);
 gearReadout.textContent=Math.abs(velocity)<.2?'P':velocity>0?'D':'R';
 steeringPivot.rotation.z=THREE.MathUtils.damp(steeringPivot.rotation.z,-steerAngle*1.45,8,dt);
 brakePedal.position.y=reverse?.04:.12;gasPedal.position.y=forward?.04:.12;
 updateTrafficVisuals();
 // Pedestrian strolling animation updates instanced torso, head and leg transforms.
 pedestrians.forEach(p=>{
  p.phase+=dt*5;
  p.z+=p.dir*dt*1.15;
  if(p.z>285)p.z=-285;

  pedestrianDummy.position.set(p.x,1.05,p.z);
  pedestrianDummy.rotation.set(0,0,0);
  pedestrianDummy.scale.set(1,1,1);
  pedestrianDummy.updateMatrix();
  p.torsoBatch.setMatrixAt(p.torsoIndex,pedestrianDummy.matrix);

  pedestrianDummy.position.set(p.x,1.65,p.z);
  pedestrianDummy.scale.set(.22,.25,.22);
  pedestrianDummy.updateMatrix();
  pedestrianHeadBatch.setMatrixAt(p.headIndex,pedestrianDummy.matrix);

  for(let side=0;side<2;side++){
   pedestrianDummy.position.set(p.x+(side===0?-.13:.13),.38,p.z);
   pedestrianDummy.rotation.set(Math.sin(p.phase+side*Math.PI)*.55,0,0);
   pedestrianDummy.scale.set(1,1,1);
   pedestrianDummy.updateMatrix();
   pedestrianLegBatch.setMatrixAt(p.legIndices[side],pedestrianDummy.matrix);
  }
 });
 pedestrianTorsoBatches.forEach(batch=>{batch.instanceMatrix.needsUpdate=true;});
 pedestrianHeadBatch.instanceMatrix.needsUpdate=true;
 pedestrianLegBatch.instanceMatrix.needsUpdate=true;
 const phase=Math.floor(t/12)%2;
 signalHeads.forEach(signal=>setSignal(signal.lamps,signal.axis==='z'?(phase===0?2:0):(phase===1?2:0)));
 // Aircraft rolls along the runway, lifts off, loops overhead and returns to land.
 planeProgress=(planeProgress+dt*.035)%1;
 if(planeProgress<.55){
  plane.position.set(-70+planeProgress*260,1.7,-5);
  plane.rotation.y=Math.PI/2;
 }else{
  const p=(planeProgress-.55)/.45;
  plane.position.set(75-Math.sin(p*Math.PI)*90,1.7+Math.sin(p*Math.PI)*32,-5+Math.sin(p*Math.PI)*90);
  plane.rotation.y=Math.PI/2+p*Math.PI*2;
 }
 if(cameraMode==='first'){
  const eye=carModel.localToWorld(eyePoint.clone());
  const look=carModel.localToWorld(lookPoint.clone());
  camera.position.copy(eye);camera.lookAt(look);camera.fov=72;
 }else{
  const visualYaw=car.rotation.y+carModel.rotation.y;
  const yaw=visualYaw+orbitYaw;
  const horizontal=Math.cos(orbitPitch)*orbitRadius;
  const orbitOffset=new THREE.Vector3(Math.sin(yaw)*horizontal,Math.sin(orbitPitch)*orbitRadius+1.2,Math.cos(yaw)*horizontal);
  const desired=car.position.clone().add(orbitOffset);
  camera.position.lerp(desired,dragging ? .32 : .12);
  camera.lookAt(car.position.x,car.position.y+1.05,car.position.z);camera.fov=48;
 }
 camera.updateProjectionMatrix();
 // Increase temporal blur smoothly with speed while keeping low-speed ghosting restrained.
 motionBlurPass.uniforms['damp'].value = THREE.MathUtils.lerp(0.78, 0.92, THREE.MathUtils.clamp(Math.abs(velocity)/42,0,1));
 volumetricFog.worldToLocal(volumetricFog.material.uniforms.uCameraLocal.value.copy(camera.position));
 roadReflection.position.set(car.position.x, 0.105, car.position.z);
 roadReflection.rotation.z = 0;
 roadReflection.rotation.y = car.rotation.y+carModel.rotation.y;
 renderer.info.reset();
 composer.render();
}
animate();
addEventListener('resize',()=>{
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 renderer.setSize(innerWidth,innerHeight);
 renderer.setPixelRatio(Math.min(devicePixelRatio,highQuality?1.6:1.0));
 composer.setSize(innerWidth,innerHeight);
});
