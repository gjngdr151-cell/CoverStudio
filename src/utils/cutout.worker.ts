import { autoCutout, floodOrGlobalCutout, manualBgCutout, type CutoutOptions, type RgbaColor } from './cutout';

type CutoutTargetColor = { r: number; g: number; b: number };

type WorkerRequest =
  | { type: 'auto'; rgba: ArrayBuffer; w: number; h: number; options: CutoutOptions }
  | { type: 'manual'; rgba: ArrayBuffer; w: number; h: number; preset: 'white' | 'black'; tolerance: number; feather: number; globalMode: boolean }
  | { type: 'flood'; rgba: ArrayBuffer; mask: ArrayBuffer; w: number; h: number; seeds: [number, number][]; targetColor: CutoutTargetColor | CutoutTargetColor[]; options: CutoutOptions };

type WorkerResponse =
  | { ok: true; mask: ArrayBuffer; palette?: RgbaColor[]; detectedColor?: RgbaColor }
  | { ok: false; error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse, transfer?: Transferable[]) => void;
};

scope.onmessage = (event) => {
  try {
    const task = event.data;
    let mask: Uint8ClampedArray;
    let palette: RgbaColor[] | undefined;
    let detectedColor: RgbaColor | undefined;

    if (task.type === 'auto') {
      const result = autoCutout(new Uint8ClampedArray(task.rgba), task.w, task.h, task.options);
      mask = result.mask;
      palette = result.palette;
      detectedColor = result.detectedColor;
    } else if (task.type === 'manual') {
      mask = manualBgCutout(
        new Uint8ClampedArray(task.rgba),
        task.w,
        task.h,
        task.preset,
        task.tolerance,
        task.feather,
        task.globalMode
      );
    } else {
      mask = floodOrGlobalCutout(
        new Uint8ClampedArray(task.rgba),
        new Uint8ClampedArray(task.mask),
        task.w,
        task.h,
        task.seeds,
        task.targetColor,
        task.options
      );
    }

    const response = {
      ok: true as const,
      mask: mask.buffer as ArrayBuffer,
      ...(palette ? { palette } : {}),
      ...(detectedColor ? { detectedColor } : {}),
    };
    scope.postMessage(response, [response.mask]);
  } catch (error) {
    scope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Cutout worker failed',
    });
  }
};
