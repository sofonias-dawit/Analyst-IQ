'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PlugZap,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AiProviderType,
  GlobalRole,
  type AiSettingsView,
  type AiTestConnectionResult,
  type PaginatedResponse,
  type PublicUser,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { useToast } from '@/components/toast-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function SettingsPage() {
  const { user, setUser } = useAuth();
  const { notify } = useToast();

  // Profile & password
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Admin AI settings
  const [ai, setAi] = useState<AiSettingsView | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<AiTestConnectionResult | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  // Admin user management
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);

  const loadAdminUsers = useCallback(async () => {
    if (user?.globalRole !== GlobalRole.ADMIN) return;
    setUsersLoading(true);
    try {
      const res = await apiFetch<PaginatedResponse<PublicUser>>('/admin/users?limit=50');
      setUsers(res.data);
    } catch {
      // Ignore non-admin
    } finally {
      setUsersLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user?.fullName) setFullName(user.fullName);
    if (user?.globalRole === GlobalRole.ADMIN) {
      apiFetch<AiSettingsView>('/settings/ai')
        .then(setAi)
        .catch((err) => setAiErr(err instanceof ApiClientError ? err.message : 'Unable to load AI settings.'));
      void loadAdminUsers();
    }
  }, [user, loadAdminUsers]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      setUser(res.user);
      notify('Profile updated.');
    } catch (err) {
      setProfileErr(err instanceof ApiClientError ? err.message : 'Failed to update profile.');
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setProfileErr(null);
    try {
      await apiFetch('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password updated successfully.');
    } catch (err) {
      setProfileErr(err instanceof ApiClientError ? err.message : 'Password change failed.');
    }
  }

  async function saveAi(e: React.FormEvent) {
    e.preventDefault();
    if (!ai) return;
    setAiErr(null);
    try {
      const updated = await apiFetch<AiSettingsView>('/settings/ai', {
        method: 'PATCH',
        body: JSON.stringify({
          provider: ai.provider,
          allowExternalEgress: ai.allowExternalEgress,
          ollamaBaseUrl: ai.ollamaBaseUrl,
          chatModel: ai.chatModel,
          embedModel: ai.embedModel,
          requestTimeoutMs: ai.requestTimeoutMs,
          maxUploadMb: ai.maxUploadMb,
        }),
      });
      setAi(updated);
      notify('AI settings saved.');
    } catch (err) {
      setAiErr(err instanceof ApiClientError ? err.message : 'Failed to update AI settings.');
    }
  }

  async function testConnection() {
    setTestingAi(true);
    setTestResult(null);
    try {
      const res = await apiFetch<AiTestConnectionResult>('/settings/ai/test', { method: 'POST' });
      setTestResult(res);
      notify(res.message, res.ok ? 'success' : 'error');
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Connection test failed.', 'error');
    } finally {
      setTestingAi(false);
    }
  }

  async function updateUserRole(targetId: string, globalRole: GlobalRole) {
    try {
      await apiFetch(`/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ globalRole }),
      });
      notify('User role updated.');
      await loadAdminUsers();
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Role update failed.', 'error');
    }
  }

  async function toggleUserActive(target: PublicUser) {
    try {
      await apiFetch(`/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      notify(target.isActive ? `Deactivated ${target.email}.` : `Activated ${target.email}.`);
      await loadAdminUsers();
    } catch (err) {
      notify(err instanceof ApiClientError ? err.message : 'Update failed.', 'error');
    }
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Manage your account, security, AI provider connection, and team roles."
    >
      <div className="max-w-4xl space-y-6">
        {profileErr && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            {profileErr}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveProfile} className="card space-y-4 p-6">
            <h2 className="text-sm font-semibold text-textPrimary">User Profile</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-textSecondary">Full Name</label>
              <input
                required
                minLength={2}
                className="input"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-textSecondary">Role</label>
              <input disabled className="input opacity-70" value={user?.globalRole ?? ''} />
            </div>
            <button type="submit" className="btn-primary">
              Save Profile
            </button>
          </form>

          <form onSubmit={changePassword} className="card space-y-4 p-6">
            <h2 className="text-sm font-semibold text-textPrimary">Change Password</h2>
            <div>
              <label className="mb-1 block text-xs font-medium text-textSecondary">
                Current Password
              </label>
              <input
                required
                type="password"
                className="input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-textSecondary">
                New Password (min. 10 characters)
              </label>
              <input
                required
                type="password"
                minLength={10}
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-secondary">
              Update Password
            </button>
          </form>
        </div>

        {user?.globalRole === GlobalRole.ADMIN && ai && (
          <form onSubmit={saveAi} className="card space-y-4 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-textPrimary">
                AI Engine Configuration (Admin)
              </h2>
              {ai.externalWarningActive ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" /> External Egress Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" /> Local-Only / Private
                </span>
              )}
            </div>

            {ai.externalWarningActive && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                Warning: External AI egress is enabled. Only analyze synthetic or non-confidential
                documents with free cloud tiers.
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Active AI Provider
                </label>
                <select
                  className="input"
                  value={ai.provider}
                  onChange={(e) => setAi({ ...ai, provider: e.target.value as AiProviderType })}
                >
                  <option value={AiProviderType.OLLAMA}>Ollama (Local Private — Default)</option>
                  <option value={AiProviderType.OPENAI_COMPATIBLE}>
                    OpenAI-Compatible (Groq / OpenRouter / vLLM)
                  </option>
                  <option value={AiProviderType.GEMINI}>Google Gemini API (Free Tier)</option>
                  <option value={AiProviderType.MOCK}>Mock (Deterministic Offline Demo)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Chat / Extraction Model
                </label>
                <input
                  className="input font-mono"
                  value={ai.chatModel}
                  onChange={(e) => setAi({ ...ai, chatModel: e.target.value })}
                  list="ollama-installed-models"
                />
                {testResult?.models && testResult.models.length > 0 && (
                  <datalist id="ollama-installed-models">
                    {testResult.models.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Ollama Base URL
                </label>
                <input
                  className="input font-mono"
                  value={ai.ollamaBaseUrl}
                  onChange={(e) => setAi({ ...ai, ollamaBaseUrl: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-textSecondary">
                  Embedding Model
                </label>
                <input
                  className="input font-mono"
                  value={ai.embedModel}
                  onChange={(e) => setAi({ ...ai, embedModel: e.target.value })}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-textPrimary">
              <input
                type="checkbox"
                checked={ai.allowExternalEgress}
                onChange={(e) => setAi({ ...ai, allowExternalEgress: e.target.checked })}
              />
              Explicitly allow outbound document text to external AI APIs
            </label>

            {testResult && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                  testResult.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>
                  {testResult.message} ({testResult.latencyMs}ms)
                </span>
              </div>
            )}

            {aiErr && <p className="text-xs text-rose-600">{aiErr}</p>}

            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-primary">
                Save AI Settings
              </button>
              <button
                type="button"
                disabled={testingAi}
                onClick={testConnection}
                className="btn-secondary"
              >
                <PlugZap className="h-4 w-4" />
                {testingAi ? 'Testing...' : 'Test Connection'}
              </button>
            </div>
          </form>
        )}

        {user?.globalRole === GlobalRole.ADMIN && (
          <section className="card overflow-x-auto p-6">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              <h2 className="text-sm font-semibold text-textPrimary">
                Team & Roles Management (Admin)
              </h2>
            </div>
            {usersLoading ? (
              <p className="text-xs text-textSecondary">Loading users...</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-borderSubtle text-textSecondary">
                  <tr>
                    <th className="py-2 pr-4 font-medium">User</th>
                    <th className="py-2 pr-4 font-medium">Role</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 text-right font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSubtle">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-medium text-textPrimary">{u.fullName}</div>
                        <div className="text-[11px] text-textSecondary">{u.email}</div>
                      </td>
                      <td className="py-2.5 pr-4">
                        <select
                          className="input w-40 py-1 text-xs"
                          value={u.globalRole}
                          onChange={(e) => updateUserRole(u.id, e.target.value as GlobalRole)}
                        >
                          {Object.values(GlobalRole).map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            u.isActive
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => toggleUserActive(u)}
                            className="btn-secondary py-1 text-[11px]"
                          >
                            {u.isActive ? 'Deactivate' : 'Reactivate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
