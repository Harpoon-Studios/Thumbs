import { colors } from './skins';
import * as T from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { config, type State } from '@thumbs/simulation';

function stadium(scene: T.Scene) {
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), new T.MeshStandardMaterial({color}));
    mesh.position.set(x,y,z);
    scene.add(mesh);
  }
  box(0,-.15,0,8,.3,8,0x577cae);
  for (const x of [-4,4]) {
    for (const z of [-4,4]) {
      box(x,.9,z,.25,1.8,.25,0x151e39);
      box(x,1.35,z,.4,.85,.4,0xffb340);
    }
    for (const y of [.5,1,1.5]) {
      const color = y === 1 ? 0xfff5dc : 0xf43c47;
      box(x,y,0,.06,.06,8,color);
      box(0,y,x,8,.06,.06,color);
    }
  }
  const sprite = document.createElement('canvas');
  sprite.width = 48;
  sprite.height = 80;
  const ctx = sprite.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.beginPath();
  ctx.roundRect(4, 3, 40, 75, [20, 20, 7, 7]);
  ctx.fill();
  ctx.fillStyle = '#939393';
  ctx.beginPath();
  ctx.roundRect(12, 10, 24, 28, 10);
  ctx.fill();
  ctx.strokeStyle = '#444';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#657080';
  ctx.fillRect(4, 59, 40, 10);
  const texture = new T.CanvasTexture(sprite);
  texture.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshBasicMaterial({map:texture, alphaTest:.5, side:T.DoubleSide});
  const crowd = new T.InstancedMesh(new T.PlaneGeometry(.41,.68), material, 8*8*24);
  const pose = new T.Object3D();
  const fans = Array.from({length:crowd.count}, (_, index) => {
    const angle = Math.floor(index/192)*Math.PI/4;
    const x = (index%24-11.5)*.43;
    const row = Math.floor(index/24)%8;
    const radius = 10.5 + row*.36;
    crowd.setColorAt(index, new T.Color([0xec655c,0x7896ff,0xefb850,0x3da2ae,0xc786de][index%5]));
    return {
      x: radius*Math.sin(angle)+x*Math.cos(angle),
      z: radius*Math.cos(angle)-x*Math.sin(angle),
      y: row*.62-.2,
      angle, phase: index*2.39996, speed: .09+(index*37%31)*.004
    };
  });
  scene.add(crowd);
  return (tick:number, amplitude: number) => {
    fans.forEach((fan,index) => {
      const wave = Math.sin(tick*fan.speed+fan.phase) * amplitude;
      pose.position.set(fan.x,fan.y+.1*wave,fan.z);
      pose.rotation.set(0,fan.angle,.14*wave);
      pose.updateMatrix();
      crowd.setMatrixAt(index,pose.matrix);
    });
    crowd.instanceMatrix.needsUpdate = true;
  };
}

export const impactDuration = 450;

