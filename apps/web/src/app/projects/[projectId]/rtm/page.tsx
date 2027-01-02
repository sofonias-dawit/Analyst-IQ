'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CheckCircle2, Download, SearchCheck } from 'lucide-react';
import type { AnalysisFindingView, RtmSummary } from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { GroundingBadge } from '@/components/badges';
import { apiFetch, ApiClientError } from '@/lib/api';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000/api/v1';

export default function ProjectRtmPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [rtm, setRtm] = useState<RtmSummary | null>(null);
  const [findings, setFindings] = useState<AnalysisFindingView[]>([]);
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rtmRes, findRes] = await Promise.all([
        apiFetch<RtmSummary>(`/projects/${projectId}/rtm`),
        apiFetch<{ data: AnalysisFindingView[] }>(`/projects/${projectId}/findings`),
      ]);
      setRtm(rtmRes);
      setFindings(findRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load traceability matrix.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runGapScan() {
    setScanning(true);
    setNotice(null);
    setError(null);
    try {
      const res = await apiFetch<{ scannedCount: number; createdCount: number }>(
        `/projects/${projectId}/findings/analyze`,
        { method: 'POST' },
      );
      setNotice(
        `Scanned ${res.scannedCount} requirement(s) — ${res.createdCount} new potential gap/conflict finding(s) flagged for human review.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gap scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function updateFinding(id: string, status: 'ACCEPTED' | 'DISMISSED' | 'RESOLVED') {
    await apiFetch(`/projects/${projectId}/findings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await load();
  }

  return (
    <AppShell
      title="Traceability Matrix & Gap Analysis"
      subtitle="Verify coverage from source documents through approved requirements, SRS, user stories, and test cases."
      actions={
        <div className="flex items-center gap-2">
          <a
            href={`${API_BASE}/projects/${projectId}/rtm/export`}
            className="btn-secondary"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </a>
          <Link href={`/projects/${projectId}/artifacts`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Documents
          </Link>
          <button type="button" onClick={runGapScan} disabled={scanning} className="btn-primary">
            <SearchCheck className="h-4 w-4" />
            {scanning ? 'Scanning...' : 'Run Gap & Conflict Scan'}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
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

        {loading ? (
          <div className="card h-48 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
        ) : (
          <>
            {rtm && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Approved Reqs', val: String(rtm.totalApprovedRequirements) },
                  { label: 'SRS Coverage', val: `${rtm.srsCoveragePercent}%` },
                  { label: 'User Story Coverage', val: `${rtm.storyCoveragePercent}%` },
                  { label: 'Test Case Coverage', val: `${rtm.testCoveragePercent}%` },
                ].map((s) => (
                  <div key={s.label} className="card p-4">
                    <div className="text-xs text-textSecondary">{s.label}</div>
                    <div className="mt-1 text-2xl font-semibold tabular-nums text-textPrimary">
                      {s.val}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <section className="card overflow-x-auto">
              <div className="border-b border-borderSubtle px-4 py-3 text-sm font-semibold text-textPrimary">
                Requirements Traceability Matrix (RTM)
              </div>
              {!rtm || rtm.rows.length === 0 ? (
                <div className="p-8 text-center text-xs text-textSecondary">
                  No approved requirements yet. Approve requirements first to track downstream coverage.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-borderSubtle bg-slate-50 text-textSecondary dark:bg-slate-900/50">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Req ID</th>
                      <th className="px-4 py-2.5 font-medium">Title & Grounding</th>
                      <th className="px-4 py-2.5 font-medium">Source</th>
                      <th className="px-4 py-2.5 font-medium">SRS</th>
                      <th className="px-4 py-2.5 font-medium">Stories</th>
                      <th className="px-4 py-2.5 font-medium">Tests</th>
                      <th className="px-4 py-2.5 font-medium">Coverage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-borderSubtle">
                    {rtm.rows.map((row) => (
                      <tr key={row.requirementId}>
                        <td className="px-4 py-3 font-mono font-semibold text-textPrimary">
                          {row.code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-textPrimary">{row.title}</div>
                          <div className="mt-1">
                            <GroundingBadge grounding={row.groundingType} />
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px] text-textSecondary">
                          {row.sourceDocument}
                          <br />
                          {row.sourceRefLabel}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px]">
                          {row.srsCodes.length > 0 ? row.srsCodes.join(', ') : <span className="text-amber-600">Missing</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px]">
                          {row.userStoryCodes.length > 0 ? row.userStoryCodes.join(', ') : <span className="text-amber-600">Missing</span>}
                        </td>
                        <td className="px-4 py-3 font-mono text-[10px]">
                          {row.testCaseCodes.length > 0 ? row.testCaseCodes.join(', ') : <span className="text-amber-600">Missing</span>}
                        </td>
                        <td className="px-4 py-3">
                          {row.fullyCovered ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> Complete
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              <AlertTriangle className="h-3 w-3" /> Gap
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="card p-5">
              <h2 className="mb-3 text-sm font-semibold text-textPrimary">
                Potential Gaps, Conflicts & Clarifications ({findings.length})
              </h2>
              {findings.length === 0 ? (
                <p className="text-xs text-textSecondary">
                  No findings logged yet. Click <strong>Run Gap & Conflict Scan</strong> to check
                  for contradictions, duplicates, missing actors, or unsupported items.
                </p>
              ) : (
                <div className="space-y-3">
                  {findings.map((f) => (
                    <div
                      key={f.id}
                      className="rounded-lg border border-borderSubtle p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-textPrimary">{f.code}</span>
                          <span className="rounded bg-amber-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                            {f.severity} · {f.findingType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-textSecondary">{f.status}</span>
                      </div>
                      <h3 className="mt-1.5 font-medium text-textPrimary">{f.title}</h3>
                      <p className="mt-0.5 text-textSecondary">{f.description}</p>
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          onClick={() => updateFinding(f.id, 'RESOLVED')}
                          className="btn-secondary py-1 text-[11px]"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => updateFinding(f.id, 'DISMISSED')}
                          className="btn-secondary py-1 text-[11px]"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
