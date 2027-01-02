'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  addEdge,
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ArrowLeft, Download, Plus, Save, Trash2, Workflow } from 'lucide-react';
import type {
  DiagramEdge,
  DiagramNode,
  ProcessDiagramDetail,
  ProcessDiagramSummary,
} from '@analystiq/shared';
import { AppShell } from '@/components/app-shell';
import { apiFetch, ApiClientError } from '@/lib/api';

const NODE_STYLE_MAP: Record<DiagramNode['type'], React.CSSProperties> = {
  start: { background: '#0F172A', color: '#FFFFFF', borderRadius: 999, border: '2px solid #2563EB' },
  end: { background: '#065F46', color: '#FFFFFF', borderRadius: 999, border: '2px solid #10B981' },
  activity: { background: '#FFFFFF', color: '#0F172A', border: '1px solid #CBD5E1', borderRadius: 8 },
  decision: { background: '#FEF3C7', color: '#92400E', border: '2px solid #F59E0B', borderRadius: 8 },
  approval: { background: '#EFF6FF', color: '#1E3A8A', border: '2px solid #2563EB', borderRadius: 8 },
  exception: { background: '#FFF1F2', color: '#9F1239', border: '1px dashed #F43F5E', borderRadius: 8 },
};

function toFlowNodes(nodes: DiagramNode[]): Node[] {
  return nodes.map((n) => ({
    id: n.id,
    type: 'default',
    position: n.position,
    data: { label: n.data.label, meta: n.data, semanticType: n.type },
    style: { ...NODE_STYLE_MAP[n.type], padding: '8px 12px', fontSize: 12, fontWeight: 500 },
  }));
}

function toFlowEdges(edges: DiagramEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: e.label,
    animated: Boolean(e.label),
  }));
}

