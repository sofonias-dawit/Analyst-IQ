'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Download,
  Eye,
  FileText,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DocumentStatus,
  DocumentType,
  type AnalysisJobView,
  type DocumentChunkView,
  type DocumentSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { useToast } from '@/components/toast-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

const STATUS_BADGE: Record<DocumentStatus, string> = {
  UPLOADED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  PROCESSING: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  ANALYZED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  FAILED: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
};

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000/api/v1';

export default function ProjectDocumentsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { notify } = useToast();
  const [docs, setDocs] = useState<DocumentSummary[]>([]);
  const [jobs, setJobs] = useState<AnalysisJobView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState<DocumentType>(DocumentType.PROCEDURE_MANUAL);
  const [uploading, setUploading] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<DocumentSummary | null>(null);
  const [chunks, setChunks] = useState<DocumentChunkView[]>([]);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const load = useCallback(async () => {
    try {
      const [docsRes, jobsRes] = await Promise.all([
        apiFetch<{ data: DocumentSummary[] }>(`/projects/${projectId}/documents`),
        apiFetch<{ data: AnalysisJobView[] }>(`/projects/${projectId}/jobs`),
      ]);
      setDocs(docsRes.data);
      setJobs(jobsRes.data);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load documents.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll automatically while any document or job is actively processing.
  useEffect(() => {
    const hasActive =
      docs.some((d) => d.status === DocumentStatus.PROCESSING) ||
      jobs.some((j) => j.status === 'QUEUED' || j.status === 'RUNNING');
    if (!hasActive) return;

    const timer = setInterval(() => {
      void load();
    }, 2500);
    return () => clearInterval(timer);
  }, [docs, jobs, load]);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      if (title.trim()) form.append('title', title.trim());
      form.append('documentType', documentType);
      await apiFetch(`/projects/${projectId}/documents`, { method: 'POST', body: form });
      setFile(null);
      setTitle('');
      setShowUpload(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleAnalyze(docId: string) {
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/documents/${docId}/analyze`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to trigger analysis.');
    }
  }

  async function handleUploadVersion(docId: string, newFile: File | undefined) {
    if (!newFile) return;
    setError(null);
    try {
      const form = new FormData();
      form.append('file', newFile);
      await apiFetch(`/projects/${projectId}/documents/${docId}/versions`, {
        method: 'POST',
        body: form,
      });
      notify(`Uploaded new version (${newFile.name}).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Version upload failed.');
    }
  }

  async function handleDelete(docId: string) {
    if (!window.confirm('Delete this document and its stored files permanently?')) return;
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/documents/${docId}`, { method: 'DELETE' });
      if (previewDoc?.id === docId) setPreviewDoc(null);
      notify('Document deleted.');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to delete document.');
    }
  }

  async function openPreview(doc: DocumentSummary) {
    setPreviewDoc(doc);
    setLoadingChunks(true);
    try {
      const res = await apiFetch<{ data: DocumentChunkView[] }>(
        `/projects/${projectId}/documents/${doc.id}/chunks`,
      );
      setChunks(res.data);
    } catch {
      setChunks([]);
    } finally {
      setLoadingChunks(false);
    }
  }

  return (
    <AppShell
      title="Documents & Analysis"
      subtitle="Upload PDF, Word (.docx), or text manuals and run local/configured AI extraction with source traceability."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Project
          </Link>
          <button type="button" onClick={() => setShowUpload((s) => !s)} className="btn-primary">
            <Upload className="h-4 w-4" />
            Upload Document
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {showUpload && (
          <form onSubmit={handleUpload} className="card space-y-4 p-5">
            <h2 className="text-sm font-semibold text-textPrimary">Upload Operational Document</h2>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) setFile(dropped);
              }}
              className={`rounded-xl border-2 border-dashed p-5 text-center text-xs transition ${
                dragging
                  ? 'border-accent bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-borderSubtle bg-canvas'
              }`}
            >
              <Upload className="mx-auto mb-1.5 h-5 w-5 text-slate-400" />
              <p className="font-medium text-textPrimary">
                {file
                  ? `Selected: ${file.name} (${(file.size / 1024).toFixed(1)} KB)`
                  : 'Drag & drop a PDF, Word (.docx), or TXT file here'}
              </p>
              <p className="mt-0.5 text-[11px] text-textSecondary">or use the file picker below</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  File (.pdf, .docx, .txt)
                </label>
                <input
                  required={!file}
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="input"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Title (optional)
                </label>
                <input
                  type="text"
                  className="input"
                  placeholder="Procurement Procedure Manual"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Document Type (independent of format)
                </label>
                <select
                  className="input"
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as DocumentType)}
                >
                  {Object.values(DocumentType).map((dt) => (
                    <option key={dt} value={dt}>
                      {dt.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowUpload(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={uploading || !file} className="btn-primary">
                {uploading ? 'Uploading...' : 'Upload'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        {loading ? (
          <div className="card h-40 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
        ) : docs.length === 0 ? (
          <div className="card p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-textPrimary">No documents uploaded yet</p>
            <p className="mt-1 text-xs text-textSecondary">
              Upload a procedure manual, SOP, policy, or BRS/SRS to extract traceable requirements.
            </p>
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-borderSubtle bg-slate-50 text-textSecondary dark:bg-slate-900/50">
                <tr>
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Format</th>
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borderSubtle">
                {docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-textPrimary">{doc.title}</div>
                      <div className="font-mono text-[10px] text-textSecondary">
                        {doc.latestVersion?.originalFilename}
                        {doc.chunkCount > 0 ? ` · ${doc.chunkCount} chunks` : ''}
                      </div>
                      {doc.status === DocumentStatus.FAILED && doc.latestVersion?.errorMessage && (
                        <div className="mt-1 text-[11px] text-rose-600">
                          {doc.latestVersion.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-textSecondary">
                      {doc.documentType.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 font-mono text-textSecondary">
                      {doc.latestVersion?.fileFormat ?? '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-textSecondary">
                      v{doc.latestVersion?.versionNumber ?? 1}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[doc.status]}`}
                      >
                        {doc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAnalyze(doc.id)}
                          disabled={doc.status === DocumentStatus.PROCESSING}
                          className="rounded-lg border border-borderSubtle p-1.5 text-accent hover:bg-blue-50 disabled:opacity-50"
                          title={doc.status === DocumentStatus.UPLOADED ? 'Analyze' : 'Reprocess'}
                        >
                          {doc.status === DocumentStatus.UPLOADED ? (
                            <Play className="h-3.5 w-3.5" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <Link
                          href={`/projects/${projectId}/documents/${doc.id}/analyze`}
                          className="rounded-lg border border-borderSubtle p-1.5 text-textSecondary hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Open split-screen analysis workspace"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
                        <label
                          className="cursor-pointer rounded-lg border border-borderSubtle px-2 py-1 text-[10px] font-medium text-textSecondary hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Upload new version"
                        >
                          +Ver
                          <input
                            type="file"
                            accept=".pdf,.docx,.txt"
                            className="hidden"
                            onChange={(e) => {
                              void handleUploadVersion(doc.id, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => openPreview(doc)}
                          className="rounded-lg border border-borderSubtle px-2 py-1 text-[10px] font-medium text-textSecondary hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Quick preview chunks"
                        >
                          Chunks
                        </button>
                        <a
                          href={`${API_BASE}/projects/${projectId}/documents/${doc.id}/download`}
                          className="rounded-lg border border-borderSubtle p-1.5 text-textSecondary hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Download original"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc.id)}
                          className="rounded-lg border border-borderSubtle p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {jobs.length > 0 && (
          <section className="card p-5">
            <h2 className="mb-3 text-sm font-semibold text-textPrimary">Recent Analysis Jobs</h2>
            <div className="space-y-2.5">
              {jobs.slice(0, 5).map((job) => (
                <div
                  key={job.id}
                  className="flex items-center justify-between gap-4 rounded-lg border border-borderSubtle px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-medium text-textPrimary">{job.status}</span>
                    {job.modelName && (
                      <span className="ml-2 font-mono text-[10px] text-textSecondary">
                        {job.modelName}
                      </span>
                    )}
                    {job.errorMessage && (
                      <p className="mt-0.5 truncate text-[11px] text-rose-600">{job.errorMessage}</p>
                    )}
                  </div>
                  <div className="flex w-36 shrink-0 items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono text-[10px] tabular-nums">
                      {job.progress}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {previewDoc && (
          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-textPrimary">
                Extracted Chunks & Source Anchors — {previewDoc.title}
              </h2>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="text-xs text-textSecondary hover:text-textPrimary"
              >
                Close
              </button>
            </div>
            {loadingChunks ? (
              <p className="text-xs text-textSecondary">Loading chunks...</p>
            ) : chunks.length === 0 ? (
              <p className="text-xs text-textSecondary">
                No extracted chunks yet. Click Analyze to parse this document.
              </p>
            ) : (
              <div className="max-h-96 space-y-3 overflow-y-auto pr-1">
                {chunks.map((c) => (
                  <div key={c.id} className="rounded-lg border border-borderSubtle p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        {c.sourceRef.label}
                      </span>
                      <span className="font-mono text-[10px] text-textSecondary">
                        ~{c.tokenCount} tokens
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs text-textPrimary">{c.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
