import { downloadZip } from 'client-zip';
import type { Request, Response, Stage } from '../engine/protocol';
import { DEFAULT_SETTINGS, type Region, type Settings } from '../engine/types';
import { haptic } from './haptics';
import { canShareFiles, isIOS } from './platform';

export type JobKind = 'photo' | 'video';
export type JobState = 'waiting' | 'scanning' | 'review' | 'tracking' | 'rendering' | 'done' | 'error' | 'canceled';

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|3gp|mts|m2ts|ts)$/i;
const PHOTO_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;

export function kindOf(f: File): JobKind | null {
  if (f.type.startsWith('video/') || VIDEO_EXT.test(f.name)) return 'video';
  if (f.type.startsWith('image/') || PHOTO_EXT.test(f.name)) return 'photo';
  return null;
}

let seq = 0;

export class Job {
  readonly id = crypto.randomUUID();
  readonly no = ++seq;
  readonly name: string;
  state = $state<JobState>('waiting');
  stage = $state<Stage | null>(null);
  done = $state(0);
  total = $state(0);
  rate = $state(0);
  eta = $state<number | undefined>(undefined);

  width = $state(0);
  height = $state(0);
  fps = $state(0);
  frames = $state<number | undefined>(undefined);
  duration = $state(0);
  /** Photo: regions in original pixels. Edited in review. */
  regions = $state<Region[]>([]);
  /** Indices of regions the visitor switched off in review. */
  off = $state<number[]>([]);
  heads = $state<number | undefined>(undefined);
  maxHeads = $state<number | undefined>(undefined);
  covered = $state<number | undefined>(undefined);

  review = $state.raw<ImageBitmap | null>(null);
  preview = $state.raw<ImageBitmap | null>(null);
  coverage = $state.raw<Uint8Array>(new Uint8Array(0));
  output = $state.raw<File | null>(null);
  warnings = $state<string[]>([]);
  error = $state<string | null>(null);
  downscaled = $state(false);
  saved = $state(false);

  constructor(
    readonly file: File,
    readonly kind: JobKind,
    public settings: Settings,
  ) {
    this.name = file.name || (kind === 'photo' ? 'photo' : 'video');
  }

  get active(): Region[] {
    return this.regions.filter((_, i) => !this.off.includes(i));
  }

  get running(): boolean {
    return this.state === 'scanning' || this.state === 'tracking' || this.state === 'rendering';
  }
}

