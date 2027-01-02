import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, FileCode2, Send, Sparkles, Square, Trash2, TriangleAlert } from 'lucide-react';
import { API_BASE_URL, authFetch } from '../../services/api';
import { useToast } from '../../contexts/ToastContext';
import type { ActiveFile } from './IDELayout';

interface AiPanelProps {
    activeFile: ActiveFile | null;
    dirty: boolean;
    runError: string | null;
    onApplyCode: (code: string) => Promise<boolean>;
}

interface Message {
    role: 'user' | 'assistant';
    content: string;
}

/** Render inline `code` and **bold** without raw HTML. */
function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
        if (part.startsWith('`') && part.endsWith('`')) {
            return <code key={`${keyPrefix}-${i}`} className="rounded bg-white/10 px-1 py-px font-mono text-[12px] text-amber-200">{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('**') && part.endsWith('**')) {
            return <strong key={`${keyPrefix}-${i}`} className="font-semibold text-slate-100">{part.slice(2, -2)}</strong>;
        }
        return <React.Fragment key={`${keyPrefix}-${i}`}>{part}</React.Fragment>;
    });
}

const CodeBlock: React.FC<{ code: string; lang: string; canApply: boolean; onApply: (code: string) => void }> = ({ code, lang, canApply, onApply }) => {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch { /* clipboard unavailable */ }
    };
    return (
        <div className="my-2 overflow-hidden rounded-lg border border-[#263449] bg-[#0b0f14]">
            <div className="flex items-center gap-2 border-b border-[#1f2937] px-2.5 py-1.5">
                <span className="font-mono text-[11px] text-slate-500">{lang || 'code'}</span>
                <span className="ml-auto flex gap-1">
                    <button onClick={copy} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-white">
                        {copied ? <Check size={11} className="text-lime-400" /> : <Copy size={11} />} {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button onClick={() => onApply(code)} disabled={!canApply} title={canApply ? 'Replace the current file with this code' : 'Open a file first'}
                        className="inline-flex items-center gap-1 rounded bg-[#f97316]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#fdba74] transition hover:bg-[#f97316]/25 disabled:opacity-40">
                        Apply to file
                    </button>
                </span>
            </div>
            <pre className="max-h-64 overflow-auto p-2.5 font-mono text-[12px] leading-relaxed text-slate-200">{code}</pre>
        </div>
    );
};

