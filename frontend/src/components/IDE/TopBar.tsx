import { API_BASE_URL, authFetch } from '../../services/api';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { frameworks, Framework } from '../../types/config';
import AddModulesModal from '../AddModulesModal/AddModulesModal';
import { useToast } from '../../contexts/ToastContext';
import { CitrusMark } from '../Brand/Brand';
import {
    ArrowLeft, Blocks, ChevronDown, CloudCheck, Download, Loader2, PanelBottom, PanelLeft,
    PanelRight, Pencil, Play, Share2, Square,
} from 'lucide-react';

interface TopBarProps {
    projectName: string;
    frameworkName?: string;
    activeFileName?: string;
    dirty?: boolean;
    terminalOpen?: boolean;
    explorerOpen?: boolean;
    rightPanelOpen?: boolean;
    onToggleTerminal?: () => void;
    onToggleExplorer?: () => void;
    onToggleRightPanel?: () => void;
    onRun?: () => void;
    runState?: 'idle' | 'installing' | 'running' | 'stopped' | 'error';
}

const TopBar: React.FC<TopBarProps> = ({
    projectName, frameworkName, activeFileName, dirty,
    terminalOpen, explorerOpen, rightPanelOpen,
    onToggleTerminal, onToggleExplorer, onToggleRightPanel, onRun, runState = 'idle',
}) => {
    const [isAddModulesModalOpen, setIsAddModulesModalOpen] = useState(false);
    const { showToast } = useToast();
    const navigate = useNavigate();
    const currentFramework: Framework | null = frameworks.find((f) => f.name === frameworkName) || null;
    const username = localStorage.getItem('username') || 'You';

    const handleDownloadZip = async () => {
        const currentProjectId = localStorage.getItem('currentProjectId');
        if (!currentProjectId) {
            showToast('No project is currently loaded.', 'error');
            return;
        }
        try {
            // Authenticated download: window.open cannot send the JWT header.
            const response = await authFetch(`${API_BASE_URL}/files/download?projectId=${currentProjectId}`);
            if (!response.ok) throw new Error('Download failed');
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${projectName || 'project'}.zip`;
            a.click();
            URL.revokeObjectURL(url);
        } catch {
            showToast('Could not download the project ZIP.', 'error');
        }
    };

    const handleShare = async () => {
        try {
            await navigator.clipboard.writeText(window.location.href);
            showToast('Workspace link copied to clipboard.', 'success');
        } catch {
            showToast('Could not copy the link.', 'error');
        }
    };

    const panelBtn = (active: boolean | undefined, onClick: (() => void) | undefined, label: string, icon: React.ReactNode) => (
        <button onClick={onClick} title={label} aria-label={label} aria-pressed={!!active}
            className={`rounded-md p-2 transition ${active ? 'bg-white/10 text-white' : 'text-slate-500 hover:bg-white/5 hover:text-slate-200'}`}>
            {icon}
        </button>
    );

    return (
        <div className="flex h-14 shrink-0 items-center gap-2 border-b border-[#1f2937] bg-[#0d1219] px-3">
            <CitrusMark size={28} />
            <span className="h-7 w-px bg-[#1f2937]" />
            <button onClick={() => navigate('/dashboard')} title="Back to dashboard" aria-label="Back to dashboard"
                className="rounded-md p-2 text-slate-400 transition hover:bg-white/5 hover:text-white">
                <ArrowLeft size={18} />
            </button>
            <span className="flex min-w-0 items-center gap-2 text-[14.5px] font-semibold text-white">
                <span className="max-w-[180px] truncate">{projectName}</span>
                <Pencil size={13} className="shrink-0 text-slate-500" />
            </span>
            <span className="ml-2 hidden items-center gap-1.5 text-[12.5px] text-slate-500 md:inline-flex">
                <CloudCheck size={15} className={dirty ? 'text-amber-400' : 'text-lime-500'} />
                {activeFileName ? (dirty ? `${activeFileName} unsaved` : `${activeFileName} saved`) : 'Workspace ready'}
            </span>

            <div className={`mx-auto flex items-center overflow-hidden rounded-lg border ${runState === 'running' ? 'border-red-900 bg-[#240f0f]' : 'border-lime-900 bg-[#16240f]'}`}>
                <button onClick={onRun}
                    className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-[13.5px] font-semibold transition ${runState === 'running' ? 'text-red-400 hover:bg-red-400/10' : 'text-lime-400 hover:bg-lime-400/10'}`}
                    title={runState === 'running' ? 'Stop the running project' : runState === 'installing' ? 'Installing dependencies…' : 'Run your project and open the preview'}>
                    <span className={`h-1.5 w-1.5 rounded-full ${runState === 'running' ? 'bg-lime-400' : runState === 'installing' ? 'animate-pulse bg-amber-400' : runState === 'error' ? 'bg-red-400' : 'bg-slate-600'}`} />
                    {runState === 'installing'
                        ? <><Loader2 size={14} className="animate-spin" /> Installing…</>
                        : runState === 'running'
                            ? <><Square size={13} fill="currentColor" /> Stop</>
                            : <><Play size={14} fill="currentColor" /> Run</>}
                </button>
                <span className={`h-5 w-px ${runState === 'running' ? 'bg-red-900' : 'bg-lime-900'}`} />
                <button className={`px-2 py-1.5 transition ${runState === 'running' ? 'text-red-500 hover:bg-red-400/10' : 'text-lime-500 hover:bg-lime-400/10'}`} aria-label="Run configuration" title="Run configuration">
                    <ChevronDown size={14} />
                </button>
            </div>

            <div className="hidden items-center gap-0.5 rounded-lg border border-[#1f2937] px-1 py-0.5 xl:flex">
                {panelBtn(explorerOpen, onToggleExplorer, 'Toggle explorer', <PanelLeft size={16} />)}
                {panelBtn(terminalOpen, onToggleTerminal, 'Toggle terminal', <PanelBottom size={16} />)}
                {panelBtn(rightPanelOpen, onToggleRightPanel, 'Toggle preview panel', <PanelRight size={16} />)}
            </div>
            <button onClick={() => setIsAddModulesModalOpen(true)} title="Add modules"
                className="btn-secondary !px-3 !py-2 text-[13px] max-md:hidden">
                <Blocks size={15} /> Modules
            </button>
            <button onClick={handleDownloadZip} title="Download project as ZIP"
                className="btn-secondary !px-3 !py-2 text-[13px] max-lg:hidden">
                <Download size={15} /> ZIP
            </button>
            <button onClick={handleShare} className="btn-primary !px-4 !py-2 text-[13.5px]">
                <Share2 size={15} /> Share
            </button>
            <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#3a2410] text-[12px] font-bold text-[#fdba74]" title={username}>
                {username.slice(0, 1).toUpperCase()}
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0d1219] bg-lime-400" />
            </span>

            <AddModulesModal
                isOpen={isAddModulesModalOpen}
                onClose={() => setIsAddModulesModalOpen(false)}
                framework={currentFramework}
                projectName={projectName}
            />
        </div>
    );
};

export default TopBar;
