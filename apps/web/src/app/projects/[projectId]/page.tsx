'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Archive, ArrowLeft, RotateCcw, Trash2, UserPlus } from 'lucide-react';
import {
  ProjectRole,
  ProjectStatus,
  type ProjectSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

interface MemberRow {
  id: string;
  userId: string;
  role: ProjectRole;
  createdAt: string;
  user: { id: string; email: string; fullName: string; globalRole: string };
}

interface ActivityRow {
  id: string;
  action: string;
  actorName: string;
  createdAt: string;
}

export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<ProjectRole>(ProjectRole.ANALYST);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [projRes, memRes, actRes] = await Promise.all([
        apiFetch<ProjectSummary>(`/projects/${projectId}`),
        apiFetch<{ data: MemberRow[] }>(`/projects/${projectId}/members`),
        apiFetch<{ data: ActivityRow[] }>(`/projects/${projectId}/activity`),
      ]);
      setProject(projRes);
      setMembers(memRes.data);
      setActivity(actRes.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load project.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const isOwner = project?.myRole === ProjectRole.OWNER;

  async function toggleArchive() {
    if (!project) return;
    const nextStatus =
      project.status === ProjectStatus.ACTIVE ? ProjectStatus.ARCHIVED : ProjectStatus.ACTIVE;
    await apiFetch(`/projects/${projectId}/archive`, {
      method: 'POST',
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail, role: memberRole }),
      });
      setMemberEmail('');
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to add member.');
    }
  }

  async function handleRemoveMember(memberId: string) {
    setError(null);
    try {
      await apiFetch(`/projects/${projectId}/members/${memberId}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to remove member.');
    }
  }

  return (
    <AppShell
      title={project?.name ?? 'Project'}
      subtitle={project?.description ?? 'Loading project overview...'}
      actions={
        <div className="flex items-center gap-2">
          <Link href="/projects" className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Projects
          </Link>
          <Link href={`/projects/${projectId}/documents`} className="btn-secondary">
            Documents
          </Link>
          <Link href={`/projects/${projectId}/requirements`} className="btn-secondary">
            Requirements
          </Link>
          <Link href={`/projects/${projectId}/artifacts`} className="btn-secondary">
            Docs & Exports
          </Link>
          <Link href={`/projects/${projectId}/rtm`} className="btn-secondary">
            RTM & Gaps
          </Link>
          <Link href={`/projects/${projectId}/diagrams`} className="btn-secondary">
            Diagrams
          </Link>
          <Link href={`/projects/${projectId}/assistant`} className="btn-primary">
            AI Assistant
          </Link>
          {isOwner && project && (
            <button type="button" onClick={toggleArchive} className="btn-secondary">
              {project.status === ProjectStatus.ACTIVE ? (
                <>
                  <Archive className="h-4 w-4" /> Archive
                </>
              ) : (
                <>
                  <RotateCcw className="h-4 w-4" /> Restore
                </>
              )}
            </button>
          )}
        </div>
      }
    >
      {loading && <div className="card h-48 animate-pulse bg-slate-200/60 dark:bg-slate-800/60" />}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {project && !loading && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Documents', val: project.documentCount },
              { label: 'Extracted Reqs', val: project.requirementCount },
              { label: 'Approved Reqs', val: project.approvedRequirementCount },
              { label: 'Open Findings', val: project.openFindingCount },
            ].map((s) => (
              <div key={s.label} className="card p-4">
                <div className="text-xs text-textSecondary">{s.label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums text-textPrimary">
                  {s.val}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-textPrimary">Project Members</h2>
              <ul className="space-y-2.5">
                {members.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between rounded-lg border border-borderSubtle px-3 py-2"
                  >
                    <div>
                      <div className="text-xs font-medium text-textPrimary">{m.user.fullName}</div>
                      <div className="text-[11px] text-textSecondary">{m.user.email}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-textSecondary dark:bg-slate-800">
                        {m.role}
                      </span>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Remove ${m.user.email}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {isOwner && (
                <form onSubmit={handleAddMember} className="mt-4 flex flex-wrap gap-2 border-t border-borderSubtle pt-4">
                  <input
                    required
                    type="email"
                    className="input flex-1 min-w-[160px]"
                    placeholder="user@company.com"
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                  />
                  <select
                    className="input w-32"
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as ProjectRole)}
                  >
                    {Object.values(ProjectRole).map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn-primary">
                    <UserPlus className="h-4 w-4" />
                    Add
                  </button>
                </form>
              )}
            </section>

            <section className="card p-5">
              <h2 className="mb-4 text-sm font-semibold text-textPrimary">Activity Log</h2>
              {activity.length === 0 ? (
                <p className="text-xs text-textSecondary">No activity recorded yet.</p>
              ) : (
                <ul className="space-y-3">
                  {activity.map((item) => (
                    <li key={item.id} className="border-b border-borderSubtle pb-2.5 last:border-0">
                      <div className="text-xs font-medium text-textPrimary">
                        {item.action.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[11px] text-textSecondary">
                        {item.actorName} · {new Date(item.createdAt).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