/** Minimal safe markdown: code fences, headings, lists, paragraphs. No raw HTML. */
function renderMarkdown(text: string, canApply: boolean, onApply: (code: string) => void): React.ReactNode[] {
    const blocks = text.split(/```(\w*)\n?([\s\S]*?)(?:```|$)/g);
    const nodes: React.ReactNode[] = [];
    for (let i = 0; i < blocks.length; i += 3) {
        const prose = blocks[i] ?? '';
        prose.split(/\n{2,}/).forEach((para, j) => {
            const trimmed = para.trim();
            if (!trimmed) return;
            const lines = trimmed.split('\n');
            if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
                nodes.push(
                    <ul key={`p${i}-${j}`} className="my-1.5 list-disc space-y-1 pl-5">
                        {lines.map((l, k) => <li key={k}>{renderInline(l.replace(/^\s*[-*]\s+/, ''), `p${i}-${j}-${k}`)}</li>)}
                    </ul>
                );
            } else if (/^#{1,4}\s+/.test(trimmed)) {
                nodes.push(<p key={`p${i}-${j}`} className="mt-2.5 font-semibold text-slate-100">{renderInline(trimmed.replace(/^#{1,4}\s+/, ''), `p${i}-${j}`)}</p>);
            } else {
                nodes.push(<p key={`p${i}-${j}`} className="my-1.5 whitespace-pre-wrap">{renderInline(trimmed, `p${i}-${j}`)}</p>);
            }
        });
        const code = blocks[i + 2];
        if (code !== undefined && code.trim()) {
            nodes.push(<CodeBlock key={`c${i}`} code={code.replace(/\n$/, '')} lang={blocks[i + 1] ?? ''} canApply={canApply} onApply={onApply} />);
        }
    }
    return nodes;
}

/**
 * Citru AI panel. Chat streams from the backend (Gemini) over SSE; the
 * current file is included as context only when the toggle is on, and
 * code is applied to the file only on an explicit "Apply to file" click.
 */
const AiPanel: React.FC<AiPanelProps> = ({ activeFile, dirty, runError, onApplyCode }) => {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [streaming, setStreaming] = useState(false);
    const [configured, setConfigured] = useState<boolean | null>(null);
    const [includeFile, setIncludeFile] = useState(true);
    const [selection, setSelection] = useState('');
    const [error, setError] = useState<string | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const { showToast } = useToast();

    useEffect(() => {
        const id = localStorage.getItem('currentProjectId');
        if (!id) { setConfigured(false); return; }
        authFetch(`${API_BASE_URL}/projects/${id}/ai/status`)
            .then(async (res) => { const data = await res.json().catch(() => ({})); setConfigured(res.ok ? Boolean(data.configured) : false); })
            .catch(() => setConfigured(false));
    }, []);

    useEffect(() => {
        const onSelection = (e: Event) => setSelection((e as CustomEvent).detail || '');
        window.addEventListener('editorSelection', onSelection);
        return () => window.removeEventListener('editorSelection', onSelection);
    }, []);

    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
    }, [messages]);

    const apply = useCallback(async (code: string) => {
        if (!activeFile) return;
        if (dirty && !window.confirm(`"${activeFile.name}" has unsaved changes. Replace the whole file with this code?`)) return;
        if (!dirty && !window.confirm(`Replace the whole of "${activeFile.name}" with this code?`)) return;
        const ok = await onApplyCode(code);
        showToast(ok ? `Applied to ${activeFile.name}` : 'Could not apply code.', ok ? 'success' : 'error');
    }, [activeFile, dirty, onApplyCode, showToast]);

    const send = useCallback(async (text: string, opts?: { withError?: boolean }) => {
        const prompt = text.trim();
        const id = localStorage.getItem('currentProjectId');
        if (!prompt || streaming || !id) return;
        const history: Message[] = [...messages, { role: 'user' as const, content: prompt }].slice(-20);
        setMessages([...history, { role: 'assistant', content: '' }]);
        setInput('');
        setError(null);
        setStreaming(true);
        const abort = new AbortController();
        abortRef.current = abort;
        try {
            const res = await authFetch(`${API_BASE_URL}/projects/${id}/ai/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: abort.signal,
                body: JSON.stringify({
                    messages: history,
                    currentFilePath: activeFile?.path,
                    includeCurrentFile: includeFile,
                    selection: selection || undefined,
                    errorText: opts?.withError ? (runError || undefined) : undefined,
                }),
            });
            if (!res.ok || !res.body) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.error || `AI request failed (${res.status})`);
            }
            const reader = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let reply = '';
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';
                for (const line of lines) {
                    if (!line.startsWith('data:')) continue;
                    try {
                        const event = JSON.parse(line.slice(5).trim());
                        if (event.type === 'chunk') {
                            reply += event.text;
                            const snapshot = reply;
                            setMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: snapshot }]);
                        } else if (event.type === 'error') {
                            throw new Error(event.error || 'AI request failed');
                        }
                    } catch (err: any) {
                        if (err instanceof SyntaxError) continue;
                        throw err;
                    }
                }
            }
            if (!reply) setMessages((prev) => prev.slice(0, -1));
        } catch (err: any) {
            setMessages((prev) => (prev[prev.length - 1]?.content ? prev : prev.slice(0, -1)));
            if (err?.name !== 'AbortError') setError(err?.message || 'AI request failed');
        } finally {
            setStreaming(false);
            abortRef.current = null;
        }
    }, [messages, streaming, activeFile, includeFile, selection, runError]);

    const chips: { label: string; prompt: string; withError?: boolean }[] = [
        { label: 'Explain this file', prompt: activeFile ? `Explain what ${activeFile.name} does, briefly.` : 'Explain this project briefly.' },
        { label: 'Fix the error', prompt: 'Help me fix this error. Show the corrected code.', withError: true },
        { label: 'Generate code', prompt: 'Generate code for: ' },
    ];

    return (
        <div className="flex min-h-0 flex-1 flex-col p-4">
            <h2 className="flex flex-wrap items-center gap-2.5 text-[17px] font-semibold text-white">
                Ask Citru AI
                <span className="rounded bg-[#3a2410] px-2 py-0.5 text-[11px] font-semibold text-[#fdba74]">Gemini</span>
            </h2>
            <p className="mt-1.5 text-[13px] text-slate-400">Ask about the files in this workspace.</p>

            {configured === false && (
                <div className="mt-4 flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[12.5px] leading-relaxed text-amber-200">
                    <TriangleAlert size={15} className="mt-0.5 shrink-0" />
                    <span>AI is not set up yet. Add <code className="font-mono">GEMINI_API_KEY</code> to <code className="font-mono">backend/.env</code> and restart the backend.</span>
                </div>
            )}

            <div ref={scrollRef} className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
                {messages.length === 0 && (
                    <div className="dot-grid rounded-xl border border-dashed border-[#263449] p-5 text-center">
                        <Sparkles size={22} className="mx-auto text-[#fb923c]" />
                        <p className="mt-3 text-[13.5px] font-medium text-slate-300">Explain, fix, generate</p>
                        <p className="mx-auto mt-1.5 max-w-[240px] text-[12.5px] leading-relaxed text-slate-500">
                            The current file is shared as context (never your .env or secrets). Review code before applying it.
                        </p>
                    </div>
                )}
                {messages.map((m, i) => (
                    <div key={i} className={m.role === 'user'
                        ? 'ml-8 rounded-xl bg-[#2a1a08] px-3 py-2 text-[13px] leading-relaxed text-orange-100'
                        : 'mr-2 rounded-xl border border-[#263449] bg-[#0e141d] px-3 py-1.5 text-[13px] leading-relaxed text-slate-300'}>
                        {m.role === 'user'
                            ? <p className="whitespace-pre-wrap">{m.content}</p>
                            : m.content
                                ? renderMarkdown(m.content, Boolean(activeFile), apply)
                                : <p className="py-1 text-slate-500">Thinking…</p>}
                    </div>
                ))}
                {error && (
                    <div className="flex gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-[12.5px] text-red-200">
                        <TriangleAlert size={15} className="mt-0.5 shrink-0" /><span>{error}</span>
                    </div>
                )}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                    <button key={chip.label} disabled={streaming || configured === false}
                        onClick={() => chip.label === 'Generate code' ? setInput(chip.prompt) : void send(chip.prompt, { withError: chip.withError })}
                        className="rounded-full border border-[#263449] px-2.5 py-1 text-[12px] text-slate-300 transition hover:border-[#f97316]/60 hover:text-white disabled:opacity-40">
                        {chip.label}
                    </button>
                ))}
                {messages.length > 0 && (
                    <button onClick={() => { setMessages([]); setError(null); }} disabled={streaming}
                        className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] text-slate-500 transition hover:text-white disabled:opacity-40">
                        <Trash2 size={12} /> Clear
                    </button>
                )}
            </div>

            <div className="mt-2.5 rounded-xl border border-[#263449] bg-[#0e141d] p-3">
                <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={3}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input); } }}
                    placeholder="Ask about your workspace… (Enter to send)"
                    aria-label="Ask Citru AI"
                    className="w-full resize-none bg-transparent text-[13px] text-slate-200 outline-none placeholder:text-slate-600" />
                <div className="mt-2 flex items-center gap-2">
                    <button onClick={() => setIncludeFile((v) => !v)} aria-pressed={includeFile}
                        title={activeFile ? (includeFile ? `Including ${activeFile.name} as context` : 'Current file not included') : 'No file open'}
                        className={`badge transition ${includeFile && activeFile ? '' : 'opacity-50'}`}>
                        <FileCode2 size={12} className="text-sky-400" />
                        {activeFile ? activeFile.name : 'No file open'}
                    </button>
                    {selection && <span className="badge">Selection ({selection.length} chars)</span>}
                    {streaming ? (
                        <button onClick={() => abortRef.current?.abort()} aria-label="Stop generating"
                            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/80 text-white transition hover:bg-red-500">
                            <Square size={13} />
                        </button>
                    ) : (
                        <button onClick={() => void send(input)} disabled={!input.trim() || configured === false} aria-label="Send"
                            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg bg-[#f97316] text-[#1a0e02] transition hover:bg-[#fb923c] disabled:opacity-40">
                            <Send size={14} />
                        </button>
                    )}
                </div>
            </div>
            <p className="mt-2.5 text-[11.5px] text-slate-600">Review suggestions before applying them.</p>
        </div>
    );
};

export default AiPanel;
