import * as THREE from 'three';
import { mat, setMetalEnv, solid, windowMat } from './materials';
import { lookAtHour, type LookPreset } from '../sim/look';

// 사실적 겉모습 설정(A-1 → 2-7 → 시간대 순환): 화면 처리·조명·안개·하늘·별·후처리를 "그 시각의 빛"(sim/look.ts)대로 만든다.
// 영상 8단계 중 ⑤조명 ⑥안개 ⑧후처리를 맡는다(날씨는 아직 없음). 시간이 흐르면 setHour로 모든 값을 새로 맞춘다.
export interface LookOptions { shadowSize: number }
export const LOOK_DEFAULT: LookOptions = { shadowSize: 1024 };

/** 하늘 공의 색을 칠한다: 꼭대기→중간→지평선→땅, 해(밤엔 달) 쪽으로 번짐 */
function paintSky(geo: THREE.SphereGeometry, p: LookPreset) {
  const pos = geo.attributes.position;
  let attr = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!attr) { attr = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3); geo.setAttribute('color', attr); }
  const top = new THREE.Color(p.sky.top), mid = new THREE.Color(p.sky.mid), hor = new THREE.Color(p.sky.horizon), gnd = new THREE.Color(p.sky.ground);
  const sunCol = new THREE.Color(p.sun.color);
  const sd = new THREE.Vector3(...p.sun.pos).normalize();
  const d = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
    if (d.y >= 0) {
      const t = Math.min(1, d.y * 2.2);
      if (t < 0.5) c.copy(hor).lerp(mid, t * 2); else c.copy(mid).lerp(top, (t - 0.5) * 2);
    } else c.copy(hor).lerp(gnd, Math.min(1, -d.y * 4));
    const cosS = Math.max(0, d.dot(sd));
    const k = (Math.pow(cosS, 5) * 0.45 + Math.pow(cosS, 220) * 1.6) * p.sunGlow;
    c.r += sunCol.r * k; c.g += sunCol.g * k; c.b += sunCol.b * k;
    attr.setXYZ(i, c.r, c.g, c.b);
  }
  attr.needsUpdate = true;
}

export interface LookHandle {
  /** 하늘 공·별: 카메라를 따라다니게 매 프레임 위치를 맞춘다 */
  sky: THREE.Object3D;
  /** 그 시각(시)의 빛으로 모두 바꾼다. 거의 같은 시각이면 건너뛴다 */
  setHour(hour: number): void;
  /** 화질 단계의 postFx에 따라 화면 효과를 켜고 끈다: none=끔, basic=색 입히기+가장자리 어둡힘, full=+필름 입자 */
  setPostFx(level: 'none' | 'basic' | 'full'): void;
}

let current: LookHandle | null = null;
/** 화질 단계 쪽(main)이 모양 설정과 따로 불러도 되게 마지막 설정에 연결해 둔다 */
export function setPostFx(level: 'none' | 'basic' | 'full') { current?.setPostFx(level); }

const rgba = (hex: number, a: number) => `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a.toFixed(3)})`;

