'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import {
  AiProviderType,
  GlobalRole,
  type AiSettingsView,
  type PublicUser,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/auth-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function SettingsPage() {
  const { user, setUser } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [ai, setAi] = useState<AiSettingsView | null>(null);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);

  useEffect(() => {
    if (user?.fullName) setFullName(user.fullName);
    if (user?.globalRole === GlobalRole.ADMIN) {
      apiFetch<AiSettingsView>('/settings/ai')
        .then(setAi)
        .catch((err) => setAiErr(err instanceof ApiClientError ? err.message : 'Unable to load AI settings.'));
    }
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const res = await apiFetch<{ user: PublicUser }>('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      setUser(res.user);
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileErr(err instanceof ApiClientError ? err.message : 'Failed to update profile.');
    }
  }

  async function saveAi(e: React.FormEvent) {
    e.preventDefault();
    if (!ai) return;
    setAiMsg(null);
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
      setAiMsg('AI configuration saved.');
    } catch (err) {
      setAiErr(err instanceof ApiClientError ? err.message : 'Failed to update AI settings.');
    }
  }

  return (
    <AppShell title="Settings" subtitle="Manage your profile and runtime AI provider settings.">
      <div className="max-w-3xl space-y-6">
        <form onSubmit={saveProfile} className="card space-y-4 p-6">
          <h2 className="text-sm font-semibold text-textPrimary">User Profile</h2>
          <div className="grid gap-4 sm:grid-cols-2">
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
          </div>
          {profileMsg && <p className="text-xs text-emerald-600">{profileMsg}</p>}
          {profileErr && <p className="text-xs text-rose-600">{profileErr}</p>}
          <button type="submit" className="btn-primary">
            Save Profile
          </button>
        </form>

        {user?.globalRole === GlobalRole.ADMIN && ai && (
          <form onSubmit={saveAi} className="card space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-textPrimary">
                AI Engine Configuration (Admin)
              </h2>
              {ai.externalWarningActive ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" /> External Egress Active
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" /> Local-Only Mode
                </span>
              )}
            </div>

            {ai.externalWarningActive && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
                Warning: External AI egress is enabled. Only analyze synthetic or non-confidential
                documents with free cloud tiers (Gemini free tier may use inputs for model
                improvement).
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
                  onChange={(e) =>
                    setAi({ ...ai, provider: e.target.value as AiProviderType })
                  }
                >
                  <option value={AiProviderType.OLLAMA}>Ollama (Local Private — Default)</option>
                  <option value={AiProviderType.OPENAI_COMPATIBLE}>
                    OpenAI-Compatible (Groq / OpenRouter / vLLM)
                  </option>
                  <option value={AiProviderType.GEMINI}>Google Gemini API (Free Tier)</option>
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
                />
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

            {aiMsg && <p className="text-xs text-emerald-600">{aiMsg}</p>}
            {aiErr && <p className="text-xs text-rose-600">{aiErr}</p>}
            <button type="submit" className="btn-primary">
              Save AI Settings
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}
