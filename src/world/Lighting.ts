import { DirectionalLight, Group, HemisphereLight, Vector3 } from 'three';
import type { SeasonParams } from '../seasons/SeasonPresets';
import type { WorldUniforms } from '../shaders/common';

const DEG = Math.PI / 180;

/** 主方向光 + 半球光 + 机位补光；同步写入草地等自定义着色器的共享 uniform */
export class Lighting {
  readonly group = new Group();
  readonly sun = new DirectionalLight(0xffffff, 3);
  readonly fill = new DirectionalLight(0xffffff, 0.5);
  readonly hemi = new HemisphereLight(0xffffff, 0x222222, 0.6);
  readonly sunDir = new Vector3();

  constructor(private world: WorldUniforms) {
    this.group.add(this.sun, this.sun.target, this.fill, this.fill.target, this.hemi);
    this.fill.position.set(2, 6, 14);
  }

  update(p: SeasonParams) {
    const el = p.sunElevation * DEG;
    const az = p.sunAzimuth * DEG;
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    this.sun.position.copy(this.sunDir).multiplyScalar(30);
    this.sun.color.copy(p.sunColor);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.copy(p.hemiSky);
    this.hemi.groundColor.copy(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity * 1.6;
    this.fill.color.copy(p.hemiSky);
    this.fill.intensity = p.fillIntensity;

    const u = this.world;
    u.uSunDir.value.copy(this.sunDir);
    u.uSunColor.value.copy(p.sunColor);
    u.uSunIntensity.value = p.sunIntensity;
    u.uHemiSky.value.copy(p.hemiSky);
    u.uHemiGround.value.copy(p.hemiGround);
    u.uHemiIntensity.value = p.hemiIntensity;
  }
}
