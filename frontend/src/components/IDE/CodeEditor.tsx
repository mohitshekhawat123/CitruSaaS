import React, { useState, useEffect, useRef } from 'react';
import { ActiveFile } from './IDELayout';
import { ChevronRight, FileCode2, Save, X } from 'lucide-react';

interface CodeEditorProps {
    activeFile: ActiveFile | null;
    openFiles: ActiveFile[];
    onSave: (content: string) => void;
    onSelectFile: (file: ActiveFile) => void;
    onCloseFile: (path: string) => void;
    onDirtyChange: (dirty: boolean) => void;
}

const CodeEditor: React.FC<CodeEditorProps> = ({ activeFile, openFiles, onSave, onSelectFile, onCloseFile, onDirtyChange }) => {
    const [code, setCode] = useState('');
    const [cursor, setCursor] = useState({ line: 1, col: 1 });
    const gutterRef = useRef<HTMLDivElement | null>(null);
    const areaRef = useRef<HTMLTextAreaElement | null>(null);

    useEffect(() => {
        setCode(activeFile ? activeFile.content : '');
        onDirtyChange(false);
        setCursor({ line: 1, col: 1 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeFile?.path]);

    const lineCount = Math.max(1, code.split('\n').length);
    const dirty = !!activeFile && code !== activeFile.content;

    useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

    const updateCursor = () => {
        const el = areaRef.current;
        if (!el) return;
        const before = el.value.slice(0, el.selectionStart);
        const lines = before.split('\n');
        setCursor({ line: lines.length, col: lines[lines.length - 1].length + 1 });
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (activeFile) onSave(code);
        }
        if (e.key === 'Tab') {
            e.preventDefault();
            const el = areaRef.current;
            if (!el) return;
            const { selectionStart, selectionEnd } = el;
            const next = code.slice(0, selectionStart) + '  ' + code.slice(selectionEnd);
            setCode(next);
            requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = selectionStart + 2; });
        }
    };

    const crumbs = activeFile ? activeFile.path.split('/') : [];

    return (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#0b0f14]">
            <div className="flex shrink-0 items-end gap-0.5 overflow-x-auto border-b border-[#1f2937] bg-[#0d1219] px-2 pt-1.5">
                {openFiles.length === 0 && <span className="px-3 pb-2 pt-1 text-[12.5px] text-slate-600">No file open</span>}
                {openFiles.map((file) => {
                    const active = activeFile?.path === file.path;
                    return (
                        <span key={file.path}
                            className={`group inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-t-lg border border-b-0 px-3.5 py-2 text-[13px] ${active ? 'border-[#263449] bg-[#111827] text-slate-100 shadow-[inset_0_2px_0_#f97316]' : 'border-transparent text-slate-500 hover:text-slate-300'}`}
                            onClick={() => onSelectFile(file)}>
                            <FileCode2 size={14} className={active ? 'text-sky-400' : 'text-slate-600'} />
                            {file.name}
                            {active && dirty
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
                    <button onClick={() => onSave(code)} title="Save (Ctrl+S)"
                        className="mb-1.5 ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium text-slate-400 transition hover:bg-white/5 hover:text-white">
                        <Save size={13} /> Save
                    </button>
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
                <div className="relative flex min-h-0 flex-1">
                    <div ref={gutterRef} aria-hidden="true"
                        className="w-[52px] shrink-0 select-none overflow-hidden border-r border-[#161e2a] bg-[#0b0f14] py-4 text-right font-mono text-[13px] leading-6 text-slate-600">
                        {Array.from({ length: lineCount }).map((_, i) => (
                            <div key={i} className={`pr-4 ${cursor.line === i + 1 ? 'text-slate-300' : ''}`}>{i + 1}</div>
                        ))}
                    </div>
                    <textarea
                        ref={areaRef}
                        aria-label={`Editor for ${activeFile.name}`}
                        className="min-w-0 flex-1 resize-none bg-transparent px-4 py-4 font-mono text-[13.5px] leading-6 text-slate-200 caret-[#f97316] outline-none"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        onKeyDown={handleKeyDown}
                        onClick={updateCursor}
                        onKeyUp={updateCursor}
                        onScroll={(e) => { if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop; }}
                        spellCheck={false}
                        wrap="off"
                    />
                    <div aria-hidden="true" className="hidden w-[72px] shrink-0 overflow-hidden border-l border-[#161e2a] bg-[#0d1219] p-2 lg:block">
                        {code.split('\n').slice(0, 90).map((line, i) => (
                            <div key={i} className="mb-[3px] h-[3px] rounded-sm"
                                style={{
                                    width: `${Math.min(100, 12 + line.trim().length * 2.2)}%`,
                                    background: line.trim().startsWith('//') ? '#334155' : i % 5 === 0 ? '#7c3aed88' : '#47556988',
                                }} />
                        ))}
                    </div>
                </div>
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
