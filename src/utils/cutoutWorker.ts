import {
  autoCutout,
  floodOrGlobalCutout,
  manualBgCutout,
  type CutoutOptions,
  type RgbaColor,
} from './cutout';

export type CutoutTask =
  | { type: 'auto'; rgba: Uint8ClampedArray; w: number; h: number; options: CutoutOptions }
  | { type: 'manual'; rgba: Uint8ClampedArray; w: number; h: number; preset: 'white' | 'black'; tolerance: number; feather: number; globalMode: boolean }
  | { type: 'flood'; rgba: Uint8ClampedArray; mask: Uint8ClampedArray; w: number; h: number; seeds: [number, number][]; targetColor: CutoutTargetColor | CutoutTargetColor[]; options: CutoutOptions };

export interface CutoutTaskResult {
  mask: Uint8ClampedArray;
  palette?: RgbaColor[];
  detectedColor?: RgbaColor;
}

type CutoutTargetColor = { r: number; g: number; b: number };

type WorkerRequest =
  | { type: 'auto'; rgba: ArrayBuffer; w: number; h: number; options: CutoutOptions }
  | { type: 'manual'; rgba: ArrayBuffer; w: number; h: number; preset: 'white' | 'black'; tolerance: number; feather: number; globalMode: boolean }
  | { type: 'flood'; rgba: ArrayBuffer; mask: ArrayBuffer; w: number; h: number; seeds: [number, number][]; targetColor: CutoutTargetColor | CutoutTargetColor[]; options: CutoutOptions };

type WorkerResponse =
  | { ok: true; mask: ArrayBuffer; palette?: RgbaColor[]; detectedColor?: RgbaColor }
  | { ok: false; error: string };

function runSynchronously(task: CutoutTask): CutoutTaskResult {
  if (task.type === 'auto') {
    return autoCutout(task.rgba, task.w, task.h, task.options);
  }
  if (task.type === 'manual') {
    return {
      mask: manualBgCutout(task.rgba, task.w, task.h, task.preset, task.tolerance, task.feather, task.globalMode),
    };
  }
  return {
    mask: floodOrGlobalCutout(task.rgba, task.mask, task.w, task.h, task.seeds, task.targetColor, task.options),
  };
}

function abortError(): Error {
  return new DOMException('Cutout task was cancelled', 'AbortError');
}

/**
 * Runs only pure pixel-mask calculations off the UI thread.
 * Source arrays are copied before transfer, so React history and preview buffers
 * remain attached and unchanged. Unsupported WebViews transparently use the
 * exact same synchronous algorithms.
 */
export function runCutoutTask(task: CutoutTask, signal?: AbortSignal): Promise<CutoutTaskResult> {
  if (signal?.aborted) return Promise.reject(abortError());
  if (typeof Worker === 'undefined') {
    return Promise.resolve(runSynchronously(task));
  }

  let worker: Worker;
  try {
    worker = new Worker(new URL('./cutout.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return Promise.resolve(runSynchronously(task));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
      callback();
    };
    const fallback = () => {
      finish(() => {
        try {
          resolve(runSynchronously(task));
        } catch (error) {
          reject(error);
        }
      });
    };
    const onAbort = () => finish(() => reject(abortError()));

    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (!response || response.ok !== true) {
        fallback();
        return;
      }
      finish(() => resolve({
        mask: new Uint8ClampedArray(response.mask),
        ...(response.palette ? { palette: response.palette } : {}),
        ...(response.detectedColor ? { detectedColor: response.detectedColor } : {}),
      }));
    };
    worker.onerror = () => fallback();

    try {
      const rgba = new Uint8ClampedArray(task.rgba);
      let request: WorkerRequest;
      const transfers: Transferable[] = [rgba.buffer];
      if (task.type === 'auto') {
        request = { ...task, rgba: rgba.buffer as ArrayBuffer };
      } else if (task.type === 'manual') {
        request = { ...task, rgba: rgba.buffer as ArrayBuffer };
      } else {
        const mask = new Uint8ClampedArray(task.mask);
        transfers.push(mask.buffer);
        request = {
          ...task,
          rgba: rgba.buffer as ArrayBuffer,
          mask: mask.buffer as ArrayBuffer,
        };
      }
      worker.postMessage(request, transfers);
    } catch {
      fallback();
    }
  });
}
