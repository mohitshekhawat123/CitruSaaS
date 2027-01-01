import { API_BASE_URL, authFetch } from '../../services/api';
import React, { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../contexts/ToastContext';
import {
    ChevronDown, ChevronRight, Copy, File, FileCode2, FileJson2, FilePlus2,
    Folder, FolderOpen, FolderPlus, RefreshCw, Trash2,
} from 'lucide-react';

interface FileExplorerProps {
    onFileSelect: (filePath: string) => void;
    projectName?: string;
}

interface FileEntry {
    name: string;
    type: 'file' | 'directory';
    path: string;
}

const fileIcon = (name: string) => {
    if (/\.(ts|tsx)$/.test(name)) return <FileCode2 size={15} className="text-sky-400" />;
    if (/\.(js|jsx)$/.test(name)) return <FileCode2 size={15} className="text-yellow-400" />;
    if (name.endsWith('.json')) return <FileJson2 size={15} className="text-amber-400" />;
    if (name.endsWith('.css')) return <FileCode2 size={15} className="text-blue-400" />;
    if (name.endsWith('.html')) return <FileCode2 size={15} className="text-orange-500" />;
    if (name.endsWith('.md')) return <File size={15} className="text-slate-400" />;
    return <File size={15} className="text-slate-500" />;
};

interface MenuState { x: number; y: number; file: FileEntry; }

const TreeNode: React.FC<{
    file: FileEntry;
    onFileSelect: (path: string) => void;
    onSelect: (file: FileEntry) => void;
    onContextMenu: (e: React.MouseEvent, file: FileEntry) => void;
    selectedPath: string | null;
    level: number;
    refreshTrigger: number;
}> = ({ file, onFileSelect, onSelect, onContextMenu, selectedPath, level, refreshTrigger }) => {
    const [isOpen, setIsOpen] = useState(level === 0 && file.name === 'src');
    const [children, setChildren] = useState<FileEntry[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    const fetchChildren = useCallback(async () => {
        if (file.type !== 'directory') return;
        setIsLoading(true);
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/list?dirPath=${encodeURIComponent(file.path)}&projectId=${projectId}`);
            const data = await response.json();
            if (response.ok) setChildren(data.files);
        } catch (error) {
            console.error('Error fetching files:', error);
        } finally {
            setIsLoading(false);
        }
    }, [file.path, file.type]);

    useEffect(() => { if (isOpen) fetchChildren(); }, [isOpen, refreshTrigger, fetchChildren]);

    const isSelected = selectedPath === file.path;

    const toggleOpen = (e: React.MouseEvent) => {
        e.stopPropagation();
        onSelect(file);
        if (file.type === 'directory') setIsOpen(!isOpen);
        else onFileSelect(file.path);
    };

    return (
        <div>
            <div
                className={`flex cursor-pointer items-center gap-1.5 border-l-2 py-[3px] pr-2 text-[13px] transition ${isSelected ? 'border-[#f97316] bg-[#3a2410] text-[#fdba74]' : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'}`}
                onClick={toggleOpen}
                onContextMenu={(e) => onContextMenu(e, file)}
                style={{ paddingLeft: `${10 + level * 14}px` }}
                title={file.path}
            >
                <span className="flex w-3.5 shrink-0 justify-center text-slate-600">
                    {file.type === 'directory' ? (isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : null}
                </span>
                <span className="shrink-0">
                    {file.type === 'directory'
                        ? (isOpen ? <FolderOpen size={15} className="text-amber-500/80" /> : <Folder size={15} className="text-amber-500/80" />)
                        : fileIcon(file.name)}
                </span>
                <span className="truncate">{file.name}</span>
            </div>
            {isOpen && file.type === 'directory' && (
                <div>
                    {isLoading && children.length === 0 ? (
                        <div className="py-1 text-[12px] text-slate-600" style={{ paddingLeft: `${34 + (level + 1) * 14}px` }}>Loading…</div>
                    ) : children.map((child) => (
                        <TreeNode key={child.path} file={child} onFileSelect={onFileSelect} onSelect={onSelect}
                            onContextMenu={onContextMenu} selectedPath={selectedPath} level={level + 1} refreshTrigger={refreshTrigger} />
                    ))}
                </div>
            )}
        </div>
    );
};

const FileExplorer: React.FC<FileExplorerProps> = ({ onFileSelect, projectName }) => {
    const [width, setWidth] = useState(240);
    const [isResizing, setIsResizing] = useState(false);
    const [files, setFiles] = useState<FileEntry[]>([]);
    const [isCreatingFile, setIsCreatingFile] = useState(false);
    const [isCreatingFolder, setIsCreatingFolder] = useState(false);
    const [newItemName, setNewItemName] = useState('');
    const [selectedItem, setSelectedItem] = useState<FileEntry | null>(null);
    const [refreshCounter, setRefreshCounter] = useState(0);
    const [menu, setMenu] = useState<MenuState | null>(null);
    const { showToast } = useToast();

    const fetchFiles = useCallback(async () => {
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/list?projectId=${projectId}`);
            const data = await response.json();
            if (response.ok) setFiles(data.files);
        } catch (error) {
            console.error('Error fetching files:', error);
        }
    }, []);

    useEffect(() => {
        fetchFiles();
        const handleRefresh = () => { setRefreshCounter((p) => p + 1); fetchFiles(); };
        window.addEventListener('refreshFiles', handleRefresh);
        return () => window.removeEventListener('refreshFiles', handleRefresh);
    }, [fetchFiles]);

    useEffect(() => {
        const resize = (e: MouseEvent) => {
            if (isResizing) setWidth(Math.min(520, Math.max(180, e.clientX - 48)));
        };
        const stop = () => setIsResizing(false);
        window.addEventListener('mousemove', resize);
        window.addEventListener('mouseup', stop);
        return () => { window.removeEventListener('mousemove', resize); window.removeEventListener('mouseup', stop); };
    }, [isResizing]);

    useEffect(() => {
        const close = () => setMenu(null);
        window.addEventListener('click', close);
        return () => window.removeEventListener('click', close);
    }, []);

    const getParentPath = (item: FileEntry | null) => {
        if (!item) return '';
        if (item.type === 'directory') return item.path;
        const parts = item.path.split('/');
        parts.pop();
        return parts.join('/');
    };

    const createItem = async (kind: 'file' | 'folder') => {
        if (!newItemName.trim()) return;
        const parentPath = getParentPath(selectedItem);
        const itemPath = parentPath ? `${parentPath}/${newItemName.trim()}` : newItemName.trim();
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/${kind === 'file' ? 'create' : 'create-folder'}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(kind === 'file' ? { filePath: itemPath, projectId } : { folderPath: itemPath, projectId }),
            });
            if (response.ok) {
                setRefreshCounter((p) => p + 1);
                await fetchFiles();
                setSelectedItem({ name: newItemName.trim(), type: kind === 'file' ? 'file' : 'directory', path: itemPath });
                if (kind === 'file') onFileSelect(itemPath);
            } else {
                const data = await response.json().catch(() => ({}));
                showToast(data.error || `Failed to create ${kind}`, 'error');
            }
        } catch (error) {
            console.error(error);
        }
        setIsCreatingFile(false);
        setIsCreatingFolder(false);
        setNewItemName('');
    };

    const handleDelete = useCallback(async (item: FileEntry | null) => {
        if (!item) return;
        const projectId = localStorage.getItem('currentProjectId');
        try {
            const response = await authFetch(`${API_BASE_URL}/files/delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ itemPath: item.path, projectId }),
            });
            if (response.ok) {
                setRefreshCounter((p) => p + 1);
                fetchFiles();
                showToast(`${item.name} deleted successfully`, 'success');
                setSelectedItem(null);
            } else {
                const data = await response.json().catch(() => ({}));
                showToast(data.error || 'Failed to delete item', 'error');
            }
        } catch (error) {
            console.error(error);
        }
    }, [fetchFiles, showToast]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Delete' && selectedItem && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
                handleDelete(selectedItem);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [selectedItem, handleDelete]);

    const newItemInput = (kind: 'file' | 'folder') => (
        <div className="flex items-center gap-1.5 py-[3px] pl-[26px] pr-2">
            {kind === 'file' ? <File size={15} className="shrink-0 text-slate-500" /> : <Folder size={15} className="shrink-0 text-amber-500/80" />}
            <input
                autoFocus type="text" value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') createItem(kind);
                    if (e.key === 'Escape') { setIsCreatingFile(false); setIsCreatingFolder(false); setNewItemName(''); }
                }}
                onBlur={() => { setIsCreatingFile(false); setIsCreatingFolder(false); }}
                className="w-full min-w-0 rounded border border-[#f97316] bg-[#0b0f14] px-1.5 py-0.5 text-[13px] text-slate-100 outline-none"
                placeholder={kind === 'file' ? 'File name' : 'Folder name'}
                aria-label={kind === 'file' ? 'New file name' : 'New folder name'}
            />
        </div>
    );

    const actionBtn = (label: string, icon: React.ReactNode, onClick: () => void) => (
        <button title={label} aria-label={label} onClick={(e) => { e.stopPropagation(); onClick(); }}
            className="rounded p-1 text-slate-500 transition hover:bg-white/10 hover:text-white">{icon}</button>
    );

    return (
        <div className="relative flex shrink-0 flex-col border-r border-[#1f2937] bg-[#0d1219] max-md:hidden" style={{ width }}>
            <div className="flex h-10 shrink-0 items-center justify-between px-3.5" onClick={() => setSelectedItem(null)}>
                <span className="text-[13px] font-medium text-slate-200">Explorer</span>
                <span className="flex items-center gap-0.5">
                    {actionBtn('New file', <FilePlus2 size={15} />, () => { setIsCreatingFolder(false); setIsCreatingFile(true); })}
                    {actionBtn('New folder', <FolderPlus size={15} />, () => { setIsCreatingFile(false); setIsCreatingFolder(true); })}
                    {actionBtn('Refresh explorer', <RefreshCw size={14} />, () => { setRefreshCounter((p) => p + 1); fetchFiles(); })}
                </span>
            </div>
            <p className="flex shrink-0 items-center gap-1 px-3.5 pb-1.5 text-[11.5px] font-semibold tracking-wide text-slate-400">
                <ChevronDown size={12} /> {(projectName || 'PROJECT').toUpperCase()}
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto pb-3">
                {isCreatingFile && newItemInput('file')}
                {isCreatingFolder && newItemInput('folder')}
                {files.map((file) => (
                    <TreeNode key={file.path} file={file} onFileSelect={onFileSelect} onSelect={setSelectedItem}
                        onContextMenu={(e, f) => { e.preventDefault(); setSelectedItem(f); setMenu({ x: e.clientX, y: e.clientY, file: f }); }}
                        selectedPath={selectedItem?.path || null} level={0} refreshTrigger={refreshCounter} />
                ))}
                {files.length === 0 && !isCreatingFile && !isCreatingFolder && (
                    <p className="px-4 py-6 text-[12.5px] leading-relaxed text-slate-600">No files yet. Create a file to get started.</p>
                )}
            </div>
            <div className="shrink-0 border-t border-[#161e2a] px-3.5 py-2 text-[12px] text-slate-500">
                <p className="flex items-center gap-1 py-1"><ChevronRight size={12} /> Outline</p>
                <p className="flex items-center gap-1 py-1"><ChevronRight size={12} /> Timeline</p>
            </div>
            <div
                className={`absolute right-0 top-0 z-10 h-full w-1 cursor-col-resize ${isResizing ? 'bg-[#f97316]' : 'hover:bg-[#334155]'}`}
                onMouseDown={() => setIsResizing(true)}
                role="separator" aria-orientation="vertical" aria-label="Resize explorer"
            />
            {menu && (
                <div className="fixed z-50 w-52 rounded-lg border border-[#263449] bg-[#161e2a] p-1.5 shadow-2xl"
                    style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 180) }}
                    onClick={(e) => e.stopPropagation()}>
                    {menu.file.type === 'file' && (
                        <button className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-slate-200 hover:bg-white/5"
                            onClick={() => { onFileSelect(menu.file.path); setMenu(null); }}>
                            <FileCode2 size={14} /> Open
                        </button>
                    )}
                    <button className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-slate-200 hover:bg-white/5"
                        onClick={async () => {
                            try { await navigator.clipboard.writeText(menu.file.path); showToast('Path copied.', 'success'); } catch { /* clipboard unavailable */ }
                            setMenu(null);
                        }}>
                        <Copy size={14} /> Copy Path
                    </button>
                    <button className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-red-400 hover:bg-red-500/10"
                        onClick={() => { const f = menu.file; setMenu(null); handleDelete(f); }}>
                        <Trash2 size={14} /> Delete
                    </button>
                </div>
            )}
        </div>
    );
};

export default FileExplorer;
