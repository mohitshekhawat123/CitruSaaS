import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { API_BASE_URL } from '../../services/api';
import { ChevronDown, Plus, RotateCw, SquareTerminal, Trash2, X } from 'lucide-react';

interface TerminalPanelProps {
    onClose: () => void;
    /** Live run/install logs shown in the Output tab. */
    outputLogs?: string[];
    /** Bump to jump to the Output tab (e.g. when a run starts). */
    outputSignal?: number;
}

type Status = 'connecting' | 'connected' | 'disconnected' | 'error';

/** ws(s)://host/ws/terminal derived from the REST API base URL. */
function terminalSocketUrl(): string {
    const api = new URL(API_BASE_URL, window.location.origin);
    const protocol = api.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${api.host}/ws/terminal`;
}

const TerminalPanel: React.FC<TerminalPanelProps> = ({ onClose, outputLogs = [], outputSignal = 0 }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const [status, setStatus] = useState<Status>('connecting');
    const [statusText, setStatusText] = useState('Connecting…');
    const [reconnectKey, setReconnectKey] = useState(0);
    const [tab, setTab] = useState<'terminal' | 'output' | 'problems'>('terminal');
    const outputRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => { if (outputSignal > 0) setTab('output'); }, [outputSignal]);
    useEffect(() => {
        const el = outputRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [outputLogs, tab]);

    const reconnect = useCallback(() => setReconnectKey((k) => k + 1), []);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const projectId = localStorage.getItem('currentProjectId');
        const token = localStorage.getItem('token');

        const term = new Terminal({
            cursorBlink: true,
            fontSize: 13,
            fontFamily: '"JetBrains Mono", Consolas, Menlo, monospace',
            theme: {
                background: '#0a0e13',
                foreground: '#cbd5e1',
                cursor: '#84cc16',
                selectionBackground: 'rgba(249,115,22,0.35)',
            },
        });
        const fitAddon = new FitAddon();
        term.loadAddon(fitAddon);
        term.open(container);
        fitAddon.fit();

        if (!projectId || !token) {
            setStatus('error');
            setStatusText(!token ? 'Login required for the terminal.' : 'No project is open.');
            term.writeln('\x1b[31mTerminal unavailable: ' +
                (!token ? 'please log in first.' : 'open a project first.') + '\x1b[0m');
            return () => term.dispose();
        }

        setStatus('connecting');
        setStatusText('Connecting…');

        let ws: WebSocket | null = null;
        let disposed = false;
        let dataDisposable: { dispose: () => void } | null = null;
        let resizeObserver: ResizeObserver | null = null;

        // Small delay so React StrictMode's dev double-mount does not race
        // two sessions for the same project; cleanup cancels the timer.
        const connectTimer = setTimeout(() => {
        const socket = new WebSocket(terminalSocketUrl());
        ws = socket;

        const sendResize = () => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
            }
        };

        socket.onopen = () => {
            if (disposed) return;
            // Authenticate in the first message so the token stays out of URLs.
            socket.send(JSON.stringify({
                type: 'auth',
                token,
                projectId,
                cols: term.cols,
                rows: term.rows,
            }));
        };

        socket.onmessage = (event) => {
            if (disposed) return;
            let msg: { type?: string; data?: string; message?: string; exitCode?: number };
            try {
                msg = JSON.parse(event.data as string);
            } catch {
                return;
            }
            if (msg.type === 'output' && typeof msg.data === 'string') {
                term.write(msg.data);
            } else if (msg.type === 'ready') {
                setStatus('connected');
                setStatusText(msg.message || 'Connected');
                term.focus();
            } else if (msg.type === 'error') {
                setStatus('error');
                setStatusText(msg.message || 'Terminal error');
                term.writeln(`\r\n\x1b[31m${msg.message || 'Terminal error'}\x1b[0m`);
            } else if (msg.type === 'exit') {
                setStatus('disconnected');
                setStatusText(`Shell exited (code ${msg.exitCode ?? 0}). Changes synced back.`);
                term.writeln('\r\n\x1b[33m[process exited — changes synced back to the project]\x1b[0m');
            }
        };

        socket.onclose = () => {
            if (disposed) return;
            setStatus((prev) => (prev === 'error' ? prev : 'disconnected'));
            setStatusText((prev) =>
                prev.startsWith('Shell exited') ? prev : 'Disconnected. Changes sync back on close.');
        };

        socket.onerror = () => {
            if (disposed) return;
            setStatus('error');
            setStatusText('Could not connect. Is the backend running with the terminal enabled?');
        };

        dataDisposable = term.onData((data) => {
            if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'input', data }));
            }
        });

        resizeObserver = new ResizeObserver(() => {
            fitAddon.fit();
            sendResize();
        });
        resizeObserver.observe(container);
        }, 300);

        const disconnect = () => {
            if (disposed) return;
            disposed = true;
            clearTimeout(connectTimer);
            resizeObserver?.disconnect();
            dataDisposable?.dispose();
            ws?.close();
            term.dispose();
        };
        const restore = (event: PageTransitionEvent) => {
            if (event.persisted) reconnect();
        };
        window.addEventListener('pagehide', disconnect);
        window.addEventListener('pageshow', restore);
        window.addEventListener('projectChange', reconnect);
        return () => {
            window.removeEventListener('pagehide', disconnect);
            window.removeEventListener('pageshow', restore);
            window.removeEventListener('projectChange', reconnect);
            disconnect();
        };
    }, [reconnectKey, reconnect]);

    const tabBtn = (id: 'terminal' | 'output' | 'problems', label: React.ReactNode) => (
        <button type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
            className={`relative px-1 py-2 text-[12.5px] font-medium transition ${tab === id ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}>
            {label}
            {tab === id && <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#f97316]" />}
        </button>
    );

    return (
        <div className="flex h-full flex-col bg-[#0a0e13]">
            <div className="flex h-9 shrink-0 items-center gap-4 border-b border-[#161e2a] px-3">
                {tabBtn('terminal', <span className="inline-flex items-center gap-1.5"><SquareTerminal size={13} className="text-[#fb923c]" /> Terminal</span>)}
                {tabBtn('output', 'Output')}
                {tabBtn('problems', <span className="inline-flex items-center gap-1.5">Problems <span className="rounded bg-[#263449] px-1.5 py-px text-[10.5px] font-semibold text-slate-300">0</span></span>)}
                <span className="ml-auto flex items-center gap-1 text-slate-500">
                    <span className="mr-1 hidden items-center gap-1 text-[12px] sm:inline-flex">
                        <SquareTerminal size={13} /> bash <ChevronDown size={12} />
                    </span>
                    <button type="button" title="New terminal session" aria-label="New terminal session" onClick={reconnect}
                        className="rounded p-1.5 transition hover:bg-white/5 hover:text-white"><Plus size={14} /></button>
                    {status !== 'connected' && status !== 'connecting' && (
                        <button type="button" title="Reconnect" aria-label="Reconnect" onClick={reconnect}
                            className="rounded p-1.5 transition hover:bg-white/5 hover:text-white"><RotateCw size={13} /></button>
                    )}
                    <button type="button" title="Clear / restart shell" aria-label="Restart shell" onClick={reconnect}
                        className="rounded p-1.5 transition hover:bg-white/5 hover:text-white"><Trash2 size={13} /></button>
                    <button type="button" title="Close terminal" aria-label="Close terminal" onClick={onClose}
                        className="rounded p-1.5 transition hover:bg-white/5 hover:text-white"><X size={14} /></button>
                </span>
            </div>
            <div className="relative min-h-0 flex-1">
                <div ref={containerRef} className={`absolute inset-0 px-2 py-1.5 ${tab === 'terminal' ? '' : 'invisible'}`} />
                {tab === 'output' && (
                    <div ref={outputRef} className="absolute inset-0 overflow-y-auto p-4 font-mono text-[12.5px] leading-6 text-slate-300">
                        {outputLogs.length > 0 ? (
                            outputLogs.map((line, i) => (
                                <p key={i} className={`whitespace-pre-wrap break-all ${line.startsWith('[citru]') ? 'text-[#fb923c]' : ''}`}>{line}</p>
                            ))
                        ) : (
                            <>
                                <p>Run output appears here.</p>
                                <p className="text-slate-600">Press <span className="text-lime-400">Run</span> to install dependencies, start your project and open the preview.</p>
                            </>
                        )}
                    </div>
                )}
                {tab === 'problems' && (
                    <div className="absolute inset-0 overflow-y-auto p-4 text-[13px] text-slate-400">
                        <p>No problems have been detected in this workspace.</p>
                    </div>
                )}
            </div>
            <div className="flex h-6 shrink-0 items-center gap-2 border-t border-[#161e2a] px-3 text-[11.5px] text-slate-500">
                <span className={`h-1.5 w-1.5 rounded-full ${status === 'connected' ? 'bg-lime-400' : status === 'connecting' ? 'bg-amber-400' : 'bg-red-400'}`} />
                <span className="truncate">{statusText}</span>
                {status === 'connected' && <span className="ml-auto text-lime-500">Connected</span>}
            </div>
        </div>
    );
};

export default TerminalPanel;