export function applyLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hour: number, opts: LookOptions = LOOK_DEFAULT): LookHandle {
  const p0 = lookAtHour(hour);
  // 화면 처리: 영화 같은 톤 매핑(밝은 곳이 하얗게 날아가지 않게)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  // 그림자 켜기·종류·해상도는 화질 단계(engine/quality.ts)가 정한다

  // ⑥ 안개 + 배경(하늘 공이 못 덮는 먼 곳은 지평선 빛)
  scene.background = new THREE.Color(p0.sky.horizon);
  scene.fog = new THREE.Fog(p0.fog.color, p0.fog.near, p0.fog.far);

  // 하늘: 눈에 보이는 큰 공(위 반구만) + 별 + 금속 반사용으로 구운 지도
  const skyGeo = new THREE.SphereGeometry(110, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.15);
  const skyMesh = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyMesh.renderOrder = 1000; // 맨 나중에: 이미 그려진 땅·집 뒤는 깊이 검사로 건너뛰어 그리기 비용이 거의 없다
  // 별: 하늘 위쪽에 300개의 점. 밤에만 보인다(세기는 stars)
  const starPos = new Float32Array(300 * 3);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 300; i++) {
    const y = 0.12 + rnd() * 0.88, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - y * y) * 105;
    starPos.set([Math.cos(a) * r, y * 105, Math.sin(a) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = 1001;
  const skyRoot = new THREE.Group();
  skyRoot.add(skyMesh, stars);
  scene.add(skyRoot);

  const probe = new THREE.Scene();
  const probeGeo = new THREE.SphereGeometry(50, 24, 16);
  probe.add(new THREE.Mesh(probeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget: THREE.WebGLRenderTarget | null = null;
  let envHour = -99;
  const bakeEnv = (p: LookPreset, h: number) => {
    paintSky(probeGeo, p);
    const next = pmrem.fromScene(probe, 0.04);
    setMetalEnv(next.texture); // 검·황동 반사용
    envTarget?.dispose();
    envTarget = next;
    envHour = h;
  };

  // ⑤ 조명: 하늘빛 + 해(낮은 해일수록 따뜻하고 그림자가 길다, 밤엔 달빛)
  const hemi = new THREE.HemisphereLight(p0.hemi.sky, p0.hemi.ground, p0.hemi.intensity);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(p0.sun.color, p0.sun.intensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.shadowSize, opts.shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -30; sc.right = sc.top = 30; sc.far = 100;
  scene.add(sun);
  // 우물 옆 등불: 그림자 없는 작은 점 불빛(밤·새벽·해 질 녘에 켜짐, 낮엔 꺼짐)
  const lamp = new THREE.PointLight(p0.lantern.color, 0, 16, 2);
  lamp.position.set(1.6, 1.4, 9.8);
  scene.add(lamp);
  const post = solid(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 8), mat('wood', 1, 2));
  post.position.set(1.6, 0.65, 9.8);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
  bulb.position.copy(lamp.position);
  scene.add(post, bulb);

  // ⑧ 후처리: 그래픽 카드 부담 없는 화면 덮개 3겹 (색 입히기 · 가장자리 어둡힘 · 필름 입자)
  const box = document.createElement('div');
  box.id = 'postfx';
  box.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  const layer = (css: string) => { const e = document.createElement('div'); e.style.cssText = 'position:absolute;inset:0;' + css; box.appendChild(e); return e; };
  const gradeEl = layer('mix-blend-mode:overlay');
  const vigEl = layer('');
  const grain = layer('mix-blend-mode:overlay');
  const gc = document.createElement('canvas');
  gc.width = gc.height = 96;
  const gx = gc.getContext('2d')!, gi = gx.createImageData(96, 96);
  for (let i = 0; i < gi.data.length; i += 4) { const n = 90 + Math.random() * 90; gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = n; gi.data[i + 3] = 255; }
  gx.putImageData(gi, 0, 0);
  grain.style.backgroundImage = `url(${gc.toDataURL()})`;
  renderer.domElement.parentElement?.appendChild(box);

  let lastHour = -99;
  const handle: LookHandle = {
    sky: skyRoot,
    setHour(h) {
      if (Math.abs(h - lastHour) < 0.004 && lastHour !== -99) return;
      lastHour = h;
      const p = lookAtHour(h);
      renderer.toneMappingExposure = p.exposure;
      (scene.background as THREE.Color).set(p.sky.horizon);
      const fog = scene.fog as THREE.Fog;
      fog.color.set(p.fog.color); fog.near = p.fog.near; fog.far = p.fog.far;
      paintSky(skyGeo, p);
      starMat.opacity = p.stars;
      stars.visible = p.stars > 0.01;
      hemi.color.set(p.hemi.sky); hemi.groundColor.set(p.hemi.ground); hemi.intensity = p.hemi.intensity;
      sun.color.set(p.sun.color); sun.intensity = p.sun.intensity; sun.position.set(...p.sun.pos);
      lamp.color.set(p.lantern.color); lamp.intensity = p.lantern.intensity;
      bulb.visible = p.lantern.intensity > 0.5;
      windowMat.color.set(p.windowColor);
      gradeEl.style.background = rgba(p.grade.color, p.grade.alpha);
      vigEl.style.background = `radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(8,6,5,${p.grade.vignette.toFixed(3)}) 100%)`;
      grain.style.opacity = String(p.grade.grain);
      if (Math.abs(h - envHour) >= 1) bakeEnv(p, h); // 반사 지도는 1시간 이상 흘렀을 때만 다시 굽는다(비용 절약)
    },
    setPostFx(level) {
      box.style.display = level === 'none' ? 'none' : '';
      grain.style.display = level === 'full' ? '' : 'none';
    },
  };
  bakeEnv(p0, hour); // 재질이 만들어지기 전에 먼저(금속 재질이 만들어질 때 붙임)
  handle.setHour(hour);
  current = handle;
  return handle;
}
