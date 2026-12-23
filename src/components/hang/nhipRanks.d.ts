export interface RankHandle {
  ready: Promise<void>;
  finished: Promise<string>;
  stop(): void;
  resume(): void;
  skip(): void;
  destroy(): void;
}
/** rank đi từ 1 (Sắt) đến 8 (Kim Cương). */
export const NhipRanks: {
  names: string[];
  labels: string[];
  mount(canvas: HTMLCanvasElement, rank: number, size?: number, light?: boolean): RankHandle;
  promote(canvas: HTMLCanvasElement, target: number, size?: number): RankHandle;
  destroy(canvas: HTMLCanvasElement): void;
};
