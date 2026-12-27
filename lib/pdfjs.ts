'use client';

import * as pdfjsLib from 'pdfjs-dist';
import { pdfWorkerSrc } from './offline-assets';

/**
 * Tarayıcı için yapılandırılmış pdfjs (PDF → UDF istemci tarafında çalışır).
 *
 * Worker, kütüphane sürümüyle **birebir aynı** olmalıdır (`pdfjsLib.version`):
 * webde jsDelivr'den, masaüstünde uygulamayla gelen kopyadan yüklenir.
 */
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerSrc(pdfjsLib.version);

export { pdfjsLib };
