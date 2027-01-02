'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  Plus,
  Save,
} from 'lucide-react';
import type {
  BrsDocumentContent,
  GeneratedArtifactDetail,
  GeneratedArtifactSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000/api/v1';

export default function ProjectArtifactsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [artifacts, setArtifacts] = useState<GeneratedArtifactSummary[]>([]);
  const [selected, setSelected] = useState<GeneratedArtifactDetail | null>(null);
  const [sections, setSections] = useState<BrsDocumentContent['sections']>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: GeneratedArtifactSummary[] }>(
        `/projects/${projectId}/artifacts`,
      );
      setArtifacts(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load generated documents.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function openArtifact(id: string) {
    setError(null);
    try {
      const detail = await apiFetch<GeneratedArtifactDetail>(
        `/projects/${projectId}/artifacts/${id}`,
      );
      setSelected(detail);
      setSections(detail.contentJson.sections);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load BRS.');
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiFetch<GeneratedArtifactDetail>(
        `/projects/${projectId}/artifacts/generate`,
        { method: 'POST', body: JSON.stringify({ artifactType: 'BRS' }) },
      );
      setSelected(created);
      setSections(created.contentJson.sections);
      setNotice(
        `Generated ${created.title} with ${created.approvedRequirementCount} approved requirement(s) and ${created.outstandingQuestionCount} open clarification(s).`,
      );
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate BRS.');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSave(status?: 'DRAFT' | 'FINALIZED') {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch<GeneratedArtifactDetail>(
        `/projects/${projectId}/artifacts/${selected.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            version: selected.version,
            sections,
            ...(status ? { status } : {}),
          }),
        },
      );
      setSelected(updated);
      setSections(updated.contentJson.sections);
      setNotice(status === 'FINALIZED' ? 'BRS finalized.' : `Saved edits (v${updated.version}).`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Generated Documents (BRS)"
      subtitle="Compile approved requirements into a structured 14-section BRS, edit narrative sections, finalize, and export PDF or Word."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}/requirements`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Requirements
          </Link>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            {generating ? 'Generating...' : 'Generate Draft BRS'}
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {notice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-12">
          <section className="card p-4 lg:col-span-4">
            <h2 className="mb-3 text-sm font-semibold text-textPrimary">Document Versions</h2>
            {loading ? (
              <div className="h-32 animate-pulse rounded bg-slate-200/60 dark:bg-slate-800/60" />
            ) : artifacts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-borderSubtle p-6 text-center text-xs text-textSecondary">
                <FileCheck2 className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                No BRS generated yet. Click <strong>Generate Draft BRS</strong> to compile your
                approved requirements.
              </div>
            ) : (
              <ul className="space-y-2">
                {artifacts.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => openArtifact(a.id)}
                      className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                        selected?.id === a.id
                          ? 'border-accent bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-borderSubtle hover:border-accent/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold text-textPrimary">{a.title}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            a.status === 'FINALIZED'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {a.status}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-textSecondary">
                        v{a.versionNumber} · {a.approvedRequirementCount} approved reqs ·{' '}
                        {a.outstandingQuestionCount} open Qs
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card p-5 lg:col-span-8">
            {!selected ? (
              <div className="flex h-64 items-center justify-center text-xs text-textSecondary">
                Select a generated BRS on the left or generate a new draft.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borderSubtle pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-textPrimary">{selected.title}</h2>
                    <p className="mt-0.5 font-mono text-[11px] text-textSecondary">
                      {selected.status} · Rev {selected.version} ·{' '}
                      {selected.approvedRequirementCount} Approved Reqs ·{' '}
                      {selected.outstandingQuestionCount} Open Clarifications
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`${API_BASE}/projects/${projectId}/artifacts/${selected.id}/export?format=pdf`}
                      className="btn-secondary text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export PDF
                    </a>
                    <a
                      href={`${API_BASE}/projects/${projectId}/artifacts/${selected.id}/export?format=docx`}
                      className="btn-secondary text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export DOCX
                    </a>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSave()}
                      className="btn-secondary text-xs"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Save
                    </button>
                    {selected.status !== 'FINALIZED' && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleSave('FINALIZED')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Finalize
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-[calc(100vh-18rem)] space-y-4 overflow-y-auto pr-1">
                  {sections.map((sec, idx) => (
                    <div key={sec.key} className="space-y-1.5">
                      <label className="block text-xs font-semibold text-textPrimary">
                        {sec.number}. {sec.title}
                      </label>
                      <textarea
                        rows={3}
                        className="input text-xs"
                        value={sec.body}
                        onChange={(e) => {
                          const next = [...sections];
                          next[idx] = { ...sec, body: e.target.value };
                          setSections(next);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
