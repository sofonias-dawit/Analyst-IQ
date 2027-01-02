'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { FolderKanban, Plus, Search } from 'lucide-react';
import {
  GlobalRole,
  ProjectStatus,
  TargetErp,
  type PaginatedResponse,
  type ProjectSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function ProjectsPage() {
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState<ProjectStatus>(ProjectStatus.ACTIVE);
  const [search, setSearch] = useState('');
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetErp, setTargetErp] = useState<TargetErp>(TargetErp.ODOO);
  const [saving, setSaving] = useState(false);

  const canCreate =
    user?.globalRole === GlobalRole.ADMIN || user?.globalRole === GlobalRole.BUSINESS_ANALYST;

  const loadProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ status: statusFilter });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch<PaginatedResponse<ProjectSummary>>(`/projects?${params}`);
      setProjects(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch<ProjectSummary>('/projects', {
        method: 'POST',
        body: JSON.stringify({ name, description: description || undefined, targetErp }),
      });
      setName('');
      setDescription('');
      setShowCreate(false);
      await loadProjects();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to create project.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Projects"
      subtitle="Each project isolates its own documents, requirements, findings, and generated specifications."
      actions={
        canCreate ? (
          <button type="button" onClick={() => setShowCreate(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            New Project
          </button>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1 max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              className="input pl-9"
              placeholder="Search projects..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex rounded-lg border border-borderSubtle bg-surface p-0.5 text-xs">
            {[ProjectStatus.ACTIVE, ProjectStatus.ARCHIVED].map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 font-medium transition ${
                  statusFilter === status
                    ? 'bg-accent text-white'
                    : 'text-textSecondary hover:text-textPrimary'
                }`}
              >
                {status === ProjectStatus.ACTIVE ? 'Active' : 'Archived'}
              </button>
            ))}
          </div>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} className="card space-y-4 p-5">
            <div className="text-sm font-semibold text-textPrimary">Create Analysis Project</div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Project Name
                </label>
                <input
                  required
                  minLength={2}
                  className="input"
                  placeholder="e.g., Procurement Digitization"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Target ERP
                </label>
                <select
                  className="input"
                  value={targetErp}
                  onChange={(e) => setTargetErp(e.target.value as TargetErp)}
                >
                  {Object.values(TargetErp).map((erp) => (
                    <option key={erp} value={erp}>
                      {erp}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-textSecondary">
                Description
              </label>
              <textarea
                rows={3}
                className="input"
                placeholder="Scope, departments, and operational manuals covered by this analysis..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Creating...' : 'Create Project'}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="card border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>
        )}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="card h-40 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <div className="card p-10 text-center">
            <FolderKanban className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 text-sm font-medium text-textPrimary">No projects found</p>
            <p className="mt-1 text-xs text-textSecondary">
              Create a project to begin uploading operational manuals in Phase 3.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {projects.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="card flex flex-col justify-between p-5 transition hover:border-blue-500/60"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold text-textPrimary">{p.name}</h2>
                    <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-textSecondary dark:bg-slate-800">
                      {p.targetErp}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-xs text-textSecondary">
                    {p.description || 'No description provided.'}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-borderSubtle pt-3 text-[11px] text-textSecondary">
                  <span>
                    {p.documentCount} docs · {p.requirementCount} reqs · {p.memberCount} members
                  </span>
                  <span className="font-mono">{p.myRole ?? 'ADMIN'}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
