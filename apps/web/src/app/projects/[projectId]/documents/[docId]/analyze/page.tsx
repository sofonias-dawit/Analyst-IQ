'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, Check, CornerUpLeft, Search, X } from 'lucide-react';
import {
  RequirementStatus,
  type AnalysisFindingView,
  type BusinessActorView,
  type BusinessRuleView,
  type DocumentChunkView,
  type PaginatedResponse,
  type RequirementView,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { GroundingBadge, StatusBadge } from '@/components/badges';
import { apiFetch, ApiClientError } from '@/lib/api';

type RightTab = 'requirements' | 'rules' | 'actors' | 'findings';

/**
 * Signature Split-Screen Document Analysis & Review Workspace:
 * Left pane: source document chunks with live highlight & auto-scroll.
 * Right pane: extracted Requirements / Business Rules / Actors / Open Questions with keyboard review (J/K/A/R).
 */
export default function SplitScreenAnalyzePage() {
  const { projectId, docId } = useParams<{ projectId: string; docId: string }>();
  const searchParams = useSearchParams();

  const [chunks, setChunks] = useState<DocumentChunkView[]>([]);
  const [requirements, setRequirements] = useState<RequirementView[]>([]);
  const [rules, setRules] = useState<BusinessRuleView[]>([]);
  const [actors, setActors] = useState<BusinessActorView[]>([]);
  const [findings, setFindings] = useState<AnalysisFindingView[]>([]);

  const [chunkSearch, setChunkSearch] = useState('');
  const [activeChunkId, setActiveChunkId] = useState<string | null>(searchParams.get('chunk'));
  const [tab, setTab] = useState<RightTab>('requirements');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [cRes, rRes, ruRes, aRes, fRes] = await Promise.all([
        apiFetch<{ data: DocumentChunkView[] }>(`/projects/${projectId}/documents/${docId}/chunks`),
        apiFetch<PaginatedResponse<RequirementView>>(
          `/projects/${projectId}/requirements?documentId=${docId}&limit=100`,
        ),
        apiFetch<{ data: BusinessRuleView[] }>(`/projects/${projectId}/business-rules`),
        apiFetch<{ data: BusinessActorView[] }>(`/projects/${projectId}/actors`),
        apiFetch<{ data: AnalysisFindingView[] }>(`/projects/${projectId}/findings`),
      ]);
      setChunks(cRes.data);
      setRequirements(rRes.data);
      setRules(ruRes.data);
      setActors(aRes.data);
      setFindings(fRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load analysis workspace.');
    } finally {
      setLoading(false);
    }
  }, [projectId, docId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Auto-scroll to ?chunk=<id> when opened via a source citation link.
  useEffect(() => {
    const initialChunk = searchParams.get('chunk');
    if (!loading && initialChunk && chunkRefs.current[initialChunk]) {
      setActiveChunkId(initialChunk);
      chunkRefs.current[initialChunk]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [loading, searchParams]);

  const jumpToChunk = useCallback((chunkId: string | null | undefined) => {
    if (!chunkId) return;
    setActiveChunkId(chunkId);
    const el = chunkRefs.current[chunkId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, []);

  const reviewRequirement = useCallback(
    async (reqId: string, status: RequirementStatus) => {
      try {
        await apiFetch(`/projects/${projectId}/requirements/${reqId}/review`, {
          method: 'POST',
          body: JSON.stringify({ status }),
        });
        await loadAll();
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Review update failed.');
      }
    },
    [projectId, loadAll],
  );

  // Keyboard shortcuts: J/K navigate requirements, A approves, R rejects
  useEffect(() => {
    if (tab !== 'requirements' || requirements.length === 0) return;
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.key === 'j' || e.key === 'J') {
        setSelectedIndex((prev) => Math.min(prev + 1, requirements.length - 1));
      } else if (e.key === 'k' || e.key === 'K') {
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === 'a' || e.key === 'A') {
        const req = requirements[selectedIndex];
        if (req && req.status !== RequirementStatus.APPROVED) {
          void reviewRequirement(req.id, RequirementStatus.APPROVED);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        const req = requirements[selectedIndex];
        if (req && req.status !== RequirementStatus.REJECTED) {
          void reviewRequirement(req.id, RequirementStatus.REJECTED);
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [tab, requirements, selectedIndex, reviewRequirement]);

  const filteredChunks = useMemo(() => {
    const q = chunkSearch.trim().toLowerCase();
    if (!q) return chunks;
    return chunks.filter((c) => c.content.toLowerCase().includes(q));
  }, [chunks, chunkSearch]);

  async function updateFindingStatus(id: string, status: 'ACCEPTED' | 'DISMISSED' | 'RESOLVED') {
    await apiFetch(`/projects/${projectId}/findings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await loadAll();
  }

  async function updateRuleStatus(id: string, reviewStatus: RequirementStatus) {
    await apiFetch(`/projects/${projectId}/business-rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus }),
    });
    await loadAll();
  }

  async function updateActorStatus(id: string, reviewStatus: RequirementStatus) {
    await apiFetch(`/projects/${projectId}/actors/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ reviewStatus }),
    });
    await loadAll();
  }

  return (
    <AppShell
      title="Split-Screen Analysis Workspace"
      subtitle="Verify extracted requirements side-by-side against original document chunks. Keys: J/K navigate · A approve · R reject."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}/documents`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Documents
          </Link>
          <Link href={`/projects/${projectId}/requirements`} className="btn-primary">
            All Requirements
          </Link>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card h-96 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* LEFT PANE: Source Document */}
          <section className="card flex h-[calc(100vh-11rem)] flex-col overflow-hidden lg:col-span-5">
            <div className="flex items-center gap-2 border-b border-borderSubtle p-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="search"
                className="w-full bg-transparent text-xs text-textPrimary focus:outline-none"
                placeholder="Search source document text..."
                value={chunkSearch}
                onChange={(e) => setChunkSearch(e.target.value)}
              />
              <span className="shrink-0 font-mono text-[10px] text-textSecondary">
                {filteredChunks.length} chunks
              </span>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {filteredChunks.map((c) => {
                const isHighlighted = c.id === activeChunkId;
                return (
                  <div
                    key={c.id}
                    ref={(el) => {
                      chunkRefs.current[c.id] = el;
                    }}
                    className={`rounded-lg border p-3 transition ${
                      isHighlighted
                        ? 'border-accent bg-blue-50/80 ring-2 ring-accent/25 dark:bg-blue-950/40'
                        : 'border-borderSubtle bg-surface'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-textSecondary dark:bg-slate-800">
                        {c.sourceRef.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">#{c.chunkIndex + 1}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-textPrimary">
                      {c.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* RIGHT PANE: Extracted Findings & Review */}
          <section className="card flex h-[calc(100vh-11rem)] flex-col overflow-hidden lg:col-span-7">
            <div className="flex items-center gap-1 border-b border-borderSubtle p-2">
              {(
                [
                  ['requirements', `Reqs (${requirements.length})`],
                  ['rules', `Rules (${rules.length})`],
                  ['actors', `Actors (${actors.length})`],
                  ['findings', `Open Qs (${findings.length})`],
                ] as Array<[RightTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    tab === key
                      ? 'bg-accent text-white'
                      : 'text-textSecondary hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {tab === 'requirements' &&
                requirements.map((req, idx) => (
                  <article
                    key={req.id}
                    onClick={() => setSelectedIndex(idx)}
                    className={`rounded-lg border p-3.5 transition ${
                      selectedIndex === idx
                        ? 'border-accent/60 bg-slate-50/70 dark:bg-slate-800/40'
                        : 'border-borderSubtle'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-textPrimary">
                          {req.code}
                        </span>
                        <GroundingBadge grounding={req.groundingType} />
                        <StatusBadge status={req.status} />
                      </div>
                      {req.sources[0]?.chunkId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            jumpToChunk(req.sources[0].chunkId);
                          }}
                          className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-accent hover:underline"
                        >
                          <CornerUpLeft className="h-3 w-3" />
                          {req.sources[0].sourceRef.label}
                        </button>
                      )}
                    </div>
                    <h3 className="mt-2 text-sm font-medium text-textPrimary">{req.title}</h3>
                    <p className="mt-1 text-xs text-textSecondary">{req.description}</p>
                    {req.sources[0]?.quote && (
                      <blockquote className="mt-2 border-l-2 border-accent/40 pl-2 text-[11px] italic text-textSecondary">
                        “{req.sources[0].quote}”
                      </blockquote>
                    )}
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => reviewRequirement(req.id, RequirementStatus.APPROVED)}
                        disabled={req.status === RequirementStatus.APPROVED}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-40"
                      >
                        <Check className="h-3 w-3" />
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewRequirement(req.id, RequirementStatus.REJECTED)}
                        disabled={req.status === RequirementStatus.REJECTED}
                        className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-40"
                      >
                        <X className="h-3 w-3" />
                        Reject
                      </button>
                    </div>
                  </article>
                ))}

              {tab === 'rules' &&
                rules.map((rule) => (
                  <div key={rule.id} className="rounded-lg border border-borderSubtle p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-textPrimary">{rule.code}</span>
                        <GroundingBadge grounding={rule.groundingType} />
                      </div>
                      {rule.sourceChunkId && (
                        <button
                          type="button"
                          onClick={() => jumpToChunk(rule.sourceChunkId)}
                          className="font-mono text-[10px] text-accent hover:underline"
                        >
                          {rule.sourceRef?.label ?? 'Jump'} ↖
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-textPrimary">{rule.statement}</p>
                    {rule.approvalThreshold && (
                      <div className="mt-1.5 font-mono text-[11px] text-amber-700 dark:text-amber-300">
                        Threshold: {rule.approvalThreshold}
                      </div>
                    )}
                    <div className="mt-2.5 flex items-center gap-2">
                      <StatusBadge status={rule.reviewStatus} />
                      <button
                        type="button"
                        onClick={() => updateRuleStatus(rule.id, RequirementStatus.APPROVED)}
                        className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRuleStatus(rule.id, RequirementStatus.REJECTED)}
                        className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}

              {tab === 'actors' &&
                actors.map((actor) => (
                  <div key={actor.id} className="rounded-lg border border-borderSubtle p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">{actor.code}</span>
                        <span className="font-medium text-textPrimary">{actor.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] dark:bg-slate-800">
                          {actor.actorType}
                        </span>
                      </div>
                      {actor.sourceChunkId && (
                        <button
                          type="button"
                          onClick={() => jumpToChunk(actor.sourceChunkId)}
                          className="font-mono text-[10px] text-accent hover:underline"
                        >
                          {actor.sourceRef?.label ?? 'Jump'} ↖
                        </button>
                      )}
                    </div>
                    {actor.responsibilities && (
                      <p className="mt-1 text-textSecondary">{actor.responsibilities}</p>
                    )}
                    <div className="mt-2.5 flex items-center gap-2">
                      <StatusBadge status={actor.reviewStatus} />
                      <button
                        type="button"
                        onClick={() => updateActorStatus(actor.id, RequirementStatus.APPROVED)}
                        className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActorStatus(actor.id, RequirementStatus.REJECTED)}
                        className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}

              {tab === 'findings' &&
                findings.map((f) => (
                  <div key={f.id} className="rounded-lg border border-amber-200 bg-amber-50/40 p-3.5 text-xs dark:border-amber-900 dark:bg-amber-950/20">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-textPrimary">{f.code}</span>
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                          {f.severity} · {f.findingType.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-textSecondary">{f.status}</span>
                    </div>
                    <h3 className="mt-1.5 font-medium text-textPrimary">{f.title}</h3>
                    <p className="mt-1 text-textSecondary">{f.description}</p>
                    <div className="mt-2.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => updateFindingStatus(f.id, 'RESOLVED')}
                        className="btn-secondary py-1 text-[11px]"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFindingStatus(f.id, 'DISMISSED')}
                        className="btn-secondary py-1 text-[11px]"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