export default function ProjectDiagramsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const [diagrams, setDiagrams] = useState<ProcessDiagramSummary[]>([]);
  const [active, setActive] = useState<ProcessDiagramDetail | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: ProcessDiagramSummary[] }>(`/projects/${projectId}/diagrams`);
      setDiagrams(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load diagrams.');
    }
  }, [projectId]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function openDiagram(id: string) {
    const detail = await apiFetch<ProcessDiagramDetail>(`/projects/${projectId}/diagrams/${id}`);
    setActive(detail);
    setNodes(toFlowNodes(detail.nodes));
    setEdges(toFlowEdges(detail.edges));
    setSelectedNodeId(null);
  }

  async function handleGenerate() {
    setError(null);
    setNotice(null);
    try {
      const created = await apiFetch<ProcessDiagramDetail>(`/projects/${projectId}/diagrams/generate`, {
        method: 'POST',
        body: JSON.stringify({ title: 'Extracted Business Process Workflow' }),
      });
      setActive(created);
      setNodes(toFlowNodes(created.nodes));
      setEdges(toFlowEdges(created.edges));
      setNotice(`Generated workflow with ${created.nodeCount} nodes and ${created.edgeCount} connections.`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate diagram.');
    }
  }

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges],
  );

  function addNode(type: DiagramNode['type']) {
    const id = `${type}-${Date.now()}`;
    const newNode: Node = {
      id,
      type: 'default',
      position: { x: 180 + Math.round(Math.random() * 140), y: 120 + Math.round(Math.random() * 140) },
      data: { label: `New ${type}`, meta: { label: `New ${type}` }, semanticType: type },
      style: { ...NODE_STYLE_MAP[type], padding: '8px 12px', fontSize: 12, fontWeight: 500 },
    };
    setNodes((prev) => [...prev, newNode]);
  }

  function serializeNodes(): DiagramNode[] {
    return nodes.map((n) => ({
      id: n.id,
      type: ((n.data as { semanticType?: DiagramNode['type'] }).semanticType ?? 'activity'),
      position: n.position,
      data: {
        label: String((n.data as { label?: unknown }).label ?? 'Step'),
        ...((n.data as { meta?: Record<string, string | undefined> }).meta ?? {}),
      },
    }));
  }

  async function handleSave() {
    if (!active) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiFetch<ProcessDiagramDetail>(`/projects/${projectId}/diagrams/${active.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          version: active.version,
          nodes: serializeNodes(),
          edges: edges.map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            label: typeof e.label === 'string' ? e.label : undefined,
          })),
        }),
      });
      setActive(updated);
      setNotice(`Saved workflow (v${updated.version}).`);
      await loadList();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to save diagram.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportJson() {
    if (!active) return;
    const blob = new Blob(
      [JSON.stringify({ title: active.title, nodes: serializeNodes(), edges }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${active.title.replace(/\s+/g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title="Process Diagrams"
      subtitle="Editable business workflow diagrams derived from project requirements and approval rules (not strict BPMN 2.0)."
      actions={
        <div className="flex items-center gap-2">
          <Link href={`/projects/${projectId}`} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" /> Project
          </Link>
          <button type="button" onClick={handleGenerate} className="btn-primary">
            <Plus className="h-4 w-4" /> Generate from Project
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800">{notice}</div>}
        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">{error}</div>}

        <div className="grid gap-4 lg:grid-cols-12">
          <aside className="card space-y-3 p-4 lg:col-span-3">
            <h2 className="text-sm font-semibold text-textPrimary">Saved Workflows</h2>
            {diagrams.length === 0 ? (
              <div className="rounded border border-dashed border-borderSubtle p-4 text-center text-xs text-textSecondary">
                <Workflow className="mx-auto mb-2 h-5 w-5 text-slate-400" />
                No diagrams yet. Generate one from your project rules and requirements.
              </div>
            ) : (
              <ul className="space-y-2">
                {diagrams.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => openDiagram(d.id)}
                      className={`w-full rounded-lg border p-2.5 text-left text-xs ${
                        active?.id === d.id
                          ? 'border-accent bg-blue-50/70 dark:bg-blue-950/30'
                          : 'border-borderSubtle'
                      }`}
                    >
                      <div className="font-medium text-textPrimary">{d.title}</div>
                      <div className="font-mono text-[10px] text-textSecondary">
                        v{d.version} · {d.nodeCount} nodes · {d.edgeCount} edges
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {active && (
              <div className="space-y-2 border-t border-borderSubtle pt-3">
                <div className="text-[11px] font-semibold text-textSecondary">Add Node</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['activity', 'decision', 'approval', 'exception'] as const).map((t) => (
                    <button key={t} type="button" onClick={() => addNode(t)} className="btn-secondary py-1 text-[11px] capitalize">
                      + {t}
                    </button>
                  ))}
                </div>
                {selectedNodeId && (
                  <div className="space-y-1.5 border-t border-borderSubtle pt-2">
                    <label className="text-[10px] font-semibold text-textSecondary">Edit Selected Label</label>
                    <input
                      className="input text-xs"
                      value={labelInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLabelInput(val);
                        setNodes((nds) =>
                          nds.map((n) =>
                            n.id === selectedNodeId ? { ...n, data: { ...n.data, label: val } } : n,
                          ),
                        );
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
                        setEdges((eds) =>
                          eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId),
                        );
                        setSelectedNodeId(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" /> Delete node
                    </button>
                  </div>
                )}
              </div>
            )}
          </aside>

          <section className="card flex h-[calc(100vh-12rem)] flex-col overflow-hidden lg:col-span-9">
            <div className="flex items-center justify-between border-b border-borderSubtle px-4 py-2.5">
              <span className="text-xs font-semibold text-textPrimary">
                {active ? `${active.title} (v${active.version})` : 'Select or generate a diagram'}
              </span>
              {active && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={handleExportJson} className="btn-secondary py-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> JSON
                  </button>
                  <button type="button" onClick={handleSave} disabled={saving} className="btn-primary py-1.5 text-xs">
                    <Save className="h-3.5 w-3.5" /> {saving ? 'Saving...' : 'Save'}
                  </button>
                </div>
              )}
            </div>
            <div className="flex-1 bg-slate-50 dark:bg-slate-900">
              {active ? (
                <ReactFlow
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  onConnect={onConnect}
                  onNodeClick={(_e, node) => {
                    setSelectedNodeId(node.id);
                    setLabelInput(String((node.data as { label?: unknown }).label ?? ''));
                  }}
                  fitView
                >
                  <Background />
                  <Controls />
                  <MiniMap />
                </ReactFlow>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-textSecondary">
                  Click <strong>Generate from Project</strong> to create your first editable workflow diagram.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
