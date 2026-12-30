'use client';

import { IS_DESKTOP_BUILD } from '@/lib/desktop';
import { useRef, useState, type DragEvent } from 'react';
import { ConvertProgressOverlay } from '@/components/ConvertProgressOverlay';
import { track } from '@/lib/analytics';
import { downloadBlob } from '@/lib/job-client';
import { useJobConversion } from '@/lib/use-job-conversion';

type Target = 'pdf' | 'docx' | 'udf';
type Source = 'udf' | 'pdf' | 'docx';

const MAX_LOCAL_BYTES = 10 * 1024 * 1024;

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.readAsDataURL(file);
  });
}

export function ConvertClient() {
  const [source, setSource] = useState<Source>('udf');
  const [files, setFiles] = useState<File[]>([]);
  const [target, setTarget] = useState<Target>('pdf');
  const [ocrEnabled, setOcrEnabled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const dragDepth = useRef(0);
  const { overlay, runServer, runClient, cancel, closeOverlay } =
    useJobConversion();
  const locked = Boolean(overlay);

  /** UDF → PDF/DOCX/UDF (sunucu kuyruğu). Tek dosyada doğrudan, çokluda ZIP. */
  const convertUdf = async (): Promise<void> => {
    if (files.length === 1) {
      const file = files[0];
      const base = file.name.replace(/\.udf$/i, '') || 'belge';
      const { blob } = await runServer({
        format: target,
        udf: await readAsBase64(file),
      });
      downloadBlob(blob, `${base}.${target}`);
      setMessage(`1 belge ${target.toUpperCase()} olarak indirildi.`);
      return;
    }
    const items = await Promise.all(
      files.map(async (file) => ({
        name: file.name,
        udf: await readAsBase64(file),
      })),
    );
    const { blob, fileName } = await runServer({ format: target, items });
    downloadBlob(blob, fileName || `udf-${target}.zip`);
    setMessage(`${files.length} belge ${target.toUpperCase()} olarak indirildi.`);
  };

  /** PDF/DOCX → UDF (tarayıcıda; PDF'te isteğe bağlı OCR). */
  const convertLocal = async (): Promise<void> => {
    for (const file of files) {
      if (file.size > MAX_LOCAL_BYTES) {
        throw new Error(`${file.name}: 10 MB sınırı aşıldı.`);
      }
    }
    const single = files.length === 1;
    const isDocx = source === 'docx';
    const { blob, fileName } = await runClient(
      files,
      ocrEnabled,
      isDocx ? 'docx' : 'pdf',
    );
    const fallbackName = single
      ? `${files[0].name.replace(isDocx ? /\.docx$/i : /\.pdf$/i, '') || 'belge'}.udf`
      : isDocx
        ? 'docx-udf.zip'
        : 'pdf-udf.zip';
    downloadBlob(blob, fileName || fallbackName);
    setMessage(
      isDocx
        ? `${files.length} DOCX UDF'e çevrildi.`
        : `${files.length} PDF UDF'e çevrildi${ocrEnabled ? ' (OCR açık)' : ''}.`,
    );
  };

  const convert = async (): Promise<void> => {
    if (files.length === 0) {
      setMessage(
        source === 'udf'
          ? 'En az bir .udf dosyası seçin.'
          : source === 'pdf'
            ? 'En az bir .pdf dosyası seçin.'
            : 'En az bir .docx dosyası seçin.',
      );
      return;
    }
    setMessage(null);
    const format = source === 'udf' ? target : 'udf';
    const batch = files.length > 1;
    track('convert-submit', { format, batch });
    try {
      if (source === 'udf') await convertUdf();
      else await convertLocal();
      track('convert-done', { format, batch });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Dönüştürme başarısız.';
      if (message.includes('iptal edildi')) {
        track('convert-cancel', { format, batch });
      } else if (message.toLocaleLowerCase('tr-TR').includes('kuyruk dolu')) {
        track('queue-full');
      } else {
        track('convert-error', { format, batch });
      }
      setMessage(message);
    }
  };

  const isPdf = source === 'pdf';
  const isDocx = source === 'docx';
  const isLocal = source !== 'udf';
  const subtitle = isPdf
    ? `PDF dosyalarını doğrudan UDF’e çevirin (${IS_DESKTOP_BUILD ? 'bilgisayarınızda' : 'tarayıcıda'} çalışır; taranmış belgeler için OCR).`
    : isDocx
      ? `DOCX dosyalarını doğrudan UDF’e çevirin (${IS_DESKTOP_BUILD ? 'bilgisayarınızda' : 'tarayıcıda'} çalışır; kalın/italik, tab durakları ve tablolar korunur).`
      : 'Birden çok .udf dosyasını PDF, DOCX veya UDF olarak dönüştürüp tek ZIP hâlinde indirin.';
  const accept = isPdf
    ? '.pdf,application/pdf'
    : isDocx
      ? '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : '.udf,application/udf';
  const fileInputLabel = isPdf
    ? 'PDF dosyaları seç'
    : isDocx
      ? 'DOCX dosyaları seç'
      : 'UDF dosyaları seç';
  const fileButtonLabel = isPdf
    ? 'PDF Dosyaları Seç'
    : isDocx
      ? 'DOCX Dosyaları Seç'
      : 'UDF Dosyaları Seç';

  /** Sürükle-bırak: kaynağa uyan dosyalar listeye eklenir (SPEC §9.85). */
  const sourceExt = isPdf ? '.pdf' : isDocx ? '.docx' : '.udf';
  const hasFiles = (event: DragEvent<HTMLDivElement>) =>
    Array.from(event.dataTransfer?.types ?? []).includes('Files');
  const onFormDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (locked || !hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDropActive(true);
  };
  const onFormDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (locked || !hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const onFormDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (locked || !hasFiles(event)) return;
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDropActive(false);
  };
  const onFormDrop = (event: DragEvent<HTMLDivElement>) => {
    if (locked || !hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDropActive(false);
    const dropped = Array.from(event.dataTransfer?.files ?? []);
    const accepted = dropped.filter((file) =>
      file.name.toLowerCase().endsWith(sourceExt),
    );
    if (accepted.length === 0) {
      setMessage(`Yalnız ${sourceExt} dosyası bırakılabilir.`);
      return;
    }
    setFiles((current) => [...current, ...accepted]);
    setMessage(
      dropped.length > accepted.length
        ? `${accepted.length} dosya eklendi; yalnız ${sourceExt} kabul edilir.`
        : null,
    );
  };

  return (
    <>
      <div className="udf-editor-root">
        <h1 className="page-title">Belge Dönüştürücü</h1>
        <p className="page-subtitle">{subtitle}</p>

        <div
          className={dropActive ? 'convert-form is-drop-target' : 'convert-form'}
          aria-busy={locked}
          onDragEnter={onFormDragEnter}
          onDragOver={onFormDragOver}
          onDragLeave={onFormDragLeave}
          onDrop={onFormDrop}
        >
          {dropActive && (
            <div className="convert-drop-overlay" role="status" aria-live="polite">
              <strong>Dosyaları buraya bırakın</strong>
              <span className="udf-field-hint">Yalnız {sourceExt} kabul edilir</span>
            </div>
          )}
          <label className="udf-field">
            <span className="udf-field-label">Kaynak</span>
            <select
              className="udf-select"
              value={source}
              disabled={locked}
              onChange={(event) => {
                const next = event.target.value as Source;
                setSource(next);
                setFiles([]);
                setMessage(null);
                if (next !== 'udf') setTarget('udf');
              }}
            >
              <option value="udf">UDF → PDF / DOCX / UDF</option>
              <option value="pdf">PDF → UDF</option>
              <option value="docx">DOCX → UDF</option>
            </select>
          </label>

          <div className="convert-actions">
            <button
              type="button"
              className="udf-btn"
              disabled={locked}
              onClick={() => inputRef.current?.click()}
            >
              {fileButtonLabel}
            </button>
            <span className="udf-field-hint">
              {files.length > 0
                ? `${files.length} dosya seçildi`
                : 'Henüz dosya seçilmedi'}
            </span>
            <input
              ref={inputRef}
              type="file"
              accept={accept}
              multiple
              hidden
              disabled={locked}
              aria-label={fileInputLabel}
              onChange={(event) => {
                setFiles(Array.from(event.target.files ?? []));
                event.target.value = '';
              }}
            />
          </div>

          <label className="udf-field">
            <span className="udf-field-label">Hedef format</span>
            <select
              className="udf-select"
              value={isLocal ? 'udf' : target}
              disabled={isLocal || locked}
              onChange={(event) => setTarget(event.target.value as Target)}
            >
              {isLocal ? (
                <option value="udf">UDF</option>
              ) : (
                <>
                  <option value="pdf">PDF</option>
                  <option value="docx">DOCX</option>
                  <option value="udf">UDF (yeniden paketle)</option>
                </>
              )}
            </select>
          </label>

          {isPdf && (
            <label className="udf-checkbox">
              <input
                type="checkbox"
                checked={ocrEnabled}
                disabled={locked}
                onChange={(event) => setOcrEnabled(event.target.checked)}
              />
              <span>
                Taranmış PDF (OCR) — metinsiz sayfaları Türkçe OCR ile oku
              </span>
            </label>
          )}

          <div className="convert-actions">
            <button
              type="button"
              className="udf-btn udf-btn-primary"
              disabled={locked}
              onClick={() => void convert()}
            >
              {locked &&
              (overlay?.stage === 'queued' || overlay?.stage === 'running')
                ? 'Dönüştürülüyor…'
                : files.length === 1
                  ? 'Dönüştür ve indir'
                  : 'ZIP olarak indir'}
            </button>
          </div>

          {message && <p className="udf-field-hint">{message}</p>}
        </div>
      </div>

      {overlay && (
        <ConvertProgressOverlay
          state={overlay}
          onCancel={() => void cancel()}
          onClose={closeOverlay}
        />
      )}
    </>
  );
}
