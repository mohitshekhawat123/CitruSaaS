import React, { useCallback, useEffect, useState } from 'react';
import { Check, Eye, EyeOff, KeyRound, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { API_BASE_URL, authFetch } from '../../services/api';
import { useToast } from '../../contexts/ToastContext';

interface EnvVar {
    key: string;
    masked: string;
    isSet: boolean;
}

interface RequiredVar {
    name: string;
    comment: string;
    isSet: boolean;
}

/**
 * Env Manager panel. Values are write-only from the browser: the API
 * returns only key names + masked previews, never plaintext. Saved values
 * are encrypted on the backend and injected when the project runs —
 * not into the terminal, project files or the ZIP download.
 */
const EnvPanel: React.FC = () => {
    const [vars, setVars] = useState<EnvVar[]>([]);
    const [required, setRequired] = useState<RequiredVar[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [visible, setVisible] = useState<Record<string, boolean>>({});
    const [newKey, setNewKey] = useState('');
    const [newValue, setNewValue] = useState('');
    const [saving, setSaving] = useState<string | null>(null);
    const { showToast } = useToast();

    const projectId = () => localStorage.getItem('currentProjectId');

    const load = useCallback(async () => {
        const id = projectId();
        if (!id) { setLoading(false); return; }
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}/env`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Could not load env vars');
            setVars(data.vars || []);
            setRequired(data.required || []);
            setError(null);
        } catch (err: any) {
            setError(err.message || 'Could not load env vars');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
        window.addEventListener('projectChange', load);
        return () => window.removeEventListener('projectChange', load);
    }, [load]);

    const save = async (key: string, value: string) => {
        const id = projectId();
        if (!id || !value || !key || key === '__new__') {
            if (key === '__new__') showToast('Give the variable a name first.', 'error');
            return;
        }
        setSaving(key);
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}/env`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key, value }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Could not save');
            showToast(`${key} saved (encrypted). It applies on the next Run.`, 'success');
            setDrafts((d) => ({ ...d, [key]: '' }));
            if (key === newKey) { setNewKey(''); setNewValue(''); }
            await load();
        } catch (err: any) {
            showToast(err.message || 'Could not save env var.', 'error');
        } finally {
            setSaving(null);
        }
    };

    const remove = async (key: string) => {
        const id = projectId();
        if (!id) return;
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}/env/${encodeURIComponent(key)}`, {
                method: 'DELETE',
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Could not delete');
            showToast(`${key} removed.`, 'success');
            await load();
        } catch (err: any) {
            showToast(err.message || 'Could not delete env var.', 'error');
        }
    };

    const missing = required.filter((r) => !r.isSet);
    const setByKey = new Map(vars.map((v) => [v.key, v]));
    const extraKeys = vars.filter((v) => !required.some((r) => r.name === v.key));

    const valueInput = (key: string, value: string, onChange: (v: string) => void, placeholder: string) => (
        <div className="flex items-center gap-1.5">
            <label className="relative min-w-0 flex-1">
                <input
                    type={visible[key] ? 'text' : 'password'}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') save(key, value); }}
                    placeholder={placeholder}
                    autoComplete="off"
                    aria-label={`Value for ${key}`}
                    className="w-full rounded-md border border-[#1f2937] bg-[#0b0f14] py-1.5 pl-2.5 pr-8 font-mono text-[12px] text-slate-200 outline-none focus:border-[#f97316]"
                />
                <button
                    type="button"
                    aria-label={visible[key] ? 'Hide value' : 'Show value'}
                    onClick={() => setVisible((v) => ({ ...v, [key]: !v[key] }))}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-white"
                >
                    {visible[key] ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
            </label>
            <button
                type="button"
                disabled={!value || saving === key}
                onClick={() => save(key, value)}
                className="shrink-0 rounded-md bg-[#f97316] px-2.5 py-1.5 text-[12px] font-semibold text-[#1a0e02] transition disabled:opacity-40"
            >
                {saving === key ? '…' : 'Save'}
            </button>
        </div>
    );

    const row = (key: string, comment?: string, isRequired?: boolean) => {
        const existing = setByKey.get(key);
        return (
            <div key={key} className="rounded-lg border border-[#1f2937] bg-[#0e141d] p-3">
                <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] font-semibold text-white">{key}</span>
                    {existing ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-lime-400">
                            <Check size={11} /> {existing.masked}
                        </span>
                    ) : (
                        <span className="text-[11px] font-medium text-amber-400">not set</span>
                    )}
                    {existing && (
                        <button
                            type="button"
                            aria-label={`Delete ${key}`}
                            title={`Delete ${key}`}
                            onClick={() => remove(key)}
                            className="rounded p-1 text-slate-500 transition hover:bg-white/5 hover:text-red-400"
                        >
                            <Trash2 size={13} />
                        </button>
                    )}
                </div>
                {comment && <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">{comment}</p>}
                <div className="mt-2">
                    {valueInput(
                        key,
                        drafts[key] || '',
                        (v) => setDrafts((d) => ({ ...d, [key]: v })),
                        existing ? 'Enter a new value to replace' : isRequired ? 'Paste the value' : 'Value'
                    )}
                </div>
            </div>
        );
    };

    return (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-white">
                <KeyRound size={16} className="text-[#fb923c]" /> Environment variables
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-400">
                Encrypted on the server and injected when you press Run. Never shown again
                after saving, and never put in the terminal, project files or ZIP download.
            </p>

            {loading && <p className="mt-5 text-[13px] text-slate-500">Loading…</p>}
            {error && (
                <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[12.5px] text-red-300">
                    {error}
                </p>
            )}

            {!loading && !error && missing.length > 0 && (
                <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12.5px] leading-relaxed text-amber-200">
                    <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                    {missing.length} required {missing.length === 1 ? 'variable is' : 'variables are'} not set yet:{' '}
                    <span className="font-mono">{missing.map((m) => m.name).join(', ')}</span>
                </p>
            )}

            <div className="mt-4 space-y-2.5">
                {required.map((r) => row(r.name, r.comment, true))}
                {extraKeys.map((v) => row(v.key))}
                {!loading && required.length === 0 && extraKeys.length === 0 && (
                    <p className="text-[12.5px] text-slate-500">
                        This stack needs no env vars. Add your own below if your code reads any.
                    </p>
                )}
            </div>

            <div className="mt-5 rounded-lg border border-dashed border-[#263449] p-3">
                <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-slate-300">
                    <Plus size={13} className="text-[#fb923c]" /> Add a variable
                </p>
                <input
                    value={newKey}
                    onChange={(e) => setNewKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                    placeholder="MY_API_KEY"
                    aria-label="New env var name"
                    className="mt-2.5 w-full rounded-md border border-[#1f2937] bg-[#0b0f14] px-2.5 py-1.5 font-mono text-[12px] text-slate-200 outline-none focus:border-[#f97316]"
                />
                <div className="mt-2">
                    {valueInput(newKey || '__new__', newValue, setNewValue, 'Value')}
                </div>
                {!newKey && <p className="mt-1.5 text-[11px] text-slate-600">Name first, then value.</p>}
            </div>
        </div>
    );
};

export default EnvPanel;
