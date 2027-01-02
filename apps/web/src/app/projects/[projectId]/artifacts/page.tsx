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
  ArtifactTypeValue,
  BrsDocumentContent,
  GeneratedArtifactDetail,
  GeneratedArtifactSummary,
  SrsDocumentContent,
  TestCasesDocumentContent,
  UserStoriesDocumentContent,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000/api/v1';

const GENERATE_OPTIONS: Array<{ value: 'BRS' | 'SRS' | 'USER_STORIES' | 'TEST_CASES'; label: string }> = [
  { value: 'BRS', label: 'BRS (14 Sections)' },
  { value: 'SRS', label: 'SRS (12 Sections)' },
  { value: 'USER_STORIES', label: 'User Stories & AC' },
  { value: 'TEST_CASES', label: 'Functional Test Cases' },
];

export default function ProjectArtifactsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [artifacts, setArtifacts] = useState<GeneratedArtifactSummary[]>([]);
  const [selected, setSelected] = useState<GeneratedArtifactDetail | null>(null);
  const [sections, setSections] = useState<Array<{ number: number; key: string; title: string; body: string }>>([]);
  const [genType, setGenType] = useState<'BRS' | 'SRS' | 'USER_STORIES' | 'TEST_CASES'>('BRS');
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
      const sec = (detail.contentJson as { sections?: typeof sections }).sections ?? [];
      setSections(sec);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load document.');
    }
  }

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiFetch<GeneratedArtifactDetail>(
        `/projects/${projectId}/artifacts/generate`,
        { method: 'POST', body: JSON.stringify({ artifactType: genType }) },
      );
      setSelected(created);
      const sec = (created.contentJson as { sections?: typeof sections }).sections ?? [];
      setSections(sec);
      setNotice(`Generated ${created.title} (${created.approvedRequirementCount} item(s)).`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate document.');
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
            ...(sections.length > 0 ? { sections } : {}),
            ...(status ? { status } : {}),
          }),
        },
      );
      setSelected(updated);
      setNotice(status === 'FINALIZED' ? 'Document finalized.' : `Saved edits (v${updated.version}).`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  }

  const badgeLabel = (type: ArtifactTypeValue) => type.replace(/_/g, ' ');

  return (
    <AppShell
      title="Generated Documents"
      subtitle="Generate BRS, SRS, User Stories, and Functional Test Cases from approved requirements, then export as PDF or Word."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/projects/${projectId}/rtm`} className="btn-secondary">
            RTM & Gaps
          </Link>
          <select
            className="input w-48"
            value={genType}
            onChange={(e) => setGenType(e.target.value as typeof genType)}
            aria-label="Artifact type to generate"
          >
            {GENERATE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <button type="button" onClick={handleGenerate} disabled={generating} className="btn-primary">
            <Plus className="h-4 w-4" />
            {generating ? 'Generating...' : 'Generate'}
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
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-textPrimary">Document Versions</h2>
              <Link href={`/projects/${projectId}/requirements`} className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline">
                <ArrowLeft className="h-3 w-3" /> Reqs
              </Link>
            </div>
            {loading ? (
              <div className="h-32 animate-pulse rounded bg-slate-200/60 dark:bg-slate-800/60" />
            ) : artifacts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-borderSubtle p-6 text-center text-xs text-textSecondary">
                <FileCheck2 className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                No generated documents yet. Pick a type above and click <strong>Generate</strong>.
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
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-textSecondary dark:bg-slate-800">
                          {badgeLabel(a.artifactType)}
                        </span>
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-textSecondary">
                        {a.status} · v{a.versionNumber} · {a.approvedRequirementCount} item(s)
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
                Select a generated artifact on the left or generate a new one.
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borderSubtle pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-textPrimary">{selected.title}</h2>
                    <p className="mt-0.5 font-mono text-[11px] text-textSecondary">
                      {badgeLabel(selected.artifactType)} · {selected.status} · Rev {selected.version}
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
                    <button type="button" disabled={saving} onClick={() => handleSave()} className="btn-secondary text-xs">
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
                  {sections.length > 0 &&
                    sections.map((sec, idx) => (
                      <div key={sec.key} className="space-y-1.5">
                        <label className="block text-xs font-semibold text-textPrimary">
                          {sec.number}. {sec.title}
                        </label>
                        <textarea
                          rows={2}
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

                  {selected.artifactType === 'BRS' && (
                    <div className="border-t border-borderSubtle pt-3 text-xs text-textSecondary">
                      Contains{' '}
                      <strong className="text-textPrimary">
                        {(selected.contentJson as unknown as BrsDocumentContent).businessRequirements.length}
                      </strong>{' '}
                      approved requirement(s) and{' '}
                      <strong className="text-textPrimary">
                        {(selected.contentJson as unknown as BrsDocumentContent).outstandingQuestions.length}
                      </strong>{' '}
                      open clarification(s). Export PDF/DOCX for the complete formatted tables.
                    </div>
                  )}

                  {selected.artifactType === 'SRS' && (
                    <div className="space-y-2 border-t border-borderSubtle pt-3">
                      <h3 className="text-xs font-semibold text-textPrimary">System Requirements (Linked to Parent BR)</h3>
                      {(selected.contentJson as unknown as SrsDocumentContent).systemRequirements.map((sr) => (
                        <div key={sr.code} className="rounded-lg border border-borderSubtle p-3 text-xs">
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="font-semibold text-textPrimary">{sr.code}</span>
                            <span className="text-accent">Parent: {sr.parentBrCode}</span>
                          </div>
                          <div className="mt-1 font-medium text-textPrimary">{sr.title}</div>
                          <p className="mt-0.5 text-textSecondary">{sr.description}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {selected.artifactType === 'USER_STORIES' && (
                    <div className="space-y-3">
                      {(selected.contentJson as unknown as UserStoriesDocumentContent).stories.map((st) => (
                        <div key={st.code} className="rounded-lg border border-borderSubtle p-3.5 text-xs">
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="font-semibold text-textPrimary">{st.code} — {st.title}</span>
                            <span className="text-accent">{st.relatedRequirementCode}</span>
                          </div>
                          <p className="mt-1.5 text-textPrimary">
                            As a <strong>{st.asA}</strong>, I want to {st.iWant}, so that {st.soThat}
                          </p>
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-textSecondary">
                            {st.acceptanceCriteria.map((ac, i) => (
                              <li key={i}>{ac}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}

                  {selected.artifactType === 'TEST_CASES' && (
                    <div className="space-y-2.5">
                      {(selected.contentJson as unknown as TestCasesDocumentContent).testCases.map((tc) => (
                        <div key={tc.code} className="rounded-lg border border-borderSubtle p-3.5 text-xs">
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="font-semibold text-textPrimary">
                              {tc.code} · {tc.scenarioType}
                            </span>
                            <span className="text-accent">{tc.relatedRequirementCode}</span>
                          </div>
                          <div className="mt-1 font-medium text-textPrimary">{tc.scenario}</div>
                          <div className="mt-1 text-[11px] text-textSecondary">
                            <strong>Test Data:</strong> {tc.testData}
                          </div>
                          <div className="mt-0.5 text-[11px] text-textSecondary">
                            <strong>Expected:</strong> {tc.expectedResult}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
