import { API_BASE_URL, authFetch } from '../services/api';
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar/Sidebar';
import CreateProjectModal from '../components/CreateProjectModal/CreateProjectModal';
import { Brand } from '../components/Brand/Brand';
import { frameworks, Framework } from '../types/config';
import { useToast } from '../contexts/ToastContext';
import {
    ArrowRight, ArrowUpDown, Bell, ChevronRight, Clock, Globe, LayoutGrid, List,
    Lock, MoreHorizontal, PanelLeft, Plus, Search, Trash2, FolderOpen,
} from 'lucide-react';

const stackBadge = (framework?: string) => {
    const f = (framework || '').toLowerCase();
    if (f.includes('python')) return { label: 'Python', color: '#facc15', mark: 'Py' };
    if (f.includes('html')) return { label: 'HTML/CSS/JS', color: '#f97316', mark: '5' };
    if (f.includes('node')) return { label: 'Node + Express', color: '#84cc16', mark: 'JS' };
    if (f.includes('c++')) return { label: 'C++', color: '#38bdf8', mark: 'C++' };
    if (f.includes('java')) return { label: 'Java', color: '#fb7185', mark: 'Ja' };
    return { label: framework || 'Workspace', color: '#fb923c', mark: '</>' };
};

const previewGradient = (name: string) => {
    const palettes = [
        'linear-gradient(135deg,#7c2d12,#f97316 55%,#0e7490)',
        'linear-gradient(135deg,#052e16,#14532d 55%,#84cc16)',
        'linear-gradient(135deg,#2e1065,#6d28d9 55%,#db2777)',
        'linear-gradient(135deg,#082f49,#0369a1 55%,#2dd4bf)',
        'linear-gradient(135deg,#3b0764,#7e22ce 55%,#f59e0b)',
        'linear-gradient(135deg,#111827,#164e63 55%,#22d3ee)',
    ];
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % palettes.length;
    return palettes[h];
};

const relativeTime = (iso?: string) => {
    if (!iso) return '';
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return mins <= 1 ? 'just now' : `${mins} minutes ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days} days ago`;
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
};

