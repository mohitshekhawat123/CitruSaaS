import { API_BASE_URL } from '../../services/api';
import React, { useState, useEffect } from 'react';
import { Framework, Module } from '../../types/config';
import { Blocks, Check, X } from 'lucide-react';

interface AddModulesModalProps {
    isOpen: boolean;
    onClose: () => void;
    framework: Framework | null;
    projectName?: string;
}

const AddModulesModal: React.FC<AddModulesModalProps> = ({ isOpen, onClose, framework, projectName }) => {
    const [selectedModules, setSelectedModules] = useState<string[]>([]);
    const [modules, setModules] = useState<Module[]>([]);
    const [pendingModule, setPendingModule] = useState<Module | null>(null);
    const [selectedModuleTypes, setSelectedModuleTypes] = useState<Record<string, 'js' | 'ts'>>({});
    const [isAdding, setIsAdding] = useState(false);

    useEffect(() => {
        if (framework) {
            setModules(framework.modules);
            setSelectedModules([]);
            setSelectedModuleTypes({});
        }
    }, [framework, isOpen]);

    const toggleModule = (module: Module) => {
        if (selectedModules.includes(module.id)) {
            setSelectedModules((prev) => prev.filter((id) => id !== module.id));
            setSelectedModuleTypes((types) => { const next = { ...types }; delete next[module.id]; return next; });
        } else if (module.requiresFileType) {
            setPendingModule(module);
        } else {
            setSelectedModules((prev) => [...prev, module.id]);
        }
    };

    const handleFileTypeSelect = (type: 'js' | 'ts') => {
        if (pendingModule) {
            setSelectedModuleTypes((prev) => ({ ...prev, [pendingModule.id]: type }));
            setSelectedModules((prev) => [...prev, pendingModule.id]);
            setPendingModule(null);
        }
    };

    const handleAdd = async () => {
        setIsAdding(true);
        const currentProjectId = localStorage.getItem('currentProjectId');
        if (!currentProjectId) { setIsAdding(false); return; }
        try {
            for (const moduleId of selectedModules) {
                const moduleDef = modules.find((m) => m.id === moduleId);
                if (moduleDef?.requiresFileType) {
                    await fetch(`${API_BASE_URL}/files/template`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ moduleId, fileType: selectedModuleTypes[moduleId], projectId: currentProjectId }),
                    });
                }
            }
            window.dispatchEvent(new Event('refreshFiles'));
        } catch (err) {
            console.error('Failed to add modules', err);
        }
        setIsAdding(false);
        onClose();
    };

    if (!isOpen || !framework) return null;

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true" aria-label="Module generator">
            <div className="w-full max-w-[820px] overflow-hidden rounded-xl border border-[#263449] bg-[#0d1219] shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-start gap-4 border-b border-[#1f2937] px-7 py-6">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#f97316]/40 bg-[#2a1a08] text-[#fb923c]">
                        <Blocks size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                        <h2 className="text-[22px] font-bold tracking-tight text-white">Module Generator</h2>
                        <p className="mt-0.5 text-[13.5px] text-slate-400">
                            Add a scaffolded feature{projectName ? <> to <span className="font-medium text-slate-200">{projectName}</span></> : ''} ({framework.name}).
                        </p>
                    </div>
                    <button onClick={onClose} aria-label="Close" className="rounded-md p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"><X size={19} /></button>
                </div>

                <div className="max-h-[66vh] overflow-y-auto px-7 py-6">
                    <p className="mb-3 text-sm font-medium text-slate-200">Module type</p>
                    {modules.length > 0 ? (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {modules.map((module) => {
                                const selected = selectedModules.includes(module.id);
                                return (
                                    <button key={module.id} type="button" onClick={() => toggleModule(module)}
                                        className={`rounded-lg border p-4 text-left transition ${selected ? 'border-[#f97316] bg-[#2a1a08]' : 'border-[#263449] bg-[#0e141d] hover:border-[#334155]'}`}>
                                        <span className="flex items-start justify-between">
                                            <Blocks size={18} className={selected ? 'text-[#fb923c]' : 'text-slate-400'} />
                                            {selected
                                                ? <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#f97316] text-[#1a0e02]"><Check size={12} strokeWidth={3.5} /></span>
                                                : <span className="h-5 w-5 rounded-full border border-[#334155]" />}
                                        </span>
                                        <span className="mt-4 block text-[14.5px] font-semibold text-white">{module.name}</span>
                                        <span className="mt-0.5 block text-[12.5px] text-slate-500">
                                            {selectedModuleTypes[module.id] ? `TypeScript/JavaScript · .${selectedModuleTypes[module.id]}` : 'Scaffolded setup files'}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <p className="rounded-lg border border-dashed border-[#263449] px-5 py-10 text-center text-sm text-slate-500">
                            No modules available for {framework.name} yet.
                        </p>
                    )}

                    {selectedModules.length > 0 && (
                        <div className="mt-6 rounded-lg border border-[#1f2937] bg-[#0e141d] p-5">
                            <p className="text-sm font-medium text-slate-200">
                                Files to generate{' '}
                                <span className="ml-1 rounded bg-[#263449] px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-300">{selectedModules.length}</span>
                            </p>
                            <ul className="mt-3 space-y-1.5 font-mono text-[12.5px] text-slate-400">
                                {selectedModules.map((id) => {
                                    const def = modules.find((m) => m.id === id);
                                    return <li key={id} className="flex items-center justify-between"><span>{def?.name} setup</span><span className="text-lime-400">+</span></li>;
                                })}
                            </ul>
                            <p className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-lime-400">
                                <Check size={13} /> {selectedModules.length} module{selectedModules.length === 1 ? '' : 's'} selected
                            </p>
                        </div>
                    )}
                </div>

                <div className="flex items-center justify-end gap-3 border-t border-[#1f2937] bg-[#0e141d] px-7 py-5">
                    <button className="btn-secondary" onClick={onClose}>Cancel</button>
                    <button className="btn-primary" onClick={handleAdd} disabled={isAdding || selectedModules.length === 0}>
                        {isAdding ? <span className="loader-spinner" /> : <Blocks size={16} />} Generate Module
                    </button>
                </div>

                {pendingModule && (
                    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4" onClick={() => setPendingModule(null)}>
                        <div className="w-full max-w-sm rounded-xl border border-[#263449] bg-[#111827] p-6" onClick={(e) => e.stopPropagation()}>
                            <h3 className="text-[16px] font-semibold text-white">File type for {pendingModule.name}</h3>
                            <div className="mt-5 grid grid-cols-2 gap-3">
                                <button className="btn-secondary" onClick={() => handleFileTypeSelect('js')}>JavaScript (.js)</button>
                                <button className="btn-primary" onClick={() => handleFileTypeSelect('ts')}>TypeScript (.ts)</button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default AddModulesModal;
