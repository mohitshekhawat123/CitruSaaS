import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2, Rocket, Square } from 'lucide-react';
import { API_BASE_URL, authFetch } from '../../services/api';

interface Deployment {
    slug: string | null;
    url: string | null;
    status: 'none' | 'building' | 'running' | 'stopped' | 'error';
    sandbox: boolean;
    dockerAvailable: boolean;
    lastError: string | null;
    logs: string[];
}

const backendOrigin = API_BASE_URL.replace(/\/api\/?$/, '');

const DeployPanel: React.FC = () => {
    const [deployment, setDeployment] = useState<Deployment | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState(false);
    const pollRef = useRef<number | null>(null);

    const projectId = () => localStorage.getItem('currentProjectId');

    const load = useCallback(async () => {
        const id = projectId();
        if (!id) return;
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}/deployment`);
            if (res.ok) setDeployment(await res.json());
        } catch { /* panel retries on next open */ }
    }, []);

    useEffect(() => {
        load();
        const onChange = () => load();
        window.addEventListener('projectChange', onChange);
        return () => window.removeEventListener('projectChange', onChange);
    }, [load]);

    useEffect(() => {
        if (deployment?.status === 'building') {
            pollRef.current = window.setInterval(load, 2500);
            return () => { if (pollRef.current) window.clearInterval(pollRef.current); };
        }
    }, [deployment?.status, load]);

    const act = async (path: string) => {
        const id = projectId();
        if (!id || busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}${path}`, { method: 'POST' });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) setError(data.error || 'Request failed.');
            else setDeployment(data);
        } catch {
            setError('Could not reach the backend.');
        } finally {
            setBusy(false);
            load();
        }
    };

    const publicUrl = deployment?.url ? `${backendOrigin}${deployment.url}` : null;
    const status = deployment?.status ?? 'none';

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 text-[13px] text-slate-300">
            <div className="flex items-center gap-2">
                <Rocket size={16} className="text-[#fb923c]" />
                <span className="font-medium text-white">Deploy</span>
                <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    status === 'running' ? 'bg-emerald-500/15 text-emerald-300'
                    : status === 'building' ? 'bg-amber-500/15 text-amber-300'
                    : status === 'error' ? 'bg-red-500/15 text-red-300'
                    : 'bg-white/5 text-slate-400'}`}>
                    {status === 'none' ? 'not deployed' : status}
                </span>
            </div>

            <p className="leading-relaxed text-slate-500">
                Builds your project into a Docker container (non-root, resource limits)
                and serves it publicly. Env Manager values are injected.
            </p>

            {deployment && !deployment.dockerAvailable && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-200">
                    Docker is not available on this server, so deploys cannot run yet.
                    Install Docker on the backend host and set <code className="font-mono">DOCKER_SANDBOX=true</code>.
                </p>
            )}
            {deployment?.sandbox && (
                <p className="text-[12px] text-slate-500">Sandbox: Docker container, read-only rootfs, CPU/memory limits.</p>
            )}

            {publicUrl && (
                <div className="flex items-center gap-1.5">
                    <input readOnly value={publicUrl} aria-label="Public URL"
                        className="min-w-0 flex-1 rounded-md border border-[#1f2937] bg-[#0b0f14] px-2.5 py-1.5 font-mono text-[12px] text-slate-300 outline-none" />
                    <button aria-label="Copy public URL" title="Copy URL"
                        onClick={() => { navigator.clipboard?.writeText(publicUrl); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
                        className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white">
                        {copied ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
                    </button>
                    <a href={publicUrl} target="_blank" rel="noreferrer" aria-label="Open deployed app" title="Open app"
                        className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white">
                        <ExternalLink size={14} />
                    </a>
                </div>
            )}

            <div className="flex gap-2">
                <button onClick={() => act('/deploy')} disabled={busy || status === 'building'}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#f97316] px-3 py-2 font-medium text-white transition hover:bg-[#ea580c] disabled:opacity-50">
                    {status === 'building' || busy ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />}
                    {status === 'running' ? 'Redeploy' : status === 'building' ? 'Building…' : 'Deploy'}
                </button>
                {(status === 'running' || status === 'building') && (
                    <button onClick={() => act('/deployment/stop')} disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f2937] px-3 py-2 font-medium text-slate-300 transition hover:bg-white/5 disabled:opacity-50">
                        <Square size={14} /> Stop
                    </button>
                )}
            </div>

            {(error || deployment?.lastError) && (
                <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-red-200">
                    {error || deployment?.lastError}
                </p>
            )}

            {deployment && deployment.logs.length > 0 && (
                <pre className="min-h-0 flex-1 overflow-auto rounded-lg border border-[#1f2937] bg-[#0b0f14] p-2.5 font-mono text-[11px] leading-relaxed text-slate-400">
                    {deployment.logs.join('\n')}
                </pre>
            )}
        </div>
    );
};

export default DeployPanel;
