'use client';

import { useState } from 'react';
import Link from 'next/link';
import { UdfEditor, type UdfEditorPort } from 'udf-editor';
import { ConvertProgressOverlay } from '@/components/ConvertProgressOverlay';
import { track, trackEditorButtonClick } from '@/lib/analytics';
import { useJobConversion } from '@/lib/use-job-conversion';
import {
  buildTemplateHtml,
  clampPartyCount,
  CLOSURE_REASONS,
  type ClosureReason,
  digitsOnly,
  lettersOnly,
  MAX_PARTIES,
  MOOT_RESULT,
  templateFields,
} from '@/lib/template-builder';
import {
  findSiteTemplate,
  TEMPLATE_CASE_TYPES,
  TEMPLATE_RESULTS,
} from '@/lib/templates';

/** Tek şablon: önce bilgi formu, sonra bulgularla hazırlanan belge editörü. */
export function TemplateEditorClient({ type }: { type: string }) {
  const template = findSiteTemplate(type);
  const { overlay, runServer, cancel, closeOverlay } = useJobConversion();
  const port: UdfEditorPort = {
    exportDocument: async ({ html, format, title, margins }) => {
      const { blob } = await runServer({
        format,
        html,
        ...(title !== undefined ? { title } : {}),
        ...(margins ? { margins } : {}),
      });
      return blob;
    },
  };

  const [applicants, setApplicants] = useState('1');
  const [opponents, setOpponents] = useState('1');
  const [bureau, setBureau] = useState('');
  const [caseType, setCaseType] = useState('');
  const [result, setResult] = useState(TEMPLATE_RESULTS[0]);
  const [closure, setClosure] = useState<ClosureReason>('konusuz');
  const [prepared, setPrepared] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [dirty, setDirty] = useState(false);

  if (!template) return null;

  const fields = templateFields(template.type);
  const hasResult = fields.result;
  const prepare = () => {
    if (
      prepared &&
      dirty &&
      !window.confirm(
        'Kaydedilmemiş değişiklikler kaybolacak. Belge yeniden hazırlansın mı?',
      )
    ) {
      return;
    }
    track('template-prepare', { type: template.type });
    setPrepared(
      buildTemplateHtml(template, {
        applicants: Number(applicants || 0),
        opponents: Number(opponents || 0),
        bureau,
        caseType,
        result: hasResult ? result : '',
        closure,
      }),
    );
    setVersion((current) => current + 1);
    setDirty(false);
  };

  return (
    <>
      <div
        className="udf-editor-root"
        onClickCapture={(event) => trackEditorButtonClick(event.target)}
      >
        <p className="back-link">
          <Link href="/sablonlar">← Şablonlar</Link>
        </p>
        <h1 className="page-title">{template.label}</h1>
        <p className="page-subtitle">
          Bilgileri girip belgeyi hazırlayın; ardından editörde düzenleyip
          indirin.
        </p>

        <div className="template-form">
          {fields.caseType && (
            <label className="udf-field">
              <span className="udf-field-label">Dosya türü</span>
              <select
                className="udf-select"
                value={caseType}
                onChange={(event) => setCaseType(event.target.value)}
              >
                <option value="">Dosya türü seçin…</option>
                {TEMPLATE_CASE_TYPES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          )}
          {fields.applicants && (
            <label className="udf-field">
              <span className="udf-field-label">Başvurucu taraf sayısı</span>
              <input
                className="udf-input"
                inputMode="numeric"
                value={applicants}
                onChange={(event) =>
                  setApplicants(
                    event.target.value === ''
                      ? ''
                      : String(
                          clampPartyCount(
                            Number(digitsOnly(event.target.value)),
                          ),
                        ),
                  )
                }
              />
              <span className="udf-field-hint">En fazla {MAX_PARTIES}</span>
            </label>
          )}
          {fields.opponents && (
            <label className="udf-field">
              <span className="udf-field-label">Karşı taraf sayısı</span>
              <input
                className="udf-input"
                inputMode="numeric"
                value={opponents}
                onChange={(event) =>
                  setOpponents(
                    event.target.value === ''
                      ? ''
                      : String(
                          clampPartyCount(
                            Number(digitsOnly(event.target.value)),
                          ),
                        ),
                  )
                }
              />
              <span className="udf-field-hint">En fazla {MAX_PARTIES}</span>
            </label>
          )}
          {fields.bureau && (
            <label className="udf-field">
              <span className="udf-field-label">Arabuluculuk bürosu</span>
              <input
                className="udf-input"
                value={bureau}
                onChange={(event) => setBureau(lettersOnly(event.target.value))}
                placeholder="Örn. Ankara Arabuluculuk Bürosu"
              />
            </label>
          )}
          {hasResult && (
            <label className="udf-field">
              <span className="udf-field-label">Arabuluculuk sonucu</span>
              <select
                className="udf-select"
                value={result}
                onChange={(event) => setResult(event.target.value)}
              >
                {TEMPLATE_RESULTS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          )}
          {hasResult && result === MOOT_RESULT && (
            <label className="udf-field">
              <span className="udf-field-label">Sona erme sebebi</span>
              <select
                className="udf-select"
                value={closure}
                onChange={(event) =>
                  setClosure(event.target.value as ClosureReason)
                }
              >
                {CLOSURE_REASONS.map((reason) => (
                  <option key={reason.value} value={reason.value}>
                    {reason.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="udf-btn udf-btn-primary"
            disabled={fields.caseType && !caseType}
            onClick={prepare}
          >
            {prepared ? 'Belgeyi yeniden hazırla' : 'Belgeyi hazırla'}
          </button>
        </div>

        {prepared && (
          <>
            <p className="page-subtitle">
              Köşeli parantezli <code>[yer tutucuları]</code> doldurup indirin;
              künye alanları boştur.
            </p>
            <UdfEditor
              key={`${template.type}-${version}`}
              port={port}
              initialHtml={prepared}
              initialTitle={template.label}
              headerTitle={null}
              onDirtyChange={setDirty}
            />
          </>
        )}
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
