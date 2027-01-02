import React, { useCallback, useEffect, useState } from 'react';
import {
    ArrowDownToLine, ArrowUpFromLine, Check, Eye, EyeOff, GitBranch,
    GitCommitHorizontal, Link2, Plus, RefreshCw, Trash2, TriangleAlert,
} from 'lucide-react';
import { API_BASE_URL, authFetch } from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface ChangedFile { path: string; status: string }
interface Commit { hash: string; subject: string; author: string; date: string }

const statusLabel: Record<string, string> = {
    M: 'modified', A: 'added', D: 'deleted', R: 'renamed', '??': 'untracked', U: 'conflict',
};
const statusColor: Record<string, string> = {
    M: 'text-amber-400', A: 'text-lime-400', D: 'text-red-400', '??': 'text-sky-400',
};

/**
 * Source Control panel. The GitHub Personal Access Token is write-only
 * from the browser: the API returns only a masked preview. Commits use
 * the DB files as the source of truth; pull is fast-forward only and
 * syncs the result back into the editor.
 */
const SourceControlPanel: React.FC = () => {
    const [connected, setConnected] = useState<boolean | null>(null);
    const [repoUrl, setRepoUrl] = useState('');
    const [tokenMasked, setTokenMasked] = useState('');
    const [branch, setBranch] = useState<string | null>(null);
    const [branches, setBranches] = useState<string[]>([]);
    const [changed, setChanged] = useState<ChangedFile[]>([]);
    const [ahead, setAhead] = useState(0);
    const [behind, setBehind] = useState(0);
    const [commits, setCommits] = useState<Commit[]>([]);
    const [message, setMessage] = useState('');
    const [newBranch, setNewBranch] = useState('');
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Connect form
    const [mode, setMode] = useState<'connect' | 'create'>('connect');
    const [formUrl, setFormUrl] = useState('');
    const [formName, setFormName] = useState('');
    const [formPrivate, setFormPrivate] = useState(true);
    const [formToken, setFormToken] = useState('');
    const [showToken, setShowToken] = useState(false);

    const { showToast } = useToast();
    const projectId = () => localStorage.getItem('currentProjectId');

    const call = useCallback(async (path: string, init: RequestInit = {}) => {
        const id = projectId();
        if (!id) throw new Error('No project is currently loaded.');
        const res = await authFetch(`${API_BASE_URL}/projects/${id}/git${path}`, {
            headers: { 'Content-Type': 'application/json' },
            ...init,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Git operation failed');
        return data;
    }, []);

    const refresh = useCallback(async () => {
        try {
            const summary = await call('');
            setConnected(Boolean(summary.connected));
            setError(null);
            if (!summary.connected) return;
            setRepoUrl(summary.repoUrl || '');
            setTokenMasked(summary.tokenMasked || '');
            const [status, branchData, log] = await Promise.all([
                call('/status'), call('/branches'), call('/log'),
            ]);
            setBranch(status.branch);
            setChanged(status.changed || []);
            setAhead(status.ahead || 0);
            setBehind(status.behind || 0);
            setBranches(branchData.branches || []);
            setCommits(log.commits || []);
            window.dispatchEvent(new CustomEvent('gitBranch', { detail: status.branch }));
        } catch (err: any) {
            setError(err.message || 'Could not load Git status');
            setConnected((prev) => prev ?? false);
        }
    }, [call]);

    useEffect(() => {
        refresh();
        window.addEventListener('projectChange', refresh);
        return () => window.removeEventListener('projectChange', refresh);
    }, [refresh]);

    const act = async (label: string, fn: () => Promise<any>, success?: string) => {
        setBusy(label);
        setError(null);
        try {
            const result = await fn();
            if (success) showToast(success, 'success');
            await refresh();
            return result;
        } catch (err: any) {
            setError(err.message || 'Git operation failed');
            showToast(err.message || 'Git operation failed', 'error');
            return null;
        } finally {
            setBusy(null);
        }
    };

    const submitConnect = () => act('connect', async () => {
        if (mode === 'create') {
            await call('/create-repo', {
                method: 'POST',
                body: JSON.stringify({ name: formName.trim(), private: formPrivate, token: formToken.trim() }),
            });
        } else {
            await call('/connect', {
                method: 'POST',
                body: JSON.stringify({ repoUrl: formUrl.trim(), token: formToken.trim() }),
            });
        }
        setFormToken('');
    }, mode === 'create' ? 'Repository created and connected.' : 'Repository connected.');

    const inputCls = 'w-full rounded-md border border-[#1f2937] bg-[#0b0f14] px-2.5 py-1.5 text-[12.5px] text-slate-200 outline-none focus:border-[#f97316] placeholder:text-slate-600';
    const btnCls = 'inline-flex items-center justify-center gap-1.5 rounded-md border border-[#263449] bg-[#111827] px-2.5 py-1.5 text-[12.5px] font-medium text-slate-200 transition hover:border-[#f97316]/60 hover:text-white disabled:opacity-50';

    if (connected === null) {
        return <div className="w-[280px] shrink-0 border-r border-[#1f2937] bg-[#0d1219] p-4 text-[13px] text-slate-500">Loading source control…</div>;
    }

    return (
        <div className="flex w-[280px] shrink-0 flex-col overflow-y-auto border-r border-[#1f2937] bg-[#0d1219] max-lg:hidden">
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#1f2937] px-3.5">
                <h2 className="text-[13px] font-semibold text-white">Source Control</h2>
                {connected && (
                    <button aria-label="Refresh Git status" title="Refresh" onClick={() => act('refresh', refresh)}
                        className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white">
                        <RefreshCw size={14} className={busy === 'refresh' ? 'animate-spin' : ''} />
                    </button>
                )}
            </div>

            <div className="flex flex-col gap-4 p-3.5">
                {error && (
                    <p className="flex gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5 text-[12px] leading-relaxed text-red-300">
                        <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {error}
                    </p>
                )}

                {!connected ? (
                    <>
                        <p className="text-[12.5px] leading-relaxed text-slate-400">
                            Connect this project to a GitHub repository to commit, push and pull from the IDE.
                        </p>
                        <div className="flex rounded-lg border border-[#1f2937] p-0.5 text-[12.5px]">
                            {(['connect', 'create'] as const).map((m) => (
                                <button key={m} onClick={() => setMode(m)} aria-pressed={mode === m}
                                    className={`flex-1 rounded-md py-1.5 font-medium transition ${mode === m ? 'bg-[#2a1a08] text-[#fdba74]' : 'text-slate-500 hover:text-slate-300'}`}>
                                    {m === 'connect' ? 'Existing repo' : 'Create new'}
                                </button>
                            ))}
                        </div>
                        {mode === 'connect' ? (
                            <label className="block">
                                <span className="mb-1 block text-[12px] font-medium text-slate-400">Repository URL</span>
                                <input value={formUrl} onChange={(e) => setFormUrl(e.target.value)}
                                    placeholder="https://github.com/you/your-repo" className={inputCls} />
                            </label>
                        ) : (
                            <>
                                <label className="block">
                                    <span className="mb-1 block text-[12px] font-medium text-slate-400">New repository name</span>
                                    <input value={formName} onChange={(e) => setFormName(e.target.value)}
                                        placeholder="my-project" className={inputCls} />
                                </label>
                                <label className="flex items-center gap-2 text-[12.5px] text-slate-300">
                                    <input type="checkbox" checked={formPrivate} onChange={(e) => setFormPrivate(e.target.checked)}
                                        className="accent-[#f97316]" />
                                    Private repository
                                </label>
                            </>
                        )}
                        <label className="block">
                            <span className="mb-1 block text-[12px] font-medium text-slate-400">GitHub Personal Access Token</span>
                            <span className="relative block">
                                <input type={showToken ? 'text' : 'password'} value={formToken}
                                    onChange={(e) => setFormToken(e.target.value)}
                                    placeholder="github_pat_…" autoComplete="off" className={`${inputCls} pr-9 font-mono`} />
                                <button type="button" aria-label={showToken ? 'Hide token' : 'Show token'}
                                    onClick={() => setShowToken((s) => !s)}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-white">
                                    {showToken ? <EyeOff size={14} /> : <Eye size={14} />}
                                </button>
                            </span>
                        </label>
                        <p className="text-[11.5px] leading-relaxed text-slate-500">
                            Create one at GitHub → Settings → Developer settings → Personal access tokens.
                            Fine-grained token with <span className="text-slate-300">Contents: read &amp; write</span> on
                            this repository{mode === 'create' ? ' (plus Administration to create it)' : ''}.
                            It is stored encrypted and never shown again.
                        </p>
                        <button onClick={submitConnect}
                            disabled={busy === 'connect' || !formToken.trim() || (mode === 'connect' ? !formUrl.trim() : !formName.trim())}
                            className="btn-primary inline-flex items-center justify-center gap-2 !px-4 !py-2 text-[13px] disabled:opacity-50">
                            <Link2 size={14} /> {busy === 'connect' ? 'Connecting…' : mode === 'create' ? 'Create & connect' : 'Connect repository'}
                        </button>
                    </>
                ) : (
                    <>
                        <div>
                            <a href={repoUrl} target="_blank" rel="noreferrer"
                                className="break-all font-mono text-[12px] text-sky-400 hover:underline">
                                {repoUrl.replace('https://github.com/', '')}
                            </a>
                            <p className="mt-1 text-[11.5px] text-slate-500">
                                Token {tokenMasked} · stored encrypted
                                {(ahead > 0 || behind > 0) && (
                                    <span className="text-slate-400"> · {ahead > 0 && `${ahead} to push`}{ahead > 0 && behind > 0 && ', '}{behind > 0 && `${behind} to pull`}</span>
                                )}
                            </p>
                        </div>

                        <div>
                            <span className="mb-1 block text-[12px] font-medium text-slate-400">Branch</span>
                            <div className="flex gap-1.5">
                                <label className="relative min-w-0 flex-1">
                                    <GitBranch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#fb923c]" />
                                    <select value={branch ?? ''} aria-label="Current branch"
                                        onChange={(e) => act('checkout', async () => {
                                            await call('/checkout', { method: 'POST', body: JSON.stringify({ name: e.target.value }) });
                                            window.dispatchEvent(new Event('refreshFiles'));
                                        }, `Switched to ${e.target.value}.`)}
                                        className={`${inputCls} appearance-none pl-8`}>
                                        {branches.map((b) => <option key={b} value={b}>{b}</option>)}
                                        {branch && !branches.includes(branch) && <option value={branch}>{branch}</option>}
                                    </select>
                                </label>
                            </div>
                            <div className="mt-1.5 flex gap-1.5">
                                <input value={newBranch} onChange={(e) => setNewBranch(e.target.value)}
                                    placeholder="new-branch-name" aria-label="New branch name" className={inputCls} />
                                <button disabled={!newBranch.trim() || busy === 'branch'} className={btnCls}
                                    onClick={() => act('branch', async () => {
                                        await call('/branches', { method: 'POST', body: JSON.stringify({ name: newBranch.trim() }) });
                                        setNewBranch('');
                                    }, 'Branch created.')}>
                                    <Plus size={13} /> Branch
                                </button>
                            </div>
                        </div>

                        <div>
                            <span className="mb-1 block text-[12px] font-medium text-slate-400">
                                Changes {changed.length > 0 && <span className="text-[#fdba74]">({changed.length})</span>}
                            </span>
                            {changed.length === 0 ? (
                                <p className="flex items-center gap-1.5 text-[12.5px] text-slate-500">
                                    <Check size={13} className="text-lime-400" /> Working tree clean
                                </p>
                            ) : (
                                <ul className="max-h-44 space-y-1 overflow-y-auto">
                                    {changed.map((f) => (
                                        <li key={f.path} className="flex items-center gap-2 text-[12.5px]">
                                            <span className={`w-4 shrink-0 font-mono font-semibold ${statusColor[f.status] || 'text-slate-400'}`}
                                                title={statusLabel[f.status] || f.status}>{f.status === '??' ? 'U' : f.status}</span>
                                            <span className="min-w-0 truncate font-mono text-slate-300" title={f.path}>{f.path}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div>
                            <input value={message} onChange={(e) => setMessage(e.target.value)}
                                placeholder="Commit message" aria-label="Commit message" className={inputCls}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && message.trim() && changed.length) {
                                        document.getElementById('git-commit-btn')?.click();
                                    }
                                }} />
                            <button id="git-commit-btn" disabled={!message.trim() || changed.length === 0 || busy === 'commit'}
                                className="btn-primary mt-1.5 flex w-full items-center justify-center gap-2 !px-4 !py-2 text-[13px] disabled:opacity-50"
                                onClick={() => act('commit', async () => {
                                    const r = await call('/commit', { method: 'POST', body: JSON.stringify({ message: message.trim() }) });
                                    setMessage('');
                                    return r;
                                }, 'Committed.')}>
                                <GitCommitHorizontal size={14} /> {busy === 'commit' ? 'Committing…' : 'Commit'}
                            </button>
                            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                                <button disabled={busy === 'push'} className={btnCls}
                                    onClick={() => act('push', () => call('/push', { method: 'POST' }), 'Pushed to GitHub.')}>
                                    <ArrowUpFromLine size={13} /> {busy === 'push' ? 'Pushing…' : 'Push'}
                                </button>
                                <button disabled={busy === 'pull'} className={btnCls}
                                    onClick={() => act('pull', async () => {
                                        const r = await call('/pull', { method: 'POST' });
                                        window.dispatchEvent(new Event('refreshFiles'));
                                        if (r.message) showToast(r.message, 'success');
                                        return r;
                                    }, 'Pulled latest changes.')}>
                                    <ArrowDownToLine size={13} /> {busy === 'pull' ? 'Pulling…' : 'Pull'}
                                </button>
                            </div>
                        </div>

                        {commits.length > 0 && (
                            <div>
                                <span className="mb-1 block text-[12px] font-medium text-slate-400">Recent commits</span>
                                <ul className="space-y-2">
                                    {commits.slice(0, 8).map((c) => (
                                        <li key={c.hash} className="text-[12.5px] leading-snug">
                                            <span className="font-mono text-[#fdba74]">{c.hash}</span>{' '}
                                            <span className="text-slate-200">{c.subject}</span>
                                            <span className="block text-[11px] text-slate-500">
                                                {c.author} · {new Date(c.date).toLocaleDateString()}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <button disabled={busy === 'disconnect'}
                            className="inline-flex items-center gap-1.5 self-start text-[12.5px] text-slate-500 transition hover:text-red-400 disabled:opacity-50"
                            onClick={() => {
                                if (!window.confirm('Disconnect this repository? The stored token will be deleted. Your project files stay.')) return;
                                act('disconnect', () => call('', { method: 'DELETE' }), 'Repository disconnected.');
                            }}>
                            <Trash2 size={13} /> Disconnect repository
                        </button>
                    </>
                )}
            </div>
        </div>
    );
};

export default SourceControlPanel;
