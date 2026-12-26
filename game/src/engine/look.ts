import * as THREE from 'three';
import { mat, setMetalEnv, solid, windowMat } from './materials';
import type { LookPreset } from '../sim/look';

// 사실적 겉모습 설정(A-1 → 2-7): 화면 처리·조명·안개·하늘·후처리를 견본 설정(sim/look.ts)대로 만든다.
// 영상 8단계 중 ⑤조명 ⑥안개 ⑧후처리를 맡는다(날씨는 아직 없음).
export interface LookOptions { shadowSize: number }
export const LOOK_DEFAULT: LookOptions = { shadowSize: 1024 };

/** 하늘 공의 색을 칠한다: 꼭대기→중간→지평선→땅, 해 쪽으로 번짐 */
function paintSky(geo: THREE.SphereGeometry, p: LookPreset) {
  const pos = geo.attributes.position, colors: number[] = [];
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
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
}

export interface LookHandle {
  /** 하늘 공: 카메라를 따라다니게 매 프레임 위치를 맞춘다 */
  sky: THREE.Object3D;
  /** 화질 단계의 postFx에 따라 화면 효과를 켜고 끈다: none=끔, basic=색 입히기+가장자리 어둡힘, full=+필름 입자 */
  setPostFx(level: 'none' | 'basic' | 'full'): void;
}

let current: LookHandle | null = null;
/** 화질 단계 쪽(main)이 모양 설정과 따로 불러도 되게 마지막 설정에 연결해 둔다 */
export function setPostFx(level: 'none' | 'basic' | 'full') { current?.setPostFx(level); }

export function applyLook(renderer: THREE.WebGLRenderer, scene: THREE.Scene, p: LookPreset, opts: LookOptions = LOOK_DEFAULT): LookHandle {
  // 화면 처리: 영화 같은 톤 매핑(밝은 곳이 하얗게 날아가지 않게)
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = p.exposure;
  // 그림자 켜기·종류·해상도는 화질 단계(engine/quality.ts)가 정한다

  // ⑥ 안개: 멀리 있는 것을 지평선 빛깔로 녹인다
  scene.background = new THREE.Color(p.sky.horizon);
  scene.fog = new THREE.Fog(p.fog.color, p.fog.near, p.fog.far);

  // 하늘: 눈에 보이는 큰 공 + 금속 반사용으로 한 번 구운 지도
  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(110, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.15), // 위 반구만(땅 아래는 안 보임)
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  paintSky(skyMesh.geometry as THREE.SphereGeometry, p);
  skyMesh.renderOrder = 1000; // 맨 나중에: 이미 그려진 땅·집 뒤는 깊이 검사로 건너뛰어 그리기 비용이 거의 없다
  scene.add(skyMesh);
  const probe = new THREE.Scene();
  const pg = new THREE.SphereGeometry(50, 24, 16);
  paintSky(pg, p);
  probe.add(new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pmrem = new THREE.PMREMGenerator(renderer);
  setMetalEnv(pmrem.fromScene(probe, 0.04).texture); // 검·황동 반사용. 먼저 불러야 한다(재질이 만들어질 때 붙임)
  pmrem.dispose();

  // ⑤ 조명: 하늘빛(차갑게) + 해(낮은 해일수록 따뜻하고 그림자가 길다)
  scene.add(new THREE.HemisphereLight(p.hemi.sky, p.hemi.ground, p.hemi.intensity));
  const sun = new THREE.DirectionalLight(p.sun.color, p.sun.intensity);
  sun.position.set(...p.sun.pos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(opts.shadowSize, opts.shadowSize);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -30; sc.right = sc.top = 30; sc.far = 100;
  scene.add(sun);
  if (p.lantern.on) {
    // 우물 옆 등불: 그림자 없는 작은 점 불빛 (화질 낮음에서도 부담이 작다)
    const lamp = new THREE.PointLight(p.lantern.color, p.lantern.intensity, 16, 2);
    lamp.position.set(1.6, 1.4, 9.8);
    scene.add(lamp);
    const post = solid(new THREE.CylinderGeometry(0.04, 0.05, 1.3, 8), mat('wood', 1, 2));
    post.position.set(1.6, 0.65, 9.8);
    scene.add(post);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
    bulb.position.copy(lamp.position);
    scene.add(bulb);
  }
  windowMat.color.set(p.windowColor);

  // ⑧ 후처리: 그래픽 카드 부담 없는 화면 덮개 3겹 (색 입히기 · 가장자리 어둡힘 · 필름 입자)
  const box = document.createElement('div');
  box.id = 'postfx';
  box.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  const layer = (css: string) => { const e = document.createElement('div'); e.style.cssText = 'position:absolute;inset:0;' + css; box.appendChild(e); return e; };
  layer(`background:${p.grade.color};mix-blend-mode:overlay`);
  const v = p.grade.vignette;
  layer(`background:radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(8,6,5,${v}) 100%)`);
  const grain = layer(`opacity:${p.grade.grain};mix-blend-mode:overlay`);
  const gc = document.createElement('canvas');
  gc.width = gc.height = 96;
  const gx = gc.getContext('2d')!, gi = gx.createImageData(96, 96);
  for (let i = 0; i < gi.data.length; i += 4) { const n = 90 + Math.random() * 90; gi.data[i] = gi.data[i + 1] = gi.data[i + 2] = n; gi.data[i + 3] = 255; }
  gx.putImageData(gi, 0, 0);
  grain.style.backgroundImage = `url(${gc.toDataURL()})`;
  renderer.domElement.parentElement?.appendChild(box);

  const handle: LookHandle = {
    sky: skyMesh,
    setPostFx(level) {
      box.style.display = level === 'none' ? 'none' : '';
      grain.style.display = level === 'full' ? '' : 'none';
    },
  };
  current = handle;
  return handle;
}
