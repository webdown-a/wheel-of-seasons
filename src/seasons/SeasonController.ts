import { Color } from 'three';
import { SEASON_PRESETS, type SeasonParams, type SeasonPreset } from './SeasonPresets';
import type { TimeState } from '../core/TimeManager';
import { lerp, smoothstep } from '../core/math';

export interface SeasonState {
  seasonIndex: number;
  nextSeasonIndex: number;
  progress: number;
  blend: number;
}

type Key = keyof SeasonParams;

function cloneParams(p: SeasonParams): SeasonParams {
  const out: Record<string, unknown> = {};
  for (const k in p) {
    const v = (p as unknown as Record<string, unknown>)[k];
    out[k] = v instanceof Color ? v.clone() : v;
  }
  return out as unknown as SeasonParams;
}

/**
 * 统一季节控制：当前季节（含季内演变）与下一季节起点按 blend 插值。
 * 在 progress=1 时结果恰好等于下一季 base，与下一季 progress=0 衔接连续。
 */
export class SeasonController {
  readonly presets = SEASON_PRESETS;
  readonly params: SeasonParams;
  readonly state: SeasonState = { seasonIndex: 0, nextSeasonIndex: 1, progress: 0, blend: 0 };
  /** 四季各自的当前影响权重（用于环境音交叉渐变等） */
  readonly weights = [1, 0, 0, 0];
  private evolved: SeasonParams;
  private keys: Key[];

  constructor() {
    this.params = cloneParams(SEASON_PRESETS[0].base);
    this.evolved = cloneParams(SEASON_PRESETS[0].base);
    this.keys = Object.keys(this.params) as Key[];
  }

  current(): SeasonPreset {
    return this.presets[this.state.seasonIndex];
  }

  update(t: TimeState) {
    const s = this.state;
    s.seasonIndex = t.seasonIndex;
    s.nextSeasonIndex = t.nextSeasonIndex;
    s.progress = t.progress;
    s.blend = t.blend;

    const cur = this.presets[t.seasonIndex];
    const next = this.presets[t.nextSeasonIndex];
    const e = smoothstep(0, cur.evolveEnd, t.progress);

    const P = this.params as unknown as Record<string, number | Color>;
    const E = this.evolved as unknown as Record<string, number | Color>;
    const B = cur.base as unknown as Record<string, number | Color>;
    const L = cur.late as unknown as Record<string, number | Color | undefined>;
    const N = next.base as unknown as Record<string, number | Color>;

    for (const k of this.keys) {
      const b = B[k];
      const l = L[k] ?? b;
      if (b instanceof Color) {
        (E[k] as Color).copy(b).lerp(l as Color, e);
        (P[k] as Color).copy(E[k] as Color).lerp(N[k] as Color, t.blend);
      } else {
        const ev = lerp(b as number, l as number, e);
        E[k] = ev;
        P[k] = lerp(ev, N[k] as number, t.blend);
      }
    }

    this.weights.fill(0);
    this.weights[t.seasonIndex] += 1 - t.blend;
    this.weights[t.nextSeasonIndex] += t.blend;
  }
}
