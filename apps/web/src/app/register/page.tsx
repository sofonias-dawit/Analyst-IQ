'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import type { PublicUser } from '@analystiq/shared';
import { useAuth } from '@/components/auth-provider';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: PublicUser }>(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        },
        false,
      );
      setUser(res.user);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to register.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sidebar text-white shadow">
            <FileText className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-textPrimary">
            Create AnalystIQ Account
          </h1>
          <p className="mt-1 text-xs text-textSecondary">
            The first account created on a fresh instance becomes Administrator.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card space-y-4 p-6">
          <div>
            <label htmlFor="fullName" className="mb-1.5 block text-xs font-medium text-textSecondary">
              Full Name
            </label>
            <input
              id="fullName"
              type="text"
              required
              minLength={2}
              className="input"
              placeholder="Sara Bekele"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-textSecondary">
              Work Email
            </label>
            <input
              id="email"
              type="email"
              required
              className="input"
              placeholder="sara@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-textSecondary">
              Password (min. 10 characters)
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={10}
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Creating account...' : 'Create account'}
          </button>

          <p className="text-center text-xs text-textSecondary">
            Already registered?{' '}
            <Link href="/login" className="font-medium text-accent hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