export interface ModelState {
  state: 'idle' | 'loading' | 'ready' | 'error';
  loaded: number;
  total: number;
  backend: 'webgpu' | 'wasm' | null;
  threads: number;
  error: string | null;
}

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export class Engine {
  model = $state<ModelState>({ state: 'idle', loaded: 0, total: 0, backend: null, threads: 1, error: null });
  jobs = $state<Job[]>([]);
  selectedId = $state<string | null>(null);
  settings = $state<Settings>({ ...DEFAULT_SETTINGS });
  /** Polite screen-reader announcements for milestones. */
  announcement = $state('');
  offlineReady = $state(false);
  /** A save problem to show beside the primary action. */
  notice = $state('');
  /** iPhone and iPad save through the share sheet into Photos. */
  readonly toPhotos = isIOS;

  private worker: Worker | null = null;

  get selected(): Job | null {
    return this.jobs.find((j) => j.id === this.selectedId) ?? this.jobs.find((j) => j.running) ?? this.jobs.at(-1) ?? null;
  }

  get inReview(): Job[] {
    return this.jobs.filter((j) => j.state === 'review');
  }

  get finished(): Job[] {
    return this.jobs.filter((j) => j.state === 'done' && j.output);
  }

  get busy(): boolean {
    return this.jobs.some((j) => j.running || (j.state === 'waiting' && j.kind === 'video'));
  }

  /** Seconds left across the board: the footer total that must add up to the rows. */
  get totalLeft(): number {
    return this.jobs.reduce((n, j) => n + (this.leftFor(j) ?? 0), 0);
  }

  /** A row's time left; queued videos are estimated from the current rate. */
  leftFor(j: Job): number | undefined {
    if (j.running) return j.eta;
    if (j.state === 'waiting' && j.kind === 'video') {
      const runner = this.jobs.find((x) => x.running && x.kind === 'video' && x.rate > 0);
      if (runner && j.frames) return (j.frames / runner.rate) * 2.4;
    }
    return undefined;
  }

  start(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<Response>) => this.onMessage(e.data);
    this.worker.onerror = () => {
      this.model = { ...this.model, state: 'error', error: 'The detector stopped unexpectedly. Reload the page.' };
    };
    this.model = { ...this.model, state: 'loading' };
    this.send({ type: 'init' });
  }

  private send(req: Request): void {
    this.start();
    this.worker!.postMessage(req);
  }

  private job(id?: string): Job | undefined {
    return id ? this.jobs.find((j) => j.id === id) : undefined;
  }

  add(files: Iterable<File>): { added: number; skipped: string[] } {
    const skipped: string[] = [];
    let added = 0;
    for (const f of files) {
      const kind = kindOf(f);
      if (!kind) {
        skipped.push(f.name);
        continue;
      }
      const job = new Job(f, kind, $state.snapshot(this.settings));
      this.jobs.push(job);
      added++;
      if (kind === 'photo') this.send({ type: 'analyze-image', id: job.id, file: f, settings: job.settings });
      else this.send({ type: 'video', id: job.id, file: f, settings: job.settings });
      if (added === 1) this.selectedId = job.id;
    }
    if (added) {
      haptic('tap');
      this.announce(`${added} ${added === 1 ? 'file' : 'files'} added.`);
    }
    return { added, skipped };
  }

  /** Destroy and save every photo waiting in review. */
  renderPhotos(): void {
    for (const j of this.inReview) {
      j.state = 'rendering';
      j.settings = $state.snapshot(this.settings);
      this.send({ type: 'render-image', id: j.id, regions: $state.snapshot(j.active), settings: j.settings });
    }
  }

  toggleRegion(j: Job, i: number): void {
    j.off = j.off.includes(i) ? j.off.filter((x) => x !== i) : [...j.off, i];
    haptic('tick');
  }

  addRegion(j: Job, r: Region): void {
    j.regions = [...j.regions, r];
    haptic('tick');
  }

  cancel(j: Job): void {
    this.send({ type: 'cancel', id: j.id });
  }

  remove(j: Job): void {
    if (j.running || j.state === 'waiting') this.cancel(j);
    if (j.state === 'review') this.send({ type: 'drop-image', id: j.id });
    j.review?.close();
    j.preview?.close();
    this.jobs = this.jobs.filter((x) => x !== j);
    if (this.selectedId === j.id) this.selectedId = null;
  }

  /** Run a finished or stopped file again with the current settings. */
  retry(j: Job): void {
    this.remove(j);
    this.add([j.file]);
  }

  /**
   * Must run straight from a tap: the share sheet needs the user's gesture,
   * so nothing here awaits before calling it.
   */
  save(j: Job): void {
    if (!j.output) return;
    this.notice = '';
    if (this.toPhotos && canShareFiles([j.output])) {
      this.shareToPhotos([j]);
      return;
    }
    download(j.output);
    j.saved = true;
  }

  /** A separate Share action; on iPhone Save already is the share sheet. */
  canShare(j: Job): boolean {
    return !this.toPhotos && !!j.output && canShareFiles([j.output]);
  }

  private shareToPhotos(jobs: Job[]): void {
    navigator.share({ files: jobs.map((j) => j.output!) }).then(
      () => {
        for (const j of jobs) j.saved = true;
        haptic('success');
      },
      (e: unknown) => {
        if ((e as Error)?.name === 'AbortError') return;
        this.notice = 'The share sheet could not open. Use Save to Photos on each row.';
        haptic('error');
      },
    );
  }

  async share(j: Job): Promise<void> {
    if (!j.output) return;
    try {
      await navigator.share({ files: [j.output] });
      j.saved = true;
    } catch {
      /* dismissed */
    }
  }

  async saveAll(): Promise<void> {
    const done = this.finished;
    if (done.length === 1) return this.save(done[0]);
    this.notice = '';
    if (this.toPhotos) {
      // One share sheet for everything: "Save N Items" puts them all in Photos.
      const todo = done.filter((j) => !j.saved);
      const batch = todo.length ? todo : done;
      if (canShareFiles(batch.map((j) => j.output!))) this.shareToPhotos(batch);
      else this.notice = 'Too many files to hand over at once. Use Save to Photos on each row.';
      return;
    }
    // Photos go into one zip; videos are too large to bundle and save one by one.
    const photos = done.filter((j) => j.kind === 'photo');
    const videos = done.filter((j) => j.kind === 'video');
    if (photos.length > 1) {
      const blob = await downloadZip(photos.map((j) => ({ name: j.output!.name, input: j.output!, lastModified: new Date(0) }))).blob();
      download(new File([blob], 'anonymized-photos.zip', { type: 'application/zip' }));
      for (const j of photos) j.saved = true;
    } else photos.forEach((j) => this.save(j));
    videos.forEach((j) => this.save(j));
  }

  private announce(text: string): void {
    this.announcement = text;
  }

  private onMessage(m: Response): void {
    switch (m.type) {
      case 'load-progress':
        this.model = { ...this.model, state: 'loading', loaded: m.loaded, total: m.total };
        return;
      case 'ready':
        this.model = { ...this.model, state: 'ready', backend: m.backend, threads: m.threads, error: null };
        return;
      case 'progress': {
        const j = this.job(m.id);
        if (!j || j.state === 'canceled') return;
        const prevStage = j.stage;
        j.stage = m.stage;
        j.done = m.done;
        j.total = m.total;
        j.rate = m.rate ?? 0;
        j.eta = m.eta;
        if (m.stage === 'scan' || m.stage === 'load') j.state = j.kind === 'photo' && j.state === 'review' ? 'review' : 'scanning';
        else if (m.stage === 'track') j.state = 'tracking';
        else if (m.stage === 'render' || m.stage === 'encode') j.state = 'rendering';
        if (prevStage !== m.stage && j.kind === 'video') {
          if (m.stage === 'track') haptic('tick');
          this.announce(`${j.name}: ${m.stage === 'scan' ? 'scanning' : m.stage === 'track' ? 'linking frames' : 'rendering'}.`);
        }
        return;
      }
      case 'video-info': {
        const j = this.job(m.id);
        if (!j) return;
        j.width = m.width;
        j.height = m.height;
        j.fps = m.fps;
        j.frames = m.frames;
        j.duration = m.duration;
        return;
      }
      case 'coverage': {
        const j = this.job(m.id);
        if (!j) return;
        if (m.final) j.coverage = m.hits;
        else {
          const next = new Uint8Array(Math.max(m.total, j.coverage.length));
          next.set(j.coverage.subarray(0, Math.min(j.coverage.length, next.length)));
          next.set(m.hits, m.offset);
          j.coverage = next;
        }
        return;
      }
      case 'preview': {
        const j = this.job(m.id);
        if (!j) {
          m.bitmap.close();
          return;
        }
        if (m.regions != null && j.state === 'scanning') j.maxHeads = Math.max(j.maxHeads ?? 0, m.regions);
        const old = j.preview;
        j.preview = m.bitmap;
        old?.close();
        return;
      }
      case 'analyzed': {
        const j = this.job(m.id);
        if (!j) {
          m.bitmap.close();
          return;
        }
        j.width = m.width;
        j.height = m.height;
        j.regions = m.regions;
        j.heads = m.regions.length;
        j.review = m.bitmap;
        j.downscaled = m.downscaled;
        j.state = 'review';
        j.stage = null;
        if (!m.regions.length) {
          haptic('warn');
          this.announce(`${j.name}: no heads found. Check it by eye.`);
        } else this.announce(`${j.name}: ${m.regions.length} ${m.regions.length === 1 ? 'head' : 'heads'} found. Ready to review.`);
        return;
      }
      case 'done': {
        const j = this.job(m.id);
        if (!j) return;
        j.output = m.file;
        j.covered = m.covered;
        if (m.maxHeads != null) j.maxHeads = m.maxHeads;
        if (j.kind === 'photo') j.heads = m.covered;
        j.warnings = m.warnings;
        j.state = 'done';
        j.stage = null;
        j.eta = undefined;
        haptic('success');
        this.announce(`${j.name} is anonymized and ready to save.`);
        return;
      }
      case 'canceled': {
        const j = this.job(m.id);
        if (j) {
          j.state = 'canceled';
          j.eta = undefined;
        }
        return;
      }
      case 'error': {
        const j = this.job(m.id);
        haptic('error');
        if (!j) {
          this.model = { ...this.model, state: 'error', error: m.message };
          return;
        }
        j.state = 'error';
        j.error = m.message;
        j.eta = undefined;
        this.announce(`${j.name}: ${m.message}`);
        return;
      }
    }
  }
}

export const engine = new Engine();
