import * as THREE from 'three';
import type { QualitySettings } from '../sim/quality';
import { inShadowRange, snapShadowCenter, type V3 } from '../sim/shadowFit';

/**
 * 해 그림자가 플레이어를 따라다니게 한다 (R-011). 빛의 색·세기·방향은 look.ts(아트팀 몫)의 값을 그대로 쓰고,
 * "그림자를 어디까지, 어느 정밀도로 그리나"만 바꾼다.
 */
export class SunShadow {
  private readonly sun: THREE.DirectionalLight;
  private readonly offset: THREE.Vector3; // 대상 → 해 (look.ts에서 정한 방향과 거리)

  constructor(scene: THREE.Scene) {
    let found: THREE.DirectionalLight | undefined;
    scene.traverse((o) => { if (!found && (o as THREE.DirectionalLight).isDirectionalLight && o.castShadow) found = o as THREE.DirectionalLight; });
    if (!found) throw new Error('그림자를 만드는 해(DirectionalLight)가 장면에 없습니다');
    this.sun = found;
    this.offset = this.sun.position.clone().sub(this.sun.target.position);
    scene.add(this.sun.target); // 대상을 옮기면 반영되도록 장면에 넣는다
  }

  /** 매 프레임, 그리기 전에 호출 */
  follow(x: number, z: number, s: QualitySettings): void {
    const c = snapShadowCenter([x, 0, z], this.offset.toArray() as V3, s.shadowRange, s.shadowMapSize);
    this.sun.target.position.set(...c);
    this.sun.position.set(...c).add(this.offset);
    const cam = this.sun.shadow.camera;
    const half = s.shadowRange / 2;
    if (cam.right !== half) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.updateProjectionMatrix();
    }
  }

  /** 시험·확인용: 지금 범위와, 그 지점이 범위 안인지 */
  state(x: number, z: number) {
    const range = this.sun.shadow.camera.right * 2;
    const center = this.sun.target.position.toArray() as V3;
    return { range, center, covers: inShadowRange([x, 0, z], center, this.offset.toArray() as V3, range) };
  }
}