const Dashboard: React.FC = () => {
    const [projects, setProjects] = useState<any[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [view, setView] = useState<'grid' | 'list'>('grid');
    const [menuFor, setMenuFor] = useState<string | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [createFramework, setCreateFramework] = useState<Framework | null>(null);
    const navigate = useNavigate();
    const { showToast } = useToast();
    const username = localStorage.getItem('username');

    const fetchProjects = async () => {
        try {
            const userId = localStorage.getItem('userId');
            if (!userId) { setProjects([]); setIsLoading(false); return; }
            const response = await authFetch(`${API_BASE_URL}/projects?userId=${userId}`);
            if (response.ok) {
                const data = await response.json();
                setProjects(Array.isArray(data) ? data : []);
            }
        } catch (error) {
            console.error('Failed to fetch projects', error);
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => { fetchProjects(); }, []);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                document.getElementById('project-search')?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const visible = useMemo(() => {
        const q = search.trim().toLowerCase();
        const filtered = q ? projects.filter((p) => p.name?.toLowerCase().includes(q)) : projects;
        return [...filtered].sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    }, [projects, search]);

    const openProject = async (projectId: string) => {
        try {
            const response = await authFetch(`${API_BASE_URL}/files/load`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ projectId }),
            });
            if (response.ok) {
                localStorage.setItem('currentProjectId', projectId);
                navigate('/builder');
            }
        } catch (error) {
            console.error('Failed to load project', error);
        }
    };

    const deleteProject = async (project: any) => {
        setMenuFor(null);
        if (!window.confirm(`Delete "${project.name}"? This cannot be undone.`)) return;
        try {
            const response = await authFetch(`${API_BASE_URL}/projects/${project.id}`, { method: 'DELETE' });
            if (response.ok) {
                setProjects((prev) => prev.filter((p) => p.id !== project.id));
                showToast(`Project "${project.name}" deleted.`, 'success');
            } else {
                showToast('Could not delete the project.', 'error');
            }
        } catch {
            showToast('Could not delete the project.', 'error');
        }
    };

    const openCreate = (fw: Framework | null) => { setCreateFramework(fw); setCreateOpen(true); };

    const projectCard = (project: any) => {
        const badge = stackBadge(project.framework);
        return (
            <article key={project.id} onClick={() => openProject(project.id)}
                className={`group cursor-pointer overflow-hidden rounded-xl border border-[#1f2937] bg-[#0e141d] transition hover:border-[#334155] ${view === 'list' ? 'flex' : ''}`}>
                <div className={`dot-grid relative shrink-0 ${view === 'list' ? 'w-44 max-sm:hidden' : 'h-[150px]'}`}
                    style={{ backgroundImage: `radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px), ${previewGradient(project.name || '')}`, backgroundSize: '18px 18px, cover' }}>
                    <span className="absolute bottom-3 left-3 rounded-md bg-black/45 px-2 py-1 font-mono text-[11px] font-semibold text-white/90">
                        {badge.mark} · {project.name}
                    </span>
                </div>
                <div className="min-w-0 flex-1 p-5">
                    <div className="flex items-start justify-between gap-2">
                        <h3 className="flex min-w-0 items-center gap-2 truncate text-[16.5px] font-semibold text-white">
                            <span className="truncate">{project.name}</span>
                            {project.privacy === 'private'
                                ? <Lock size={13} className="shrink-0 text-slate-500" />
                                : <Globe size={13} className="shrink-0 text-slate-500" />}
                        </h3>
                        <span className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                            <button aria-label={`Actions for ${project.name}`} onClick={() => setMenuFor(menuFor === project.id ? null : project.id)}
                                className="rounded-md p-1 text-slate-500 transition hover:bg-white/5 hover:text-white">
                                <MoreHorizontal size={18} />
                            </button>
                            {menuFor === project.id && (
                                <span className="absolute right-0 top-8 z-20 block w-44 rounded-lg border border-[#263449] bg-[#161e2a] p-1.5 shadow-xl">
                                    <button onClick={() => openProject(project.id)} className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13.5px] text-slate-200 hover:bg-white/5">
                                        <FolderOpen size={15} /> Open project
                                    </button>
                                    <button onClick={() => deleteProject(project)} className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13.5px] text-red-400 hover:bg-red-500/10">
                                        <Trash2 size={15} /> Delete
                                    </button>
                                </span>
                            )}
                        </span>
                    </div>
                    <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[13.5px] leading-relaxed text-slate-400">
                        {project.description || `A custom CitruSaaS project built with ${project.framework || 'the builder'}.`}
                    </p>
                    <div className="mt-4 flex items-center justify-between border-t border-[#1f2937] pt-4">
                        <span className="badge"><span className="font-mono font-bold" style={{ color: badge.color }}>{badge.mark}</span>{badge.label}</span>
                        <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-500">
                            <Clock size={13} /> {relativeTime(project.createdAt)}
                        </span>
                    </div>
                </div>
            </article>
        );
    };

    return (
        <div className="flex min-h-screen bg-[#0b0f14] text-slate-100" onClick={() => setMenuFor(null)}>
            <Sidebar />
            <div className="min-w-0 flex-1">
                <header className="flex h-[72px] items-center gap-3 border-b border-[#1f2937] px-5 lg:px-8">
                    <span className="lg:hidden"><Brand size={28} textSize={16} /></span>
                    <span className="hidden items-center gap-2.5 text-[14px] text-slate-400 lg:flex">
                        <PanelLeft size={17} />
                        <span className="h-5 w-px bg-[#1f2937]" />
                        Personal workspace <ChevronRight size={14} className="text-slate-600" />
                        <span className="font-semibold text-white">Dashboard</span>
                    </span>
                    <div className="ml-auto flex items-center gap-3">
                        <label className="relative hidden sm:block">
                            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input id="project-search" value={search} onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search projects…"
                                className="w-[280px] rounded-lg border border-[#1f2937] bg-[#0e141d] py-2.5 pl-9 pr-14 text-[13.5px] text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-[#f97316]" />
                            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[#263449] bg-[#161e2a] px-1.5 py-0.5 font-mono text-[10.5px] text-slate-400">⌘K</kbd>
                        </label>
                        <button aria-label="Notifications" className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-white"><Bell size={18} /></button>
                        <button className="btn-primary" onClick={() => openCreate(null)}><Plus size={16} /> New Project</button>
                    </div>
                </header>

                <main className="mx-auto max-w-[1160px] px-5 py-10 lg:px-8">
                    {isLoading ? (
                        <div className="flex items-center gap-3 py-24 text-slate-400"><span className="loader-spinner" /> Loading your projects…</div>
                    ) : projects.length === 0 ? (
                        <>
                            <h1 className="text-[34px] font-bold tracking-tight text-white">My projects</h1>
                            <p className="mt-2 text-[15px] text-slate-400">This is where your projects will appear.</p>
                            <section className="dot-grid mt-8 rounded-xl border border-[#1f2937] bg-[#0d1219] px-6 py-16 text-center">
                                <div className="mx-auto flex h-20 w-24 items-center justify-center rounded-2xl bg-[#3a2410] font-mono text-2xl font-bold text-[#fb923c]">&lt;/&gt;</div>
                                <h2 className="mt-7 text-[26px] font-bold text-white">No projects yet</h2>
                                <p className="mx-auto mt-2 max-w-md text-[14.5px] text-slate-400">Choose a starter template or begin with an empty workspace.</p>
                                <button className="btn-primary mt-7 px-6 py-3" onClick={() => openCreate(null)}><Plus size={16} /> Create a project</button>
                            </section>
                            <div className="mt-12 flex items-center justify-between">
                                <h2 className="text-[20px] font-semibold text-white">Starter templates</h2>
                                <button className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#fb923c] hover:underline" onClick={() => navigate('/#templates')}>
                                    Browse templates <ArrowRight size={14} />
                                </button>
                            </div>
                            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                                {frameworks.slice(0, 4).map((fw) => {
                                    const badge = stackBadge(fw.name);
                                    return (
                                        <button key={fw.id} onClick={() => openCreate(fw)}
                                            className="flex items-center gap-3.5 rounded-xl border border-[#1f2937] bg-[#0e141d] p-5 text-left transition hover:border-[#f97316]/60">
                                            <span className="font-mono text-lg font-bold" style={{ color: badge.color }}>{badge.mark}</span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[15px] font-semibold text-white">{fw.name}</span>
                                                <span className="block truncate text-[12.5px] text-slate-500">{fw.isPremium ? 'Premium template' : 'Free template'}</span>
                                            </span>
                                            <ArrowRight size={15} className="-rotate-45 text-slate-500" />
                                        </button>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-end justify-between gap-4">
                                <div>
                                    <h1 className="text-[34px] font-bold tracking-tight text-white">
                                        Good to see you{username ? `, ${username}` : ''}.
                                    </h1>
                                    <p className="mt-2 text-[15px] text-slate-400">Open a recent project or start something new.</p>
                                </div>
                                <button className="btn-secondary" onClick={() => navigate('/#templates')}>Browse templates</button>
                            </div>

                            <div className="mt-10 flex flex-wrap items-center gap-3">
                                <h2 className="flex items-center gap-2.5 text-[20px] font-semibold text-white">
                                    My projects
                                    <span className="rounded-md bg-[#161e2a] px-2 py-0.5 text-[12px] font-semibold text-slate-400">{projects.length}</span>
                                </h2>
                                <div className="ml-auto flex flex-wrap items-center gap-2.5">
                                    <span className="inline-flex rounded-lg border border-[#1f2937] bg-[#0e141d] p-1 text-[13px]">
                                        <span className="rounded-md bg-[#263449] px-3 py-1.5 font-semibold text-white">All projects</span>
                                        <span className="px-3 py-1.5 text-slate-500">Active</span>
                                        <span className="px-3 py-1.5 text-slate-500">Archived</span>
                                    </span>
                                    <span className="btn-secondary !py-2 text-[13px]"><ArrowUpDown size={14} /> Last edited</span>
                                    <span className="inline-flex rounded-lg border border-[#1f2937] bg-[#0e141d] p-1">
                                        <button aria-label="Grid view" onClick={() => setView('grid')} className={`rounded-md p-1.5 ${view === 'grid' ? 'bg-[#263449] text-[#fb923c]' : 'text-slate-500'}`}><LayoutGrid size={15} /></button>
                                        <button aria-label="List view" onClick={() => setView('list')} className={`rounded-md p-1.5 ${view === 'list' ? 'bg-[#263449] text-[#fb923c]' : 'text-slate-500'}`}><List size={15} /></button>
                                    </span>
                                </div>
                            </div>

                            {visible.length === 0 ? (
                                <p className="py-16 text-center text-slate-400">No projects match “{search}”.</p>
                            ) : (
                                <div className={view === 'grid' ? 'mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'mt-6 space-y-4'}>
                                    {visible.map(projectCard)}
                                </div>
                            )}
                            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 text-[13px] text-slate-500">
                                <span>Showing {visible.length} project{visible.length === 1 ? '' : 's'}</span>
                                <span>Tip: Press ⌘ K to find a project</span>
                            </div>
                        </>
                    )}
                </main>
            </div>

            <CreateProjectModal isOpen={createOpen} onClose={() => { setCreateOpen(false); fetchProjects(); }} framework={createFramework} />
        </div>
    );
};

export default Dashboard;
