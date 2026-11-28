import { DragEvent, useRef, useState } from 'react';
import type { EvidenceItem, EvidenceKind } from '../api/types';
import { evidenceUrl, useDeleteEvidence, useUploadEvidence } from '../hooks/useApplications';
import { useToast } from './Toast';

const LABEL: Record<EvidenceKind, string> = { dev: 'DEV evidence', qa: 'QA evidence' };
const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
const MAX_BYTES = 10 * 1024 * 1024;

const formatSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function EvidenceSection(props: {
  appId: string;
  version: string;
  kind: EvidenceKind;
  items: EvidenceItem[];
  locked: boolean;
  required: boolean;
}) {
  const { appId, version, kind, items, locked, required } = props;
  const upload = useUploadEvidence(appId, version, kind);
  const remove = useDeleteEvidence(appId, version, kind);
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [dragging, setDragging] = useState(false);
  const [localError, setLocalError] = useState('');

  const send = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const bad = files.find((f) => !ACCEPT.split(',').includes(f.type));
    const big = files.find((f) => f.size > MAX_BYTES);
    if (bad) return setLocalError(`${bad.name} is not a PNG, JPEG, GIF or WebP image`);
    if (big) return setLocalError(`${big.name} is larger than 10 MB`);
    setLocalError('');
    upload.mutate(files.slice(0, 10), {
      onSuccess: () => toast(`${Math.min(files.length, 10)} ${kind.toUpperCase()} image${files.length > 1 ? 's' : ''} uploaded`),
    });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!locked) send(e.dataTransfer.files);
  };

  const done = items.length > 0;
  const error = localError || upload.error?.message || remove.error?.message;

  return (
    <section
      className={`card evidence ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); if (!locked) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <div className="section-head">
        <h3>{LABEL[kind]}</h3>
        {required && (done ? <span className="badge badge-resolved">✓ {items.length} image{items.length > 1 ? 's' : ''}</span>
          : <span className="badge badge-hold">Required for RFC</span>)}
      </div>

      {items.length > 0 ? (
        <div className="thumbs">
          {items.map((it) => (
            <figure key={it.id}>
              <a href={evidenceUrl(appId, version, kind, it.id)} target="_blank" rel="noreferrer" title="Open full size">
                <img src={evidenceUrl(appId, version, kind, it.id)} alt={it.fileName} loading="lazy" />
              </a>
              <figcaption>
                <span className="ellipsis" title={it.fileName}>{it.fileName}</span>
                <span className="muted small">{formatSize(it.size)} · {it.uploadedBy}</span>
                {!locked && (
                  <button type="button" className="link small" disabled={remove.isPending}
                    onClick={() => confirm(`Remove ${it.fileName}?`) && remove.mutate(it.id, { onSuccess: () => toast(`Removed ${it.fileName}`) })}>Remove</button>
                )}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ marginBottom: '.75rem' }}>
          {kind === 'dev' ? 'Screenshots from the DEV environment: build, deployment, smoke checks.' : 'Screenshots from QA: test runs, sign-off.'}
        </p>
      )}

      {locked ? (
        <p className="muted small">🔒 Locked: attached to the RFC in ServiceNow.</p>
      ) : (
        <div className="dropzone" role="button" tabIndex={0} onClick={() => input.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current?.click())}>
          {upload.isPending ? <span>Uploading…</span> : (
            <>
              <span>Drop images here or <strong>browse</strong></span>
              <span className="small">PNG, JPEG, GIF or WebP · up to 10 MB each</span>
            </>
          )}
          <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { send(e.target.files); e.target.value = ''; }} />
        </div>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}
