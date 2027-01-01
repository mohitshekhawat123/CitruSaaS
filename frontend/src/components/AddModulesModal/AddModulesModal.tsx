import { API_BASE_URL, authFetch } from '../../services/api';
import React, { useState, useEffect } from 'react';
import { Framework, StackSelection, defaultStack, validateStack } from '../../types/config';
import StackPicker from '../StackPicker/StackPicker';
import { Blocks, Check, X } from 'lucide-react';

interface AddModulesModalProps {
    isOpen: boolean;
    onClose: () => void;
    framework: Framework | null;
    projectName?: string;
}

const AddModulesModal: React.FC<AddModulesModalProps> = ({ isOpen, onClose, framework, projectName }) => {
    const [stack, setStack] = useState<StackSelection>(defaultStack);
    const [current, setCurrent] = useState<StackSelection | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [isAdding, setIsAdding] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setError('');
        const projectId = localStorage.getItem('currentProjectId');
        if (!projectId) return;
        setLoading(true);
        authFetch(`${API_BASE_URL}/files/stack?projectId=${encodeURIComponent(projectId)}`)
            .then((r) => r.json())
            .then((data) => {
                setCurrent(data.selection ?? null);
                setStack(data.selection ?? defaultStack);
            })
            .catch(() => { setCurrent(null); setStack(defaultStack); })
            .finally(() => setLoading(false));
    }, [isOpen]);

    const handleAdd = async () => {
        const stackError = validateStack(stack);
        if (stackError) { setError(stackError); return; }
        const projectId = localStorage.getItem('currentProjectId');
        if (!projectId) return;
        setIsAdding(true);
        setError('');
        try {
            const res = await authFetch(`${API_BASE_URL}/files/modules`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ projectId, stack }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                setError(data.error || 'Failed to add modules');
                setIsAdding(false);
                return;
            }
            window.dispatchEvent(new Event('refreshFiles'));
            onClose();
        } catch (err) {
            console.error('Failed to add modules', err);
            setError('Failed to add modules — is the backend running?');
        }
        setIsAdding(false);
    };

    if (!isOpen) return null;
    const isNode = !framework || framework.id === 'node';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="Module generator">
            <div className="w-full max-w-[720px] overflow-hidden rounded-xl border border-[#263449] bg-[#0d1219] shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start gap-4 border-b border-[#1f2937] px-7 py-6">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#f97316]/40 bg-[#2a1a08] text-[#fb923c]">
                        <Blocks size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[22px] font-bold tracking-tight text-white">Module Generator</h2>
                        <p className="mt-0.5 text-[13.5px] text-slate-400">
                            {current
                                ? <>Add to your stack{projectName ? <> in <span className="font-medium text-slate-200">{projectName}</span></> : ''}. Language and already-chosen auth/database are locked — one of each.</>
                                : <>Choose the stack for{projectName ? <> <span className="font-medium text-slate-200">{projectName}</span></> : ' this project'} — it will be generated as one linked project.</>}
                        </p>
                    </div>
                    <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"><X size={19} /></button>
                </div>

                <div className="max-h-[66vh] overflow-y-auto px-7 py-6">
                    {!isNode ? (
                        <p className="rounded-lg border border-dashed border-[#263449] px-5 py-10 text-center text-sm text-slate-500">
                            Stack modules are available for Node.js projects. {framework?.name} templates are coming soon.
                        </p>
                    ) : loading ? (
                        <p className="py-10 text-center text-sm text-slate-500">Loading current stack…</p>
                    ) : (
                        <StackPicker
                            value={stack}
                            onChange={setStack}
                            locked={current ? {
                                language: true,
                                auth: current.auth !== 'none',
                                database: current.database !== 'none',
                            } : undefined}
                        />
                    )}
                    {error && (
                        <p className="mt-5 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-[13.5px] text-red-300">{error}</p>
                    )}
                    {isNode && !loading && (
                        <p className="mt-5 inline-flex items-center gap-1.5 text-[12.5px] text-slate-500">
                            <Check size={13} className="text-lime-400" />
                            Generated files (server, modules, package.json) are refreshed and re-linked; your other files stay untouched.
                        </p>
                    )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-[#1f2937] bg-[#0e141d] px-7 py-5">
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" onClick={handleAdd} disabled={isAdding || loading || !isNode}>
                        {isAdding ? <span className="loader-spinner" /> : <Blocks size={16} />} Generate Modules
                    </button>
                </div>
            </div>
        </div>
    );
};

export default AddModulesModal;
