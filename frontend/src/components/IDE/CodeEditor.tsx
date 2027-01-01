import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ActiveFile } from './IDELayout';
import { ChevronRight, FileCode2, Loader2, Save, WrapText, X } from 'lucide-react';

// Monaco is large; load it only when the IDE editor first renders so the
// landing page and dashboard stay light.
const MonacoPane = lazy(() => import('./MonacoPane'));

interface CodeEditorProps {
    activeFile: ActiveFile | null;
    openFiles: ActiveFile[];
    onSave: (content: string) => Promise<boolean> | boolean | void;
    onSelectFile: (file: ActiveFile) => void;
    onCloseFile: (path: string) => void;
    onDirtyChange: (dirty: boolean) => void;
}

const CodeEditor: React.FC<CodeEditorProps> = ({ activeFile, openFiles, onSave, onSelectFile, onCloseFile, onDirtyChange }) => {
    const [cursor, setCursor] = useState({ line: 1, col: 1 });
    const [dirtyPaths, setDirtyPaths] = useState<Set<string>>(new Set());
    const [wordWrap, setWordWrap] = useState(false);
    const saveRef = useRef<(() => void) | null>(null);

    const handleFileDirtyChange = useCallback((path: string, dirty: boolean) => {
        setDirtyPaths((prev) => {
            if (prev.has(path) === dirty) return prev;
            const next = new Set(prev);
            if (dirty) next.add(path); else next.delete(path);
            return next;
        });
    }, []);

    // Drop dirty flags for tabs that were closed.
    useEffect(() => {
        const openPaths = new Set(openFiles.map((f) => f.path));
        setDirtyPaths((prev) => {
            const next = new Set([...prev].filter((p) => openPaths.has(p)));
            return next.size === prev.size ? prev : next;
        });
    }, [openFiles]);

    const activeDirty = !!activeFile && dirtyPaths.has(activeFile.path);
    useEffect(() => { onDirtyChange(activeDirty); }, [activeDirty, onDirtyChange]);

    const handleCursorChange = useCallback((line: number, col: number) => {
        setCursor((prev) => (prev.line === line && prev.col === col ? prev : { line, col }));
    }, []);

    const crumbs = activeFile ? activeFile.path.split('/') : [];

    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#0b0f14]">
            <div className="flex shrink-0 items-end gap-0.5 overflow-x-auto border-b border-[#1f2937] bg-[#0d1219] px-2 pt-1.5">
                {openFiles.length === 0 && <span className="px-3 pb-2 pt-1 text-[12.5px] text-slate-600">No file open</span>}
                {openFiles.map((file) => {
                    const active = activeFile?.path === file.path;
                    const dirty = dirtyPaths.has(file.path);
                    return (
                        <span key={file.path}
                            className={`group inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-3.5 py-2 text-[13px] ${active ? 'border-[#263449] bg-[#111827] text-slate-100 shadow-[inset_0_2px_0_#f97316]' : 'border-transparent text-slate-500 hover:text-slate-300'}`}
                            onClick={() => onSelectFile(file)}>
                            <FileCode2 size={14} className={active ? 'text-sky-400' : 'text-slate-600'} />
                            {file.name}
                            {dirty
                                ? <span className="h-2 w-2 rounded-full bg-slate-300" title="Unsaved changes" />
                                : (
                                    <button aria-label={`Close ${file.name}`}
                                        onClick={(e) => { e.stopPropagation(); onCloseFile(file.path); }}
                                        className="rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100">
                                        <X size={12} />
                                    </button>
                                )}
                        </span>
                    );
                })}
                {activeFile && (
                    <span className="mb-1.5 ml-auto inline-flex shrink-0 items-center gap-1">
                        <button onClick={() => setWordWrap((w) => !w)} title="Toggle word wrap (Alt+Z in editor)"
                            aria-pressed={wordWrap}
                            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition hover:bg-white/5 hover:text-white ${wordWrap ? 'text-[#fb923c]' : 'text-slate-400'}`}>
                            <WrapText size={13} /> Wrap
                        </button>
                        <button onClick={() => saveRef.current?.()} title="Save (Ctrl+S)"
                            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium text-slate-400 transition hover:bg-white/5 hover:text-white">
                            <Save size={13} /> Save
                        </button>
                    </span>
                )}
            </div>

            {activeFile && (
                <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[#161e2a] px-4 py-1.5 text-[12.5px] text-slate-500">
                    {crumbs.map((part, i) => (
                        <span key={i} className="inline-flex shrink-0 items-center gap-1">
                            {i > 0 && <ChevronRight size={12} className="text-slate-700" />}
                            <span className={i === crumbs.length - 1 ? 'text-slate-300' : ''}>{part}</span>
                        </span>
                    ))}
                    <span className="ml-auto shrink-0 font-mono text-[11.5px] text-slate-600">Ln {cursor.line}, Col {cursor.col}</span>
                </div>
            )}

            {activeFile ? (
                <Suspense fallback={(
                    <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-slate-500">
                        <Loader2 size={16} className="animate-spin text-[#fb923c]" /> Loading editor…
                    </div>
                )}>
                    <MonacoPane
                        activeFile={activeFile}
                        openFiles={openFiles}
                        wordWrap={wordWrap}
                        onSave={onSave}
                        onFileDirtyChange={handleFileDirtyChange}
                        onCursorChange={handleCursorChange}
                        saveRef={saveRef}
                    />
                </Suspense>
            ) : (
                <div className="dot-grid flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
                    <span className="flex h-14 w-16 items-center justify-center rounded-xl bg-[#2a1a08] font-mono text-lg font-bold text-[#fb923c]">&lt;/&gt;</span>
                    <p className="text-[15px] font-medium text-slate-300">Select a file to start editing</p>
                    <p className="max-w-sm text-[13px] text-slate-500">Pick a file from the explorer, or create a new one. Changes save with Ctrl+S and sync with the terminal.</p>
                </div>
            )}
        </div>
    );
};

export default CodeEditor;
