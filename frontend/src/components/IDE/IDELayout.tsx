import { API_BASE_URL, authFetch } from '../../services/api';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import FileExplorer from './FileExplorer';
import TopBar from './TopBar';
import CodeEditor from './CodeEditor';
import TerminalPanel from './TerminalPanel';
import { useToast } from '../../contexts/ToastContext';
import {
    Blocks, CircleAlert, CircleX, ExternalLink, FileCode2, GitBranch, Globe,
    Lock, RefreshCw, Search, Send, Settings, Sparkles, TriangleAlert,
} from 'lucide-react';

export interface ActiveFile {
    name: string;
    path: string;
    content: string;
}

const IDELayout: React.FC = () => {
    const [openFiles, setOpenFiles] = useState<ActiveFile[]>([]);
    const [activeFile, setActiveFile] = useState<ActiveFile | null>(null);
    const [dirty, setDirty] = useState(false);
    const [terminalOpen, setTerminalOpen] = useState(true);
    const [explorerOpen, setExplorerOpen] = useState(true);
    const [rightOpen, setRightOpen] = useState(true);
    const [rightTab, setRightTab] = useState<'preview' | 'ai'>('preview');
    const [rail, setRail] = useState<'files' | 'search' | 'git' | 'modules' | 'ai' | 'settings'>('files');
    const [terminalHeight, setTerminalHeight] = useState(240);
    const [projectName, setProjectName] = useState("User's App");
    const [frameworkName, setFrameworkName] = useState<string | undefined>(undefined);
    const [previewUrl, setPreviewUrl] = useState('http://localhost:5173');
    const [previewKey, setPreviewKey] = useState(0);
    const [previewLoaded, setPreviewLoaded] = useState(false);
    const dragState = useRef<{ startY: number; startHeight: number } | null>(null);
    const { showToast } = useToast();

    useEffect(() => {
        const fetchProjectInfo = async () => {
            const currentProjectId = localStorage.getItem('currentProjectId');
            if (!currentProjectId) return;
            try {
                const res = await authFetch(`${API_BASE_URL}/projects/${currentProjectId}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.name) setProjectName(data.name);
                    if (data.framework) setFrameworkName(data.framework);
                }
            } catch (err) {
                console.error('Failed to fetch project info', err);
            }
        };
        fetchProjectInfo();
        window.addEventListener('projectChange', fetchProjectInfo);
        return () => window.removeEventListener('projectChange', fetchProjectInfo);
    }, []);

    const handleTerminalResizeStart = useCallback((event: React.MouseEvent) => {
        dragState.current = { startY: event.clientY, startHeight: terminalHeight };
        const onMove = (moveEvent: MouseEvent) => {
            if (!dragState.current) return;
            const next = dragState.current.startHeight + (dragState.current.startY - moveEvent.clientY);
            setTerminalHeight(Math.min(600, Math.max(120, next)));
        };
        const onUp = () => {
            dragState.current = null;
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }, [terminalHeight]);

    const handleFileSelect = async (filePath: string) => {
        const existing = openFiles.find((f) => f.path === filePath);
        if (existing) { setActiveFile(existing); return; }
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/content?filePath=${encodeURIComponent(filePath)}&projectId=${projectId}`);
            const data = await response.json();
            if (response.ok) {
                const file: ActiveFile = { name: filePath.split('/').pop() || '', path: filePath, content: data.content };
                setOpenFiles((prev) => [...prev, file]);
                setActiveFile(file);
            } else {
                console.error('Failed to load file:', data.error);
                showToast(data.error || 'Failed to load file.', 'error');
            }
        } catch (error) {
            console.error('Error fetching file:', error);
        }
    };

    const handleCloseFile = (path: string) => {
        setOpenFiles((prev) => {
            const next = prev.filter((f) => f.path !== path);
            if (activeFile?.path === path) setActiveFile(next[next.length - 1] || null);
            return next;
        });
    };

    const handleSave = async (content: string): Promise<boolean> => {
        if (!activeFile) return false;
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/save`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ filePath: activeFile.path, content, projectId }),
            });
            if (response.ok) {
                const saved = { ...activeFile, content };
                setActiveFile(saved);
                setOpenFiles((prev) => prev.map((f) => (f.path === saved.path ? saved : f)));
                setDirty(false);
                showToast('File saved successfully!', 'success');
                return true;
            }
            showToast('Failed to save file.', 'error');
            return false;
        } catch (error) {
            console.error('Error saving file:', error);
            showToast('Failed to save file.', 'error');
            return false;
        }
    };

    const railBtn = (id: typeof rail, label: string, icon: React.ReactNode, onClick?: () => void) => (
        <button title={label} aria-label={label} aria-pressed={rail === id}
            onClick={() => { setRail(id); onClick?.(); }}
            className={`relative flex h-10 w-10 items-center justify-center rounded-lg transition ${rail === id ? 'bg-[#2a1a08] text-[#fb923c]' : 'text-slate-500 hover:bg-white/5 hover:text-slate-200'}`}>
            {rail === id && <span className="absolute -left-1 h-6 w-[3px] rounded bg-[#f97316]" />}
            {icon}
        </button>
    );

    const normalizedPreview = /^https?:\/\//.test(previewUrl) ? previewUrl : `http://${previewUrl}`;

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-[#0b0f14] text-slate-100">
            <TopBar
                projectName={projectName}
                frameworkName={frameworkName}
                activeFileName={activeFile?.name}
                dirty={dirty}
                terminalOpen={terminalOpen}
                explorerOpen={explorerOpen}
                rightPanelOpen={rightOpen}
                onToggleTerminal={() => setTerminalOpen((o) => !o)}
                onToggleExplorer={() => setExplorerOpen((o) => !o)}
                onToggleRightPanel={() => setRightOpen((o) => !o)}
                onRun={() => setTerminalOpen(true)}
            />
            <div className="flex min-h-0 flex-1">
                <nav className="flex w-12 shrink-0 flex-col items-center gap-1.5 border-r border-[#1f2937] bg-[#0d1219] px-1 py-2.5" aria-label="Activity">
                    {railBtn('files', 'Explorer', <FileCode2 size={20} />, () => setExplorerOpen(true))}
                    {railBtn('search', 'Search files', <Search size={20} />, () => setExplorerOpen(true))}
                    {railBtn('git', 'Source control', <GitBranch size={20} />)}
                    {railBtn('modules', 'Modules', <Blocks size={20} />)}
                    {railBtn('ai', 'AI assistant', <Sparkles size={20} />, () => { setRightOpen(true); setRightTab('ai'); })}
                    <span className="mt-auto">{railBtn('settings', 'Settings', <Settings size={20} />)}</span>
                </nav>

                {explorerOpen && <FileExplorer onFileSelect={handleFileSelect} projectName={projectName} />}

                <div className="flex min-w-0 flex-1 flex-col">
                    <CodeEditor
                        activeFile={activeFile}
                        openFiles={openFiles}
                        onSave={handleSave}
                        onSelectFile={setActiveFile}
                        onCloseFile={handleCloseFile}
                        onDirtyChange={setDirty}
                    />
                    {terminalOpen && (
                        <>
                            <div className="h-1 shrink-0 cursor-row-resize bg-transparent transition hover:bg-[#f97316]/60"
                                onMouseDown={handleTerminalResizeStart}
                                role="separator" aria-orientation="horizontal" aria-label="Resize terminal" />
                            <div className="shrink-0 border-t border-[#1f2937]" style={{ height: terminalHeight }}>
                                <TerminalPanel onClose={() => setTerminalOpen(false)} />
                            </div>
                        </>
                    )}
                </div>

                {rightOpen && (
                    <aside className="flex w-[320px] shrink-0 flex-col border-l border-[#1f2937] bg-[#0d1219] max-xl:hidden">
                        <div className="flex h-10 shrink-0 items-center gap-5 border-b border-[#1f2937] px-4 text-[13px]">
                            <button onClick={() => setRightTab('preview')} aria-pressed={rightTab === 'preview'}
                                className={`relative inline-flex items-center gap-1.5 py-2.5 font-medium ${rightTab === 'preview' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}>
                                <Globe size={14} className={rightTab === 'preview' ? 'text-[#fb923c]' : ''} /> Preview
                                {rightTab === 'preview' && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#f97316]" />}
                            </button>
                            <button onClick={() => setRightTab('ai')} aria-pressed={rightTab === 'ai'}
                                className={`relative inline-flex items-center gap-1.5 py-2.5 font-medium ${rightTab === 'ai' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}>
                                <Sparkles size={14} className={rightTab === 'ai' ? 'text-[#fb923c]' : ''} /> AI
                                {rightTab === 'ai' && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#f97316]" />}
                            </button>
                        </div>

                        {rightTab === 'preview' ? (
                            <div className="flex min-h-0 flex-1 flex-col p-3">
                                <div className="flex items-center gap-1.5">
                                    <button aria-label="Reload preview" title="Reload preview" onClick={() => { setPreviewLoaded(true); setPreviewKey((k) => k + 1); }}
                                        className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white"><RefreshCw size={14} /></button>
                                    <label className="relative min-w-0 flex-1">
                                        <Lock size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600" />
                                        <input value={previewUrl} onChange={(e) => setPreviewUrl(e.target.value)}
                                            onKeyDown={(e) => { if (e.key === 'Enter') { setPreviewLoaded(true); setPreviewKey((k) => k + 1); } }}
                                            aria-label="Preview URL"
                                            className="w-full rounded-md border border-[#1f2937] bg-[#0b0f14] py-1.5 pl-7 pr-2 font-mono text-[12px] text-slate-300 outline-none focus:border-[#f97316]" />
                                    </label>
                                    <a href={normalizedPreview} target="_blank" rel="noreferrer" aria-label="Open preview in new tab" title="Open in new tab"
                                        className="rounded-md p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-white"><ExternalLink size={14} /></a>
                                </div>
                                {previewLoaded ? (
                                    <div className="mt-3 min-h-0 flex-1 overflow-hidden rounded-lg border border-[#1f2937] bg-white">
                                        <iframe key={previewKey} src={normalizedPreview} title="Live preview" className="h-full w-full border-0" />
                                    </div>
                                ) : (
                                    <div className="dot-grid mt-3 flex min-h-0 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-[#263449] px-6 text-center">
                                        <Globe size={24} className="text-[#fb923c]" />
                                        <p className="mt-3 text-[14px] font-medium text-slate-200">No preview running yet</p>
                                        <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-500">
                                            Start your dev server in the terminal (for example <span className="font-mono text-lime-400">npm run dev</span>), then load its port here.
                                        </p>
                                        <button className="btn-primary mt-5 !px-4 !py-2 text-[13px]"
                                            onClick={() => { setPreviewLoaded(true); setPreviewKey((k) => k + 1); }}>
                                            Load preview
                                        </button>
                                    </div>
                                )}
                                <p className="mt-3 text-[12px] text-slate-500">
                                    Start your dev server in the terminal, then point the preview at its port.
                                </p>
                            </div>
                        ) : (
                            <div className="flex min-h-0 flex-1 flex-col p-4">
                                <h2 className="flex flex-wrap items-center gap-2.5 text-[17px] font-semibold text-white">
                                    Ask Citru AI
                                    <span className="rounded bg-[#3a2410] px-2 py-0.5 text-[11px] font-semibold text-[#fdba74]">Early-access preview</span>
                                </h2>
                                <p className="mt-1.5 text-[13px] text-slate-400">Ask about the files in this workspace.</p>
                                <div className="dot-grid mt-5 flex-1 rounded-xl border border-dashed border-[#263449] p-5 text-center">
                                    <Sparkles size={22} className="mx-auto text-[#fb923c]" />
                                    <p className="mt-3 text-[13.5px] font-medium text-slate-300">AI assistant is coming soon</p>
                                    <p className="mx-auto mt-1.5 max-w-[230px] text-[12.5px] leading-relaxed text-slate-500">
                                        Explanations and code help for the file you're editing will land here.
                                    </p>
                                    {activeFile && <span className="badge mt-4"><FileCode2 size={12} className="text-sky-400" />{activeFile.name}</span>}
                                </div>
                                <div className="mt-4 rounded-xl border border-[#263449] bg-[#0e141d] p-3 opacity-70">
                                    <p className="text-[13px] text-slate-500">Ask about your workspace…</p>
                                    <div className="mt-3 flex items-center justify-between">
                                        <span className="badge">{activeFile ? activeFile.name : 'No file open'}</span>
                                        <button disabled aria-label="Send (coming soon)" className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f97316] text-[#1a0e02] disabled:opacity-50">
                                            <Send size={14} />
                                        </button>
                                    </div>
                                </div>
                                <p className="mt-3 text-[11.5px] text-slate-600">Review suggestions before applying them.</p>
                            </div>
                        )}
                    </aside>
                )}
            </div>

            <footer className="flex h-6 shrink-0 items-center gap-4 bg-[#2a1a08] px-3 font-mono text-[11px] text-[#fdba74]">
                <span className="inline-flex items-center gap-1.5"><GitBranch size={11} /> main</span>
                <span className="inline-flex items-center gap-1"><CircleX size={11} /> 0</span>
                <span className="inline-flex items-center gap-1"><TriangleAlert size={11} /> 0</span>
                <span className="ml-auto hidden items-center gap-4 sm:inline-flex">
                    <span>Spaces: 2</span><span>UTF-8</span>
                    <span>{activeFile ? activeFile.name.split('.').pop()?.toUpperCase() : 'TEXT'}</span>
                    <span className={terminalOpen ? 'text-lime-400' : 'text-slate-500'}>
                        ● Terminal {terminalOpen ? 'open' : 'closed'}
                    </span>
                </span>
                <CircleAlert size={11} className="sm:hidden" />
            </footer>
        </div>
    );
};

export default IDELayout;
