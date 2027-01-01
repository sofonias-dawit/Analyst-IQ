'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch, ApiClientError } from '@/lib/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>(
        '/auth/password-reset/request',
        { method: 'POST', body: JSON.stringify({ email }) },
        false,
      );
      setMessage(res.message);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to request reset.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <h1 className="text-xl font-semibold text-textPrimary">Reset Password</h1>
          <p className="mt-1 text-xs text-textSecondary">
            Enter your account email to request a single-use reset token.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card space-y-4 p-6">
          <input
            type="email"
            required
            className="input"
            placeholder="analyst@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {message && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}
          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? 'Sending...' : 'Request reset token'}
          </button>
          <p className="text-center text-xs text-textSecondary">
            <Link href="/login" className="text-accent hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
