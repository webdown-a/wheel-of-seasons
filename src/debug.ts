import type { Experience } from './core/Experience';
import type { CatAct } from './characters/Cat';

/** 仅在 ?debug 时挂载：冻结行为，近景检查各动作姿态 */
export function installDebug(e: Experience) {
  const api = {
    poses(a: CatAct, b: CatAct, opts: { speedA?: number; speedB?: number; dist?: number; view?: 'side' | 'top' | 'front' } = {}) {
      const [black, white] = e.cats.cats;
      e.cats.update = (dt) => {
        for (const [c, o, sp] of [[black, white, opts.speedA ?? 0], [white, black, opts.speedB ?? 0]] as const) {
          c.target = null;
          c.desiredSpeed = 0;
          c.speed = sp;
          c.update(dt, o, 0);
          c.pos.set(c === black ? 3 : 4.4, 4);
          c.heading = Math.PI / 2;
          c.root.position.set(c.pos.x, 0, c.pos.y);
          c.root.rotation.y = c.heading;
        }
      };
      black.snapAct(a);
      white.snapAct(b);
      const ctl = e.camera.controls;
      ctl.minDistance = 0.3;
      ctl.maxPolarAngle = 1.55;
      ctl.target.set(3.7, 0.25, 4);
      const d = opts.dist ?? 2.4;
      const v = opts.view ?? 'side';
      e.grass.mesh.visible = false;
      e.flowers.mesh.visible = false;
      if (v === 'side') e.camera.camera.position.set(3.7, 0.75, 4 + d);
      else if (v === 'top') e.camera.camera.position.set(3.7, d * 1.1, 4 + d * 0.6);
      else e.camera.camera.position.set(3.7 + d, 0.6, 4.3);
      ctl.update();
    },
    noBloom() {
      e.renderer.composer?.passes.forEach((p, i) => i === 1 && (p.enabled = false));
    },
  };
  (window as unknown as { __dbg: typeof api }).__dbg = api;
}
