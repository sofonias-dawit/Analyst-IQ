'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  Download,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  GroundingType,
  Priority,
  RequirementStatus,
  RequirementType,
  type PaginatedResponse,
  type RequirementDetailView,
  type RequirementView,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { GroundingBadge, StatusBadge } from '@/components/badges';
import { useToast } from '@/components/toast-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') ?? 'http://localhost:4000/api/v1';

export default function ProjectRequirementsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { notify } = useToast();
  const [items, setItems] = useState<RequirementView[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [groundingFilter, setGroundingFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newType, setNewType] = useState<RequirementType>(RequirementType.BUSINESS);
  const [newPriority, setNewPriority] = useState<Priority>(Priority.MEDIUM);

  const [selected, setSelected] = useState<RequirementDetailView | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      if (groundingFilter) qs.set('groundingType', groundingFilter);
      if (typeFilter) qs.set('requirementType', typeFilter);
      const res = await apiFetch<PaginatedResponse<RequirementView>>(
        `/projects/${projectId}/requirements?${qs}`,
      );
      setItems(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load requirements.');
    } finally {
      setLoading(false);
    }
  }, [projectId, search, statusFilter, groundingFilter, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(reqId: string) {
    try {
      const detail = await apiFetch<RequirementDetailView>(
        `/projects/${projectId}/requirements/${reqId}`,
      );
      setSelected(detail);
      setEditTitle(detail.title);
      setEditDesc(detail.description);
      setReviewNote('');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load requirement.');
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiFetch<RequirementDetailView>(
        `/projects/${projectId}/requirements`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: newTitle,
            description: newDesc,
            requirementType: newType,
            priority: newPriority,
            groundingType: GroundingType.EXPLICIT,
          }),
        },
      );
      setNewTitle('');
      setNewDesc('');
      setShowCreate(false);
      await load();
      await openDetail(created.id);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create requirement.');
    }
  }

  async function handleSaveEdit() {
    if (!selected) return;
    setError(null);
    try {
      const updated = await apiFetch<RequirementDetailView>(
        `/projects/${projectId}/requirements/${selected.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            version: selected.version,
            title: editTitle,
            description: editDesc,
          }),
        },
      );
      setSelected(updated);
      setNotice(`Saved ${updated.code} (v${updated.version}).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Update failed.');
    }
  }

  async function handleReview(status: RequirementStatus) {
    if (!selected) return;
    setError(null);
    try {
      const updated = await apiFetch<RequirementDetailView>(
        `/projects/${projectId}/requirements/${selected.id}/review`,
        {
          method: 'POST',
          body: JSON.stringify({ status, note: reviewNote || undefined }),
        },
      );
      setSelected(updated);
      setReviewNote('');
      setNotice(`${updated.code} marked ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Status change failed.');
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !commentBody.trim()) return;
    try {
      await apiFetch(`/projects/${projectId}/requirements/${selected.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody }),
      });
      setCommentBody('');
      await openDetail(selected.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Comment failed.');
    }
  }

  async function handleScanDuplicates() {
    setError(null);
    try {
      const res = await apiFetch<{ scannedCount: number; createdCount: number }>(
        `/projects/${projectId}/requirements/scan-duplicates`,
        { method: 'POST' },
      );
      notify(`Scanned ${res.scannedCount} req(s) — ${res.createdCount} duplicate(s) flagged.`, 'info');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Duplicate scan failed.');
    }
  }

  async function handleBulkReview(status: RequirementStatus) {
    if (selectedIds.length === 0) return;
    setError(null);
    try {
      const res = await apiFetch<{ updatedCount: number; skippedCount: number }>(
        `/projects/${projectId}/requirements/bulk-review`,
        { method: 'POST', body: JSON.stringify({ requirementIds: selectedIds, status }) },
      );
      notify(
        `Updated ${res.updatedCount} requirement(s) to ${status}` +
          (res.skippedCount > 0 ? ` (${res.skippedCount} skipped)` : ''),
      );
      setSelectedIds([]);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Bulk review failed.');
    }
  }

  async function handleDeleteSelected() {
    if (!selected) return;
    if (!window.confirm(`Delete ${selected.code}? This cannot be undone.`)) return;
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/requirements/${selected.id}`, { method: 'DELETE' });
      notify(`Deleted ${selected.code}.`);
      setSelected(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Delete failed.');
    }
  }

  const allChecked = items.length > 0 && selectedIds.length === items.length;
  const toggleAll = () => setSelectedIds(allChecked ? [] : items.map((i) => i.id));
  const toggleOne = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <AppShell
      title="Requirements"
      subtitle="Review, edit, approve, or reject extracted and manual requirements with full source traceability."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Project
          </Link>
          <a
            href={`${API_BASE}/projects/${projectId}/requirements/export`}
            className="btn-secondary"
          >
            <Download className="h-4 w-4" />
            CSV
          </a>
          <button type="button" onClick={handleScanDuplicates} className="btn-secondary">
            <Sparkles className="h-4 w-4" />
            Scan Duplicates
          </button>
          <button type="button" onClick={() => setShowCreate((s) => !s)} className="btn-primary">
            <Plus className="h-4 w-4" />
            New Requirement
          </button>
          <Link href={`/projects/${projectId}/artifacts`} className="btn-secondary">
            BRS & Exports
          </Link>
        </div>
      }
    >
      <div className="space-y-5">
        {notice && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        {showCreate && (
          <form onSubmit={handleCreate} className="card space-y-4 p-5">
            <h2 className="text-sm font-semibold text-textPrimary">Create Requirement Manually</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <input
                required
                minLength={3}
                className="input sm:col-span-2"
                placeholder="Requirement title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <select
                className="input"
                value={newType}
                onChange={(e) => setNewType(e.target.value as RequirementType)}
              >
                {Object.values(RequirementType).map((t) => (
                  <option key={t} value={t}>
                    {t.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              required
              minLength={5}
              rows={3}
              className="input"
              placeholder="Clear, testable requirement statement..."
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
            />
            <div className="flex items-center justify-between">
              <select
                className="input w-40"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as Priority)}
              >
                {Object.values(Priority).map((p) => (
                  <option key={p} value={p}>
                    Priority: {p}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Save as Draft
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              className="input pl-9"
              placeholder="Search ID, title, description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="input w-36" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {Object.values(RequirementStatus).map((s) => (
              <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select className="input w-36" value={groundingFilter} onChange={(e) => setGroundingFilter(e.target.value)}>
            <option value="">All Grounding</option>
            {Object.values(GroundingType).map((g) => (
              <option key={g} value={g}>{g.replace(/_/g, ' ')}</option>
            ))}
          </select>
          <select className="input w-36" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            {Object.values(RequirementType).map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
            ))}
          </select>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs dark:border-blue-900 dark:bg-blue-950/50">
            <span className="font-semibold text-blue-900 dark:text-blue-200">
              {selectedIds.length} requirement(s) selected
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleBulkReview(RequirementStatus.UNDER_REVIEW)}
                className="btn-secondary py-1 text-xs"
              >
                Mark In Review
              </button>
              <button
                type="button"
                onClick={() => handleBulkReview(RequirementStatus.APPROVED)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-700"
              >
                <Check className="h-3.5 w-3.5" /> Approve Selected
              </button>
              <button
                type="button"
                onClick={() => handleBulkReview(RequirementStatus.REJECTED)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700"
              >
                <X className="h-3.5 w-3.5" /> Reject Selected
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-12">
          <div className={`card overflow-x-auto ${selected ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
            {loading ? (
              <div className="h-48 animate-pulse bg-slate-200/50 dark:bg-slate-800/50" />
            ) : items.length === 0 ? (
              <div className="p-10 text-center text-xs text-textSecondary">
                No requirements match your filters. Analyze a document or create one manually.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-borderSubtle bg-slate-50 text-textSecondary dark:bg-slate-900/50">
                  <tr>
                    <th className="w-9 px-3 py-3">
                      <input type="checkbox" checked={allChecked} onChange={toggleAll} aria-label="Select all requirements" />
                    </th>
                    <th className="px-4 py-3 font-medium">ID</th>
                    <th className="px-4 py-3 font-medium">Requirement</th>
                    <th className="px-4 py-3 font-medium">Grounding</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSubtle">
                  {items.map((req) => (
                    <tr
                      key={req.id}
                      onClick={() => openDetail(req.id)}
                      className={`cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                        selected?.id === req.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                      }`}
                    >
                      <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(req.id)}
                          onChange={() => toggleOne(req.id)}
                          aria-label={`Select ${req.code}`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-textPrimary">
                        {req.code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-textPrimary">{req.title}</div>
                        <div className="mt-0.5 line-clamp-1 text-[11px] text-textSecondary">
                          {req.description}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <GroundingBadge grounding={req.groundingType} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-textSecondary">
                        {req.sources[0]?.sourceRef?.label ?? req.origin}
                        {req.commentCount > 0 && (
                          <span className="ml-2 inline-flex items-center gap-0.5">
                            <MessageSquare className="h-3 w-3" />
                            {req.commentCount}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {selected && (
            <aside className="card space-y-4 p-5 lg:col-span-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-textPrimary">
                      {selected.code}
                    </span>
                    <StatusBadge status={selected.status} />
                    <GroundingBadge grounding={selected.groundingType} />
                  </div>
                  <p className="mt-1 font-mono text-[10px] text-textSecondary">
                    v{selected.version} · {selected.origin}
                    {selected.reviewedByName ? ` · Reviewed by ${selected.reviewedByName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selected.status !== RequirementStatus.APPROVED && (
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      title="Delete requirement"
                      aria-label={`Delete ${selected.code}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                  <button type="button" onClick={() => setSelected(null)} aria-label="Close detail">
                    <X className="h-4 w-4 text-textSecondary" />
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <input
                  className="input font-medium"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
                <textarea
                  rows={4}
                  className="input text-xs"
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                />
                <button type="button" onClick={handleSaveEdit} className="btn-secondary w-full">
                  Save Edits
                </button>
              </div>

              {selected.sources.length > 0 && (
                <div className="rounded-lg border border-borderSubtle bg-slate-50 p-3 dark:bg-slate-900/50">
                  <div className="mb-1 text-[11px] font-semibold text-textSecondary">
                    Source Traceability
                  </div>
                  {selected.sources.map((s) => (
                    <div key={s.id} className="space-y-1 text-xs">
                      <Link
                        href={`/projects/${projectId}/documents/${s.documentId}/analyze?chunk=${s.chunkId ?? ''}`}
                        className="font-mono font-medium text-accent hover:underline"
                      >
                        {s.documentTitle} · {s.sourceRef.label} ↗
                      </Link>
                      {s.quote && (
                        <blockquote className="border-l-2 border-accent/50 pl-2 text-[11px] italic text-textSecondary">
                          “{s.quote}”
                        </blockquote>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 border-t border-borderSubtle pt-3">
                <div className="text-[11px] font-semibold text-textSecondary">Review Decision</div>
                <input
                  className="input text-xs"
                  placeholder="Optional review note..."
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => handleReview(RequirementStatus.UNDER_REVIEW)}
                    className="btn-secondary text-xs"
                  >
                    In Review
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReview(RequirementStatus.APPROVED)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReview(RequirementStatus.REJECTED)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-xs font-medium text-white hover:bg-rose-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>

              <div className="space-y-2 border-t border-borderSubtle pt-3">
                <div className="text-[11px] font-semibold text-textSecondary">
                  Comments ({selected.comments.length})
                </div>
                <div className="max-h-32 space-y-2 overflow-y-auto">
                  {selected.comments.map((c) => (
                    <div key={c.id} className="rounded bg-slate-50 p-2 text-xs dark:bg-slate-900/60">
                      <span className="font-medium text-textPrimary">{c.authorName}:</span>{' '}
                      <span className="text-textSecondary">{c.body}</span>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleAddComment} className="flex gap-2">
                  <input
                    className="input flex-1 text-xs"
                    placeholder="Add comment..."
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                  />
                  <button type="submit" className="btn-secondary text-xs">
                    Post
                  </button>
                </form>
              </div>

              <div className="space-y-1.5 border-t border-borderSubtle pt-3">
                <div className="text-[11px] font-semibold text-textSecondary">Revision History</div>
                <ul className="max-h-28 space-y-1 overflow-y-auto text-[11px] text-textSecondary">
                  {selected.revisions.map((rev) => (
                    <li key={rev.id}>
                      <span className="font-mono font-medium text-textPrimary">{rev.changeType}</span>{' '}
                      by {rev.changedByName} · {new Date(rev.createdAt).toLocaleString()}
                      {rev.note ? ` — ${rev.note}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          )}
        </div>
      </div>
    </AppShell>
  );
}
