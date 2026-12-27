'use client';

import { useState } from 'react';
import { UdfEditor, type UdfEditorPort } from 'udf-editor';
import { ConvertProgressOverlay } from '@/components/ConvertProgressOverlay';
import { SignDialog } from '@/components/SignDialog';
import { track, trackEditorButtonClick } from '@/lib/analytics';
import { useJobConversion } from '@/lib/use-job-conversion';

interface SignRequest {
  udf: Uint8Array;
  resolve: (value: { signSgn: Uint8Array }) => void;
  reject: (error: Error) => void;
}

export function EditorClient() {
  const { overlay, runServer, cancel, closeOverlay } = useJobConversion();
  const [signRequest, setSignRequest] = useState<SignRequest | null>(null);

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
    signDocument: ({ udf }) =>
      new Promise((resolve, reject) => {
        setSignRequest({ udf, resolve, reject });
      }),
  };

  const closeSignRequest = (error?: Error) => {
    if (!signRequest) return;
    if (error) signRequest.reject(error);
    setSignRequest(null);
  };

  return (
    <>
      <div
        className="udf-editor-root"
        onClickCapture={(event) => trackEditorButtonClick(event.target)}
      >
        <h1 className="page-title">Editör</h1>
        <p className="page-subtitle">
          Boş belge açın veya cihazınızdan bir <code>.udf</code> dosyası içe
          aktarıp düzenleyin; UDF ya da DOCX olarak indirin, PDF olarak
          yazdırın.
        </p>

        <UdfEditor
          port={port}
          headerTitle={null}
          onImported={() => track('udf-import')}
        />
      </div>

      {signRequest && (
        <SignDialog
          udf={signRequest.udf}
          onCancel={() => closeSignRequest(new Error('İmza iptal edildi.'))}
          onSigned={(signSgn) => {
            signRequest.resolve({ signSgn });
            setSignRequest(null);
          }}
        />
      )}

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
