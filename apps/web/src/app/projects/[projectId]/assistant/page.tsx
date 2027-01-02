'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertCircle, ArrowLeft, Bot, Plus, Send } from 'lucide-react';
import type {
  AssistantAnswerResponse,
  AssistantMessageView,
  AssistantThreadSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

const STARTER_PROMPTS = [
  'What are the approval procedures for purchase requisitions?',
  'Who is responsible for reviewing requests?',
  'What business rules apply to procurement?',
  'What clarification questions are still open?',
];

export default function ProjectAssistantPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [threads, setThreads] = useState<AssistantThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessageView[]>([]);
  const [question, setQuestion] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: AssistantThreadSummary[] }>(
        `/projects/${projectId}/assistant/threads`,
      );
      setThreads(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load assistant threads.');
    }
  }, [projectId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  async function openThread(threadId: string) {
    setActiveThreadId(threadId);
    const res = await apiFetch<{ data: AssistantMessageView[] }>(
      `/projects/${projectId}/assistant/threads/${threadId}/messages`,
    );
    setMessages(res.data);
  }

  async function handleAsk(promptText?: string) {
    const q = (promptText ?? question).trim();
    if (q.length < 3) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiFetch<AssistantAnswerResponse>(
        `/projects/${projectId}/assistant/ask`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(activeThreadId ? { threadId: activeThreadId } : {}),
            question: q,
          }),
        },
      );
      setActiveThreadId(res.threadId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setQuestion('');
      await loadThreads();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to query assistant.');
    } finally {
      setSending(false);
    }
  }

  return (
    <AppShell
      title="AI Business Assistant"
      subtitle="Answers strictly from authorized records in this project with source citations. Never invents company policies."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" /> Project
          </Link>
          <button
            type="button"
            onClick={() => {
              setActiveThreadId(null);
              setMessages([]);
            }}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" /> New Thread
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-12">
        <aside className="card p-4 lg:col-span-3">
          <h2 className="mb-3 text-sm font-semibold text-textPrimary">Conversations</h2>
          {threads.length === 0 ? (
            <p className="text-xs text-textSecondary">No conversations yet.</p>
          ) : (
            <ul className="space-y-1.5">
              {threads.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => openThread(t.id)}
                    className={`w-full rounded-lg border p-2.5 text-left text-xs ${
                      activeThreadId === t.id
                        ? 'border-accent bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-borderSubtle'
                    }`}
                  >
                    <div className="truncate font-medium text-textPrimary">{t.title}</div>
                    <div className="font-mono text-[10px] text-textSecondary">
                      {t.messageCount} messages
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="card flex h-[calc(100vh-12rem)] flex-col overflow-hidden lg:col-span-9">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <Bot className="mb-3 h-8 w-8 text-accent" />
                <p className="text-sm font-medium text-textPrimary">
                  Ask a question grounded in your project documents
                </p>
                <p className="mt-1 max-w-md text-xs text-textSecondary">
                  Every answer cites authorized project records directly and declines to speculate
                  when evidence is unavailable.
                </p>
                <div className="mt-5 grid max-w-xl gap-2 sm:grid-cols-2">
                  {STARTER_PROMPTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleAsk(p)}
                      className="rounded-lg border border-borderSubtle bg-surface p-3 text-left text-xs text-textPrimary transition hover:border-accent"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-3xl rounded-xl p-4 text-xs ${
                    m.role === 'USER'
                      ? 'ml-auto bg-accent text-white'
                      : m.insufficientData
                        ? 'border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200'
                        : 'border border-borderSubtle bg-slate-50 text-textPrimary dark:bg-slate-900/50'
                  }`}
                >
                  {m.insufficientData && (
                    <div className="mb-1.5 flex items-center gap-1.5 font-semibold">
                      <AlertCircle className="h-3.5 w-3.5" /> Insufficient Project Evidence
                    </div>
                  )}
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  {m.citations.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5 border-t border-borderSubtle pt-2.5">
                      {m.citations.map((c, idx) =>
                        c.documentId ? (
                          <Link
                            key={idx}
                            href={`/projects/${projectId}/documents/${c.documentId}/analyze?chunk=${c.chunkId ?? ''}`}
                            className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-medium text-blue-800 hover:underline dark:bg-blue-950 dark:text-blue-300"
                          >
                            {c.title} ({c.sourceLabel})
                          </Link>
                        ) : (
                          <span
                            key={idx}
                            className="rounded bg-slate-200 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {c.title} ({c.sourceLabel})
                          </span>
                        ),
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAsk();
            }}
            className="flex gap-2 border-t border-borderSubtle p-4"
          >
            <input
              className="input flex-1 text-xs"
              placeholder="Ask about approval rules, actors, requirements, or open questions..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button type="submit" disabled={sending || question.trim().length < 3} className="btn-primary">
              <Send className="h-4 w-4" />
              {sending ? 'Searching...' : 'Ask'}
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
