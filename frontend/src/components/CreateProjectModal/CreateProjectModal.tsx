import { API_BASE_URL, authFetch } from '../../services/api';
import React, { useState, useEffect } from 'react';
import { Framework, frameworks, StackSelection, defaultStack, validateStack } from '../../types/config';
import StackPicker from '../StackPicker/StackPicker';
import { useNavigate } from 'react-router-dom';
import { Check, FolderPlus, Globe, Lock, Plus, X } from 'lucide-react';

interface CreateProjectModalProps {
    isOpen: boolean;
    onClose: () => void;
    framework: Framework | null;
}

const templateMeta: Record<string, { mark: string; color: string; blurb: string }> = {
    blank: { mark: '□', color: '#94a3b8', blurb: 'Empty workspace' },
    python: { mark: 'Py', color: '#facc15', blurb: 'Scripts and data' },
    html: { mark: '5', color: '#f97316', blurb: 'Static website' },
    node: { mark: 'JS', color: '#84cc16', blurb: 'Backend API' },
    cpp: { mark: 'C++', color: '#38bdf8', blurb: 'Systems programming' },
    java: { mark: 'Ja', color: '#fb7185', blurb: 'Backend services' },
    c: { mark: 'C', color: '#94a3b8', blurb: 'Low-level programming' },
};

const CreateProjectModal: React.FC<CreateProjectModalProps> = ({ isOpen, onClose, framework }) => {
    const [projectName, setProjectName] = useState('');
    const [description, setDescription] = useState('');
    const [selectedFramework, setSelectedFramework] = useState<Framework | null>(framework);
    const [privacy, setPrivacy] = useState<'public' | 'private'>('public');
    const [stack, setStack] = useState<StackSelection>(defaultStack);
    const [error, setError] = useState('');
    const [isCreating, setIsCreating] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        if (isOpen) {
            setSelectedFramework(framework);
            setStack(defaultStack);
            setError('');
            setPrivacy('public');
        }
    }, [framework, isOpen]);

    const pickTemplate = (fw: Framework | null) => {
        setSelectedFramework(fw);
        setError('');
    };

    const handleCreate = async () => {
        if (!projectName.trim()) return;
        setIsCreating(true);
        const userId = localStorage.getItem('userId');
        try {
            const res = await authFetch(`${API_BASE_URL}/projects`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: projectName.trim(),
                    description,
                    framework: selectedFramework?.name,
                    privacy,
                    userId: userId || null,
                }),
            });
            if (res.ok) {
                const data = await res.json();
                localStorage.setItem('currentProjectId', data.id);
                window.dispatchEvent(new Event('projectChange'));
                const isNodeStack = selectedFramework?.id === 'node';
                if (isNodeStack) {
                    const stackError = validateStack(stack);
                    if (stackError) { setError(stackError); setIsCreating(false); return; }
                }
                const initRes = await authFetch(`${API_BASE_URL}/files/init`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ projectId: data.id, ...(isNodeStack ? { stack } : {}) }),
                });
                if (!initRes.ok) {
                    const initData = await initRes.json().catch(() => ({}));
                    setError(initData.error || 'Failed to generate project');
                    setIsCreating(false);
                    return;
                }
            }
        } catch (err) {
            console.error('Failed to create project in DB', err);
        }
        setIsCreating(false);
        onClose();
        navigate('/builder');
    };

    if (!isOpen) return null;

    const templateCard = (fw: Framework | null) => {
        const id = fw?.id || 'blank';
        const meta = templateMeta[id];
        const selected = (selectedFramework?.id || 'blank') === id;
        return (
            <button key={id} type="button" onClick={() => pickTemplate(fw)}
                className={`flex w-full items-center gap-3.5 rounded-lg border p-4 text-left transition ${selected ? 'border-[#f97316] bg-[#2a1a08]' : 'border-[#263449] bg-[#0e141d] hover:border-[#334155]'}`}>
                <span className="font-mono text-[17px] font-bold" style={{ color: meta.color }}>{meta.mark}</span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14.5px] font-semibold text-white">{fw ? fw.name : 'Blank'}</span>
                    <span className="block truncate text-[12.5px] text-slate-500">{meta.blurb}{fw?.isPremium ? ' · Premium' : ''}</span>
                </span>
                {selected
                    ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#f97316] text-[#1a0e02]"><Check size={12} strokeWidth={3.5} /></span>
                    : <span className="h-5 w-5 rounded-full border border-[#334155]" />}
            </button>
        );
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="Create project">
            <div className="w-full max-w-[720px] overflow-hidden rounded-xl border border-[#263449] bg-[#0d1219] shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start gap-4 border-b border-[#1f2937] px-7 py-6">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#f97316]/40 bg-[#2a1a08] text-[#fb923c]">
                        <FolderPlus size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[22px] font-bold tracking-tight text-white">Create Project</h2>
                        <p className="mt-0.5 text-[13.5px] text-slate-400">Give your workspace a name and choose a starter template.</p>
                    </div>
                    <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"><X size={19} /></button>
                </div>

                <div className="max-h-[68vh] space-y-6 overflow-y-auto px-7 py-6">
                    <div className="grid gap-4 sm:grid-cols-[1fr_170px]">
                        <label className="block">
                            <span className="mb-2 block text-sm font-medium text-slate-200">Project name</span>
                            <input autoFocus className="input-dark font-mono" type="text" value={projectName}
                                onChange={(e) => setProjectName(e.target.value)} placeholder="harbor-notes" />
                        </label>
                        <label className="block">
                            <span className="mb-2 block text-sm font-medium text-slate-200">Visibility</span>
                            <span className="relative block">
                                {privacy === 'public'
                                    ? <Globe size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                    : <Lock size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />}
                                <select value={privacy} onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')}
                                    className="input-dark appearance-none" style={{ paddingLeft: 40 }} aria-label="Visibility">
                                    <option value="public">Public</option>
                                    <option value="private">Private</option>
                                </select>
                            </span>
                        </label>
                    </div>

                    <label className="block">
                        <span className="mb-2 block text-sm font-medium text-slate-200">Description <span className="font-normal text-slate-500">(optional)</span></span>
                        <input className="input-dark" type="text" value={description}
                            onChange={(e) => setDescription(e.target.value)} placeholder="What are you building?" />
                    </label>

                    <div>
                        <p className="mb-3 text-sm font-medium text-slate-200">Starter template</p>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="sm:col-span-2">{templateCard(null)}</div>
                            {frameworks.map((fw) => templateCard(fw))}
                        </div>
                    </div>

                    {selectedFramework?.id === 'node' && (
                        <StackPicker value={stack} onChange={setStack} />
                    )}
                    {error && (
                        <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-[13.5px] text-red-300">{error}</p>
                    )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-[#1f2937] bg-[#0e141d] px-7 py-5">
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" onClick={handleCreate} disabled={isCreating || !projectName.trim()}>
                        {isCreating ? <span className="loader-spinner" /> : <Plus size={16} />} Create Project
                    </button>
                </div>

            </div>
        </div>
    );
};

export default CreateProjectModal;
