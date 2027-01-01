import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { API_BASE_URL, authFetch } from '../../services/api';
import { Brand } from '../Brand/Brand';
import { ArrowUpRight, Folder, Layers, LayoutGrid, LogOut, Settings, Zap } from 'lucide-react';

const Sidebar: React.FC = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const [projects, setProjects] = useState<any[]>([]);
    const username = localStorage.getItem('username') || 'Your workspace';
    const isPremium = localStorage.getItem('isPremium') === 'true';

    useEffect(() => {
        const userId = localStorage.getItem('userId');
        if (!userId) return;
        authFetch(`${API_BASE_URL}/projects?userId=${userId}`)
            .then((r) => (r.ok ? r.json() : []))
            .then((data) => setProjects(Array.isArray(data) ? data : []))
            .catch(() => setProjects([]));
    }, []);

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

    const logout = () => {
        ['token', 'userId', 'currentProjectId', 'isPremium', 'username'].forEach((k) => localStorage.removeItem(k));
        navigate('/');
    };

    const item = (to: string, icon: React.ReactNode, label: string, badge?: number, forceActive?: boolean) => {
        const active = forceActive !== undefined ? forceActive : location.pathname === to;
        return (
            <Link to={to} className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14.5px] font-medium transition ${active ? 'bg-[#3a2410] text-[#fdba74]' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
                {icon}<span className="flex-1">{label}</span>
                {badge !== undefined && <span className="rounded-md bg-[#161e2a] px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-400">{badge}</span>}
            </Link>
        );
    };

    return (
        <aside className="flex w-[240px] shrink-0 flex-col border-r border-[#1f2937] bg-[#0d1219] px-3.5 py-5 max-lg:hidden">
            <div className="px-2"><Brand /></div>
            <p className="mt-9 px-3 text-[11px] font-semibold tracking-[0.14em] text-slate-500">WORKSPACE</p>
            <nav className="mt-2.5 space-y-1">
                {item('/dashboard', <LayoutGrid size={18} />, 'Dashboard')}
                {item('/dashboard', <Folder size={18} />, 'My Projects', projects.length, false)}
                {item('/#templates', <Layers size={18} />, 'Templates')}
                {item('/profile', <Settings size={18} />, 'Settings')}
            </nav>

            {projects.length > 0 && (
                <>
                    <div className="mx-2 mt-7 border-t border-[#1f2937] pt-5">
                        <p className="px-1 text-[11px] font-semibold tracking-[0.14em] text-slate-500">RECENT</p>
                    </div>
                    <div className="mt-2 space-y-0.5">
                        {projects.slice(0, 3).map((p) => (
                            <button key={p.id} onClick={() => openProject(p.id)}
                                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[14px] text-slate-300 transition hover:bg-white/5 hover:text-white">
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f97316]" />
                                <span className="flex-1 truncate">{p.name}</span>
                            </button>
                        ))}
                    </div>
                </>
            )}

            <div className="mt-auto">
                <div className="rounded-xl border border-[#1f2937] bg-[#111827] p-4">
                    <p className="flex items-center gap-2 text-[14px] font-semibold text-white">
                        <Zap size={15} className="text-[#fb923c]" /> {isPremium ? 'Pro plan' : 'Free plan'}
                    </p>
                    {!isPremium && (
                        <>
                            <div className="mt-3.5 flex gap-1.5">
                                {[0, 1, 2].map((i) => (
                                    <span key={i} className={`h-1.5 flex-1 rounded-full ${i < Math.min(projects.length, 3) ? 'bg-[#f97316]' : 'bg-[#263449]'}`} />
                                ))}
                            </div>
                            <p className="mt-2.5 text-[12.5px] text-slate-400">{Math.min(projects.length, 3)} of 3 active project slots</p>
                            <Link to="/#pricing" className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-[#fb923c] hover:underline">
                                View plans <ArrowUpRight size={13} />
                            </Link>
                        </>
                    )}
                    {isPremium && <p className="mt-2 text-[12.5px] text-slate-400">Unlimited projects and premium frameworks.</p>}
                </div>
                <div className="mt-4 flex items-center gap-3 border-t border-[#1f2937] px-2 pt-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#3a2410] text-[13px] font-bold text-[#fdba74]">
                        {username.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold text-white">{username}</span>
                        <span className="block text-[12px] text-slate-500">Personal workspace</span>
                    </span>
                    <button onClick={logout} title="Log out" aria-label="Log out" className="text-slate-500 transition hover:text-white">
                        <LogOut size={17} />
                    </button>
                </div>
            </div>
        </aside>
    );
};

export default Sidebar;