export async function arena(hud: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  const view = renderer.domElement;
  view.className = 'arena';
  hud.before(view);
  const scene = new T.Scene();
  scene.background = new T.Color(0x111932);
  scene.fog = new T.Fog(0x111932,7,22);
  const camera = new T.PerspectiveCamera(55,1,.1,35);
  scene.add(new T.HemisphereLight(0xfff8ef,0x9faad9,2));
  // Split each light across opposite sides of the ring to balance both views.
  for (const side of [-1, 1]) {
    const key = new T.DirectionalLight(0xffe2bb, 1.4);
    key.position.set(-3 * side, 6, 2 * side);
    const fill = new T.DirectionalLight(0xffffff, 0.75);
    fill.position.set(2 * side, 1, 4 * side);
    scene.add(key, fill);
  }
  const crowd = stadium(scene);
  const asset = await new GLTFLoader().loadAsync('/thumb.glb');
  const fighters = [0,1].map(i => {
    const model = clone(asset.scene);
    model.traverse(node => {
      if (!(node instanceof T.Mesh)) return;
      node.material = node.material.clone();
      const palette: Record<string,number> = {
        Wrap:0x16213d, Stripe:0xffebbe, Nail:i ? 0xc4fff7 : 0xffe3b7
      };
      node.material.color.set(palette[node.material.name] ?? (i ? 0x25d6ca : 0xff913c));
    });
    scene.add(model);
    const shadow = new T.Mesh(new T.CircleGeometry(.65,32),
      new T.MeshBasicMaterial({color:0x162449,transparent:true,opacity:.38}));
    shadow.rotation.x = -Math.PI/2;
    scene.add(shadow);
    const mixer = new T.AnimationMixer(model);
    return {model,shadow,mixer};
  });

  const applied = [-1, -1];
  let resultStart: number | undefined;
  let pinStart = -1;
  let pinAmount = 0;
  let lastTick = 0;
  let victim = -1;
  const dialogueAngle = Math.PI / 4;
  const panDuration = 650;
  let pan = 0;
  let lastFrame = performance.now();
  let footer = 0;
  let crop = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  return (state: State, dialogue?: { animate: boolean; footer: number }, slot = 0, skins = [0, 1]) => {
    fighters.forEach(({model}, i) => {
      if (applied[i] === skins[i]) return;
      applied[i] = skins[i];
      model.traverse(node => {
        if (node instanceof T.SkinnedMesh && !['Wrap', 'Stripe', 'Nail'].includes(node.material.name)) {
          node.material.color.set(colors[skins[i]]);
        }
      });
    });
    const won = state.result === 'p1' || state.result === 'p2';
    const now = performance.now();
    resultStart = won ? resultStart ?? now : undefined;
    const elapsed = resultStart === undefined ? 0 : now - resultStart;
    const delay = reducedMotion.matches ? 0 : impactDuration;
    const finished = won && elapsed >= delay;
    const impact = won && !finished ? elapsed / delay : 0;
    const w = hud.clientWidth, h = hud.clientHeight;
    if (!w || !h) return;
    const pixelRatio = renderer.getPixelRatio();
    if (view.width !== Math.floor(w * pixelRatio) || view.height !== Math.floor(h * pixelRatio)) {
      renderer.setSize(w, h, false);
    }
    const deltaTime = Math.min(now - lastFrame, 100);
    lastFrame = now;
    if (dialogue) {
      footer = dialogue.footer;
      crop = footer ? 110 : 0;
    }
    const target = dialogue?.animate ? 1 : 0;
    pan = Math.max(0, Math.min(1, pan + (target ? 1 : -1) * deltaTime / panDuration));
    const blend = pan * pan * (3 - 2 * pan);
    const bottom = footer * blend;
    const height = Math.max(1, h - bottom - crop * blend);
    renderer.setViewport(0, bottom, w, height);
    camera.aspect = w/height;
    const normalFov = Math.max(50, 48 * h / w);
    const teachingFov = Math.max(43, 38 / camera.aspect);
    camera.fov = T.MathUtils.lerp(normalFov, teachingFov, blend);
    camera.updateProjectionMatrix();
    const resultSeconds = Math.max(0, elapsed - delay) / 1000;
    const celebrating = finished && !reducedMotion.matches;
    const orbitPeriod = 18;
    const orbit = celebrating ? resultSeconds * 2 * Math.PI / orbitPeriod : 0;
    const angle = slot * Math.PI + dialogueAngle * blend + orbit;
    const depth = finished ? 6.3 : 5.65 - .35 * Math.sin(Math.PI * impact);
    camera.position.set(
      .48 * Math.cos(angle) + depth * Math.sin(angle),
      2.65 + 1.05 * blend,
      depth * Math.cos(angle) - .48 * Math.sin(angle)
    );
    camera.lookAt(0, 1.33 - .25 * blend, 0);
    const tick = state.tick + impact * 7;

    if (state.players.some(p => p.action === 'locked' && p.remaining > config.lock-4)) {
      camera.position.y += .045*Math.sin(tick*2);
    }
    crowd(tick + (celebrating ? resultSeconds * config.hz : 0), celebrating ? 2 : 1);
    if (tick < lastTick || tick === 0) {
      victim = -1;
      pinStart = -1;
      pinAmount = 0;
      lastTick = tick;
    }
    const delta = tick-lastTick;
    lastTick = tick;
    const pinned = state.players.findIndex(p => p.action === 'pinned');
    if (pinned !== -1 && victim !== pinned) {
      victim = pinned;
      pinStart = tick;
    }
    if (finished) {
      pinAmount = 0;
      victim = -1;
    } else if (pinned !== -1) pinAmount = Math.min(1,(tick-pinStart+1)/7);
    else {
      pinAmount = Math.max(0,pinAmount-delta/6);
      if (!pinAmount) victim = -1;
    }
    const contact = pinAmount*pinAmount*(3-2*pinAmount);
    state.players.forEach((p,i) => {
      const {model,shadow,mixer} = fighters[i];
      const side = i ? 1 : -1;

      const winner = state.result === (i ? 'p2' : 'p1');
      const pose = p.action === 'slam' ? 'tap' : p.action;
      const clipName = finished ? (winner ? 'Victory' : 'Defeat') : ({
        tapping:'Tap',tap:'Tap',slamming:'Slam',locked:'Locked',
        pinned:'Struggle',pinning:'Pin',clash:'Rebound',lifting:'Rebound',reset:'Rebound',raised:'Idle'
      })[pose];
      const clip = asset.animations.find(c => c.name === clipName)!;
      const action = mixer.clipAction(clip);
      mixer.stopAllAction();
      action.play();
      const frame = pose === 'tap' ? config.tap : pose === 'tapping' ? config.tap-p.remaining :
        p.action === 'slamming' ? config.slam-p.remaining : p.action === 'clash' ? config.clash-p.remaining : tick;
      action.time = Math.min(frame/config.hz,clip.duration-.0001);
      if (!['tap','tapping','slamming','clash'].includes(pose)) action.time = (tick/config.hz)%clip.duration;
      if (finished) {
        action.weight = 1;
        action.time = resultSeconds % clip.duration;
      } else if (p.action === 'reset' && contact > 0) {
        const previous = mixer.clipAction(asset.animations.find(c => c.name === (i === victim ? 'Struggle' : 'Pin'))!);
        previous.play();
        previous.time = (tick/config.hz)%previous.getClip().duration;
        previous.weight = contact;
        action.weight = 1-contact;
        action.time = (config.reset-p.remaining)/config.hz;
      } else if (p.action === 'pinned' && contact < 1) {
        const tap = mixer.clipAction(asset.animations.find(c => c.name === 'Tap')!);
        tap.play();
        tap.time = tap.getClip().duration-.0001;
        tap.weight = 1-contact;
        action.weight = contact;
      } else action.weight = 1;
      mixer.update(0);
      const lift = finished ? 0 : p.action === 'slamming' ? .75*Math.sin(Math.PI*p.remaining/config.slam) :
        p.action === 'tapping' ? .35*p.remaining/config.tap :
        ['raised','lifting','reset','clash'].includes(p.action) ? .45 : 0;
      const facing = Math.atan2(-side*.98,side*.91);
      const reach = !finished && p.action === 'slamming' ? .14*(1-p.remaining/config.slam) : 0;
      const distance = 1-reach-contact*(i === victim ? .12 : .19);
      model.position.set(side*.98*distance,0,-side*.91*distance);
      model.rotation.set(i === victim ? contact*Math.PI/2 : 0,facing,0,'YXZ');
      model.scale.setScalar(.73);
      const bounds = new T.Box3().setFromObject(model, true);
      model.position.y = lift*(1-contact)-bounds.min.y+(i === victim ? 0 : contact*.46);
      shadow.position.set(model.position.x,.012,model.position.z);
    });
    renderer.render(scene,camera);
  };
}
