'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, FolderKanban, ListChecks, Search, X } from 'lucide-react';
import type { GlobalSearchResult } from '@analystiq/shared';
import { apiFetch } from '@/lib/api';

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GlobalSearchResult>({
    projects: [],
    documents: [],
    requirements: [],
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults({ projects: [], documents: [], requirements: [] });
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setResults({ projects: [], documents: [], requirements: [] });
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await apiFetch<GlobalSearchResult>(
          `/search?q=${encodeURIComponent(query.trim())}`,
        );
        setResults(res);
      } catch {
        // Ignore transient search errors
      } finally {
        setLoading(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const total =
    results.projects.length + results.documents.length + results.requirements.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-20 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-borderSubtle bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-borderSubtle px-4 py-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            className="flex-1 bg-transparent text-sm text-textPrimary placeholder:text-slate-400 focus:outline-none"
            placeholder="Jump to projects, documents, or requirements (e.g., BR-001)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" onClick={onClose} aria-label="Close search">
            <X className="h-4 w-4 text-slate-400 hover:text-textPrimary" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-3 text-xs">
          {query.trim().length < 2 ? (
            <p className="px-2 py-4 text-center text-textSecondary">
              Type at least 2 characters to search across your authorized workspace.
            </p>
          ) : loading ? (
            <p className="px-2 py-4 text-center text-textSecondary">Searching...</p>
          ) : total === 0 ? (
            <p className="px-2 py-4 text-center text-textSecondary">
              No matching projects, documents, or requirements.
            </p>
          ) : (
            <div className="space-y-3">
              {results.projects.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Projects
                  </div>
                  {results.projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => go(`/projects/${p.id}`)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <FolderKanban className="h-4 w-4 text-accent" />
                      <span className="flex-1 truncate font-medium text-textPrimary">{p.name}</span>
                      <span className="font-mono text-[10px] text-textSecondary">{p.targetErp}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.documents.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Documents
                  </div>
                  {results.documents.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => go(`/projects/${d.projectId}/documents/${d.id}/analyze`)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <FileText className="h-4 w-4 text-sky-500" />
                      <span className="flex-1 truncate font-medium text-textPrimary">{d.title}</span>
                      <span className="font-mono text-[10px] text-textSecondary">{d.status}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.requirements.length > 0 && (
                <div>
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Requirements
                  </div>
                  {results.requirements.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => go(`/projects/${r.projectId}/requirements`)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <ListChecks className="h-4 w-4 text-emerald-500" />
                      <span className="font-mono text-[10px] font-semibold text-accent">{r.code}</span>
                      <span className="flex-1 truncate text-textPrimary">{r.title}</span>
                      <span className="font-mono text-[10px] text-textSecondary">{r.status}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
