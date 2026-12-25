import type { FaceDetector, ImageSegmenter } from '@mediapipe/tasks-vision';
// Ruta directa: el paquete no exporta su carpeta wasm. Vite los publica con la app, sin depender de otra web.
import wasmLoaderPath from '../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url';
import wasmBinaryPath from '../../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url';

const MODELS = '/assets/modes/story/models';

let loading: Promise<{ detector: FaceDetector; segmenter: ImageSegmenter }> | null = null;

/** Buscador de caras y recorte del fondo. Son unos 10 MB: solo se descargan al hacerse un selfie. */
export function loadFaceModels() {
  loading ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const files = { wasmLoaderPath, wasmBinaryPath };
    const detector = await vision.FaceDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${MODELS}/face.tflite`, delegate: 'CPU' },
      runningMode: 'IMAGE',
    });
    const segmenter = await vision.ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetPath: `${MODELS}/person.tflite`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
    return { detector, segmenter };
  })().catch((err) => {
    loading = null; // Se puede volver a intentar
    throw err;
  });
  return loading;
}
