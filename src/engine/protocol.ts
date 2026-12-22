import type { Region, Settings } from './types';

export type Stage = 'load' | 'scan' | 'track' | 'render' | 'encode';

/** Messages from the page to the worker. */
export type Request =
  | { type: 'init' }
  | { type: 'analyze-image'; id: string; file: File; settings: Settings }
  | { type: 'render-image'; id: string; regions: Region[]; settings: Settings }
  | { type: 'drop-image'; id: string }
  | { type: 'video'; id: string; file: File; settings: Settings }
  | { type: 'cancel'; id: string };

export interface Progress {
  type: 'progress';
  id: string;
  stage: Stage;
  done: number;
  total: number;
  /** Frames per second over the recent window, when meaningful. */
  rate?: number;
  /** Seconds left, when it can be estimated. */
  eta?: number;
}

/** Messages from the worker to the page. */
export type Response =
  | { type: 'ready'; backend: 'webgpu' | 'wasm'; threads: number }
  | { type: 'load-progress'; loaded: number; total: number }
  | Progress
  | { type: 'preview'; id: string; bitmap: ImageBitmap; regions?: number }
  /** Per-frame coverage for the strip: 1 where a head is covered. `final` replaces everything sent before. */
  | { type: 'coverage'; id: string; offset: number; total: number; hits: Uint8Array; final?: boolean }
  | { type: 'video-info'; id: string; width: number; height: number; fps: number; frames: number; duration: number; backend: string }
  | {
      type: 'analyzed';
      id: string;
      width: number;
      height: number;
      regions: Region[];
      /** Downscaled original for the review step; never leaves the device. */
      bitmap: ImageBitmap;
      downscaled: boolean;
    }
  | {
      type: 'done';
      id: string;
      file: File;
      /** Heads covered (photo) or frames that needed covering (video). */
      covered: number;
      frames?: number;
      /** Most heads in a single frame (video). */
      maxHeads?: number;
      warnings: string[];
    }
  | { type: 'error'; id?: string; message: string }
  | { type: 'canceled'; id: string };
