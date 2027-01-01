import { API_BASE_URL, authFetch } from '../services/api';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import CreateProjectModal from '../components/CreateProjectModal/CreateProjectModal';
import PremiumOverlay from '../components/PremiumOverlay/PremiumOverlay';
import AuthModal from '../components/AuthModal/AuthModal';
import { Brand, GithubIcon } from '../components/Brand/Brand';
import heroValley from '../assets/hero-valley.png';
import { DodoPayments } from "dodopayments-checkout";
import { frameworks, Framework } from '../types/config';
import {
    ArrowRight, ArrowUpRight, Blocks, Check, FolderGit2, Layers, LayoutGrid,
    Play, Search, Settings, Sparkles, TerminalSquare, Zap,
} from 'lucide-react';

const frameworkBadge: Record<string, { label: string; color: string }> = {
    python: { label: 'Py', color: '#facc15' },
    html: { label: '5', color: '#f97316' },
    node: { label: 'JS', color: '#84cc16' },
    cpp: { label: 'C++', color: '#38bdf8' },
    java: { label: 'Ja', color: '#fb7185' },
    c: { label: 'C', color: '#94a3b8' },
};

const IdeShowcase: React.FC = () => (
    <div className="relative mx-auto mt-10 w-full max-w-[1120px] overflow-hidden rounded-xl border border-[#2a3648] bg-[#0d1219] text-left shadow-[0_32px_90px_rgba(0,0,0,0.55),0_0_80px_rgba(249,115,22,0.12)]">
        <div className="flex h-11 items-center gap-3 border-b border-[#1f2937] bg-[#111827] px-3 text-[13px]">
            <span className="font-semibold text-slate-200">tideboard</span>
            <span className="hidden text-slate-500 sm:inline">App.tsx saved</span>
            <span className="mx-auto inline-flex items-center gap-1.5 rounded-md bg-[#1a2e12] px-3 py-1 font-semibold text-lime-400">
                <Play size={13} fill="currentColor" /> Run
            </span>
            <span className="rounded-md bg-[#f97316] px-3 py-1 font-semibold text-[#1a0e02]">Share</span>
        </div>
        <div className="grid grid-cols-[44px_1fr] md:grid-cols-[44px_190px_1fr_240px]">
            <div className="flex flex-col items-center gap-4 border-r border-[#1f2937] py-3 text-slate-500">
                <LayoutGrid size={18} className="text-[#fb923c]" /><Search size={18} /><FolderGit2 size={18} /><Blocks size={18} /><Sparkles size={18} />
                <Settings size={18} className="mt-auto" />
            </div>
            <div className="hidden border-r border-[#1f2937] p-3 text-[12.5px] leading-6 text-slate-400 md:block">
                <p className="mb-1 text-[11px] font-semibold tracking-wider text-slate-500">EXPLORER</p>
                <p className="font-semibold text-slate-300">TIDEBOARD</p>
                <p className="pl-3">node_modules</p><p className="pl-3">public</p><p className="pl-3">src</p>
                <p className="pl-6">components</p><p className="pl-9">TideChart.tsx</p><p className="pl-6">data</p>
                <p className="-mx-3 bg-[#3a2410] px-6 text-[#fdba74]">App.tsx</p>
                <p className="pl-6">index.css</p><p className="pl-6">main.tsx</p>
                <p className="pl-3">package.json</p><p className="pl-3">README.md</p>
            </div>
            <div className="min-w-0">
                <div className="flex gap-1 overflow-hidden border-b border-[#1f2937] bg-[#0d1219] px-2 pt-1.5 text-[12.5px]">
                    <span className="rounded-t-md border border-b-0 border-[#1f2937] bg-[#111827] px-3 py-1.5 text-slate-100">App.tsx</span>
                    <span className="hidden px-3 py-1.5 text-slate-500 sm:block">TideChart.tsx</span>
                    <span className="hidden px-3 py-1.5 text-slate-500 lg:block">index.css</span>
                    <span className="hidden px-3 py-1.5 text-slate-500 lg:block">package.json</span>
                </div>
                <pre className="overflow-hidden p-4 font-mono text-[12px] leading-6 text-slate-300">{`import { useState } from 'react'
import { TideChart } from './components/TideChart'
import { forecast } from './data/forecast'

export default function App() {
  const [unit, setUnit] = useState<'m' | 'ft'>('m')
  const location = 'Ocean Beach, San Francisco'

  return (
    <main className="tideboard">
      <h1>Today's tides</h1>
      <TideChart data={forecast} unit={unit} />
    </main>
  )
}`}</pre>
                <div className="border-t border-[#1f2937] bg-[#0a0e13] p-4 font-mono text-[12px] leading-6">
                    <p><span className="text-lime-400">maya@citru</span> <span className="text-slate-400">~/tideboard (main) $</span> npm run dev</p>
                    <p className="text-slate-500">&gt; vite --host 0.0.0.0</p>
                    <p><span className="font-semibold text-lime-400">VITE v6.1.0</span> <span className="text-slate-400">ready in 248 ms</span></p>
                    <p className="text-slate-400">➜ Local: <span className="text-sky-400">http://localhost:5173/</span></p>
                </div>
            </div>
            <div className="hidden border-l border-[#1f2937] md:block">
                <div className="flex gap-4 border-b border-[#1f2937] px-3 py-2 text-[12.5px]">
                    <span className="font-semibold text-[#fb923c]">Preview</span><span className="text-slate-500">AI</span>
                </div>
                <div className="p-3">
                    <p className="rounded-md border border-[#1f2937] bg-[#0b0f14] px-2.5 py-1.5 font-mono text-[11.5px] text-slate-400">localhost:5173</p>
                    <div className="mt-3 overflow-hidden rounded-lg border border-[#1f2937] bg-[#0e2233] p-3">
                        <p className="text-[12px] font-semibold text-teal-200">tideboard <span className="float-right text-lime-400">● LIVE</span></p>
                        <p className="mt-6 text-[11px] text-slate-400">Ocean Beach, San Francisco</p>
                        <p className="text-lg font-bold text-white">Today's tides</p>
                        <svg viewBox="0 0 200 60" className="mt-2 w-full"><path d="M0 48 Q50 8 100 22 T200 40" fill="none" stroke="#2dd4bf" strokeWidth="2.5" /></svg>
                        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-slate-400">
                            <div className="rounded-md bg-[#122c40] p-2">High tide<p className="text-base font-bold text-white">1.8 m</p>12:00 PM</div>
                            <div className="rounded-md bg-[#122c40] p-2">Low tide<p className="text-base font-bold text-white">0.7 m</p>6:00 PM</div>
                        </div>
                    </div>
                    <p className="mt-3 text-[11.5px] text-slate-500">● Port 5173 forwarded</p>
                </div>
            </div>
        </div>
        <div className="flex h-6 items-center gap-4 bg-[#2a1a08] px-3 font-mono text-[11px] text-[#fdba74]">
            <span>main</span><span className="ml-auto hidden sm:inline">Ln 17, Col 48</span>
            <span className="hidden sm:inline">UTF-8</span><span className="text-lime-400">● Terminal connected</span>
        </div>
    </div>
);

const Home: React.FC = () => {
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isPremiumOverlayOpen, setIsPremiumOverlayOpen] = useState(false);
    const [selectedFramework, setSelectedFramework] = useState<Framework | null>(null);
    const [isAuthOpen, setIsAuthOpen] = useState(false);
    const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
    const [projects, setProjects] = useState<any[]>([]);
    const [isLoggedIn, setIsLoggedIn] = useState(false);
    const [paymentMessage, setPaymentMessage] = useState('');
    const navigate = useNavigate();

    useEffect(() => {
        setIsLoggedIn(!!localStorage.getItem('token'));
        const userId = localStorage.getItem('userId');
        if (userId) {
            authFetch(`${API_BASE_URL}/projects?userId=${userId}`)
                .then((r) => (r.ok ? r.json() : []))
                .then((data) => setProjects(Array.isArray(data) ? data : []))
                .catch(() => setProjects([]));
        }
        const queryParams = new URLSearchParams(window.location.search);
        if (queryParams.has('session_id') || queryParams.has('payment_id')) {
            // Returning from Dodo checkout. Premium is granted only by the
            // verified Dodo webhook on the backend — never here. Just
            // refetch the account and show the real status.
            (async () => {
                try {
                    const response = await authFetch(`${API_BASE_URL}/users/me`);
                    if (response.ok) {
                        const data = await response.json();
                        const premium = !!data.user?.isPremium;
                        localStorage.setItem('isPremium', String(premium));
                        setPaymentMessage(premium
                            ? 'Payment confirmed — Premium is active on your account.'
                            : 'Payment received. Premium activates once Dodo confirms it (usually a few seconds); refresh if it does not appear.');
                    }
                } catch (e) {
                    console.error('Failed to refresh account after payment', e);
                }
                window.history.replaceState({}, document.title, "/");
            })();
        }
    }, [isAuthOpen]);

    const openAuth = (mode: 'login' | 'signup') => { setAuthMode(mode); setIsAuthOpen(true); };

    const handleFrameworkClick = (framework: Framework) => {
        if (framework.isPremium && localStorage.getItem('isPremium') !== 'true') {
            setIsPremiumOverlayOpen(true);
            return;
        }
        setSelectedFramework(framework);
        setIsModalOpen(true);
    };

    const handleSubscriptionClick = async () => {
        try {
            const response = await authFetch(`${API_BASE_URL}/dodo/checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                // No billing address here: Dodo collects it at checkout,
                // and the backend attaches customer + userId metadata.
                body: JSON.stringify({
                    product_cart: [{ product_id: import.meta.env.VITE_DODO_PRODUCT_ID, quantity: 1 }],
                }),
            });
            if (response.ok) {
                const data = await response.json();
                if (data.checkout_url) {
                    DodoPayments.Initialize({
                        mode: import.meta.env.MODE === "development" ? "test" : "live",
                        displayType: "overlay",
                        onEvent: (event: any) => console.log("Checkout event:", event),
                    });
                    DodoPayments.Checkout.open({ checkoutUrl: data.checkout_url });
                }
            } else {
                console.error("Error from checkout endpoint:", await response.text());
            }
        } catch (error) {
            console.error("Failed to start checkout", error);
        }
    };

    const startBuilding = () => {
        if (isLoggedIn) navigate('/dashboard');
        else openAuth('signup');
    };

    const features = [
        { icon: TerminalSquare, title: 'Integrated Terminal', text: 'Run builds, start servers, and manage dependencies in a real shell.' },
        { icon: Zap, title: 'Instant Projects', text: 'Open a ready-to-run workspace without managing local dependencies.' },
        { icon: Blocks, title: 'Module Generator', text: 'Scaffold auth, API routes, payments, or file uploads without writing boilerplate.' },
        { icon: GithubIcon, title: 'GitHub Login', text: 'Sign in with GitHub and keep your work tied to one developer identity.' },
        { icon: Layers, title: 'Templates', text: 'Start from Node, Python, HTML/CSS/JS, or a blank workspace you can make your own.' },
        { icon: Sparkles, title: 'AI Assistant', text: "Ask for explanations or help with the file you're already editing.", badge: 'Coming soon' },
    ];

    return (
        <div className="min-h-screen overflow-x-hidden bg-[#0b0f14] text-slate-100">
            <header className="sticky top-0 z-40 border-b border-[#1f2937] bg-[#0b0f14]/90 backdrop-blur">
                <div className="mx-auto flex h-20 max-w-[1216px] items-center justify-between gap-4 px-5 lg:px-0">
                    <Brand />
                    <nav className="hidden items-center gap-8 text-[14.5px] text-slate-300 md:flex">
                        <a href="#features" className="hover:text-white">Features</a>
                        <a href="#templates" className="hover:text-white">Templates</a>
                        <a href="#pricing" className="hover:text-white">Pricing</a>
                        <a href="https://github.com/mohitshekhawat123/CitruSaaS" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-white">
                            <GithubIcon size={17} /> GitHub <ArrowUpRight size={13} />
                        </a>
                    </nav>
                    <div className="flex items-center gap-2">
                        {isLoggedIn ? (
                            <button className="btn-primary" onClick={() => navigate('/dashboard')}>Open Dashboard <ArrowRight size={16} /></button>
                        ) : (
                            <>
                                <button className="btn-ghost whitespace-nowrap max-sm:hidden" onClick={() => openAuth('login')}>Sign in</button>
                                <button className="btn-primary" onClick={startBuilding}>Start Building <ArrowRight size={16} /></button>
                            </>
                        )}
                    </div>
                </div>
            </header>

            {paymentMessage && (
                <div className="mx-auto mt-6 max-w-[1216px] px-5 lg:px-0">
                    <p className="rounded-lg border border-lime-900 bg-[#16240f] px-4 py-3 text-[14px] text-lime-300">{paymentMessage}</p>
                </div>
            )}
            <section className="relative">
                <img src={heroValley} alt="" aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[636px] w-full object-cover object-bottom opacity-90 [mask-image:linear-gradient(to_bottom,black_55%,transparent)]" />
                <div className="relative mx-auto max-w-[1216px] px-5 pt-20 text-center lg:px-0">
                    <p className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> Cloud development workspace
                    </p>
                    <h1 className="mx-auto mt-5 max-w-3xl text-[42px] font-extrabold leading-[1.08] tracking-tight text-white sm:text-[64px]">
                        Code. Run. Ship.<br />All in your <span className="text-[#f97316]">browser.</span>
                    </h1>
                    <p className="mx-auto mt-5 max-w-xl text-[16.5px] text-slate-300">
                        Spin up a project, edit code, and run it in a real terminal. No installations or setup.
                    </p>
                    <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                        <button className="btn-primary px-6 py-3 text-[15px]" onClick={startBuilding}>Start Building <ArrowRight size={17} /></button>
                        <a href="#templates" className="btn-secondary px-6 py-3 text-[15px]"><Layers size={16} /> Browse templates</a>
                    </div>
                    {isLoggedIn && projects.length > 0 && (
                        <p className="mt-5 text-sm text-slate-400">
                            Welcome back — you have {projects.length} project{projects.length === 1 ? '' : 's'} waiting.{' '}
                            <button className="font-semibold text-[#fb923c] hover:underline" onClick={() => navigate('/dashboard')}>Open your dashboard</button>
                        </p>
                    )}
                    <IdeShowcase />
                </div>
            </section>

            <section id="features" className="mx-auto max-w-[1216px] px-5 py-24 lg:px-0">
                <p className="font-mono text-[12px] font-semibold tracking-[0.18em] text-[#fb923c]">01 / TOOLKIT</p>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <h2 className="text-[34px] font-bold tracking-tight text-white sm:text-[40px]">A full toolkit, one browser tab.</h2>
                    <p className="max-w-sm text-[15px] text-slate-400">From your first commit to a running app, everything stays in the workspace.</p>
                </div>
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {features.map((f) => (
                        <article key={f.title} className="rounded-xl border border-[#1f2937] bg-[#0e141d] p-6 transition hover:border-[#334155]">
                            <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#1f2937] bg-[#161e2a] text-[#fb923c]">
                                <f.icon size={20} />
                            </span>
                            <h3 className="mt-5 flex items-center gap-2.5 text-[17px] font-semibold text-white">
                                {f.title}
                                {f.badge && <span className="rounded bg-[#3a2410] px-2 py-0.5 text-[11px] font-semibold text-[#fdba74]">{f.badge}</span>}
                            </h3>
                            <p className="mt-2 text-[14px] leading-relaxed text-slate-400">{f.text}</p>
                        </article>
                    ))}
                </div>
            </section>

            <section id="templates" className="border-y border-[#1f2937] bg-[#0d1219]">
                <div className="mx-auto max-w-[1216px] px-5 py-24 lg:px-0">
                    <p className="font-mono text-[12px] font-semibold tracking-[0.18em] text-[#fb923c]">02 / TEMPLATES</p>
                    <h2 className="mt-3 text-[34px] font-bold tracking-tight text-white sm:text-[40px]">Start from a framework.</h2>
                    <p className="mt-3 max-w-xl text-[15px] text-slate-400">Pick a stack and CitruSaaS scaffolds the workspace for you — files, modules and terminal included.</p>
                    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {frameworks.map((fw) => {
                            const b = frameworkBadge[fw.id] || frameworkBadge.node;
                            return (
                                <button key={fw.id} onClick={() => handleFrameworkClick(fw)}
                                    className="group rounded-xl border border-[#1f2937] bg-[#111827] p-6 text-left transition hover:border-[#f97316]/60">
                                    <span className="flex items-center justify-between">
                                        <span className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#161e2a] font-mono text-[15px] font-bold" style={{ color: b.color }}>{b.label}</span>
                                        {fw.isPremium
                                            ? <span className="rounded bg-[#3a2c08] px-2 py-0.5 text-[11px] font-bold tracking-wide text-amber-400">PREMIUM</span>
                                            : <span className="rounded bg-[#1a2e12] px-2 py-0.5 text-[11px] font-bold tracking-wide text-lime-400">FREE</span>}
                                    </span>
                                    <span className="mt-5 block text-[17px] font-semibold text-white">{fw.name}</span>
                                    <span className="mt-2 line-clamp-2 block text-[14px] leading-relaxed text-slate-400">{fw.description}</span>
                                    <span className="mt-5 inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#fb923c]">
                                        Use template <ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section id="pricing" className="mx-auto max-w-[1216px] px-5 py-24 lg:px-0">
                <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
                    <div>
                        <p className="font-mono text-[12px] font-semibold tracking-[0.18em] text-[#fb923c]">03 / PRICING</p>
                        <h2 className="mt-3 text-[36px] font-bold leading-tight tracking-tight text-white">
                            <span className="text-[#f97316]">Start free.</span><br />Upgrade when<br />you need more.
                        </h2>
                        <p className="mt-4 max-w-sm text-[15px] text-slate-400">Both plans include the browser IDE, integrated terminal, and starter templates.</p>
                        <p className="mt-6 inline-flex items-center gap-2 text-[13.5px] text-slate-400">
                            <Check size={15} className="text-lime-400" /> No credit card required for the Free plan.
                        </p>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <article className="rounded-xl border border-[#1f2937] bg-[#0e141d] p-7">
                            <h3 className="text-lg font-semibold text-white">Free</h3>
                            <p className="mt-1 text-[13.5px] text-slate-400">For side projects and learning.</p>
                            <p className="mt-6 text-[40px] font-extrabold text-white">$0 <span className="text-[14px] font-normal text-slate-500">/ month</span></p>
                            <ul className="mt-6 space-y-3 text-[14px] text-slate-300">
                                {['3 active projects', 'Integrated terminal and live preview', 'Starter templates', 'Public projects'].map((x) => (
                                    <li key={x} className="flex gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-lime-400" />{x}</li>
                                ))}
                            </ul>
                            <button className="btn-secondary mt-8 w-full" onClick={startBuilding}>Get started</button>
                        </article>
                        <article className="rounded-xl border border-[#f97316]/70 bg-[#171208] p-7 shadow-[0_0_60px_rgba(249,115,22,0.12)]">
                            <h3 className="flex items-center justify-between text-lg font-semibold text-white">
                                Pro <span className="rounded bg-[#3a2410] px-2 py-0.5 text-[11px] font-semibold text-[#fdba74]">Recommended</span>
                            </h3>
                            <p className="mt-1 text-[13.5px] text-slate-400">For projects that need more room.</p>
                            <p className="mt-6 text-[40px] font-extrabold text-white">$12 <span className="text-[14px] font-normal text-slate-500">/ month</span></p>
                            <ul className="mt-6 space-y-3 text-[14px] text-slate-200">
                                {['Unlimited projects, public or private', 'More CPU and memory per workspace', 'Module generator', 'Priority support'].map((x) => (
                                    <li key={x} className="flex gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-[#fb923c]" />{x}</li>
                                ))}
                            </ul>
                            <button className="btn-primary mt-8 w-full" onClick={handleSubscriptionClick}>Choose Pro <ArrowRight size={16} /></button>
                        </article>
                    </div>
                </div>
            </section>

            <footer className="border-t border-[#1f2937]">
                <div className="mx-auto flex max-w-[1216px] flex-wrap items-center gap-6 px-5 py-10 text-[13.5px] text-slate-400 lg:px-0">
                    <Brand size={28} textSize={17} />
                    <nav className="ml-auto flex flex-wrap items-center gap-6">
                        <a href="#features" className="hover:text-white">Features</a>
                        <a href="#templates" className="hover:text-white">Templates</a>
                        <a href="#pricing" className="hover:text-white">Pricing</a>
                        <a href="https://github.com/mohitshekhawat123/CitruSaaS" target="_blank" rel="noreferrer" className="hover:text-white">GitHub</a>
                        <span className="hover:text-white">Privacy</span>
                        <span className="hover:text-white">Terms</span>
                    </nav>
                </div>
                <div className="mx-auto flex max-w-[1216px] flex-wrap items-center justify-between gap-3 px-5 pb-10 text-[12.5px] text-slate-500 lg:px-0">
                    <span>© 2027 CitruSaaS</span>
                    <span className="inline-flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-lime-400" /> All systems operational</span>
                </div>
            </footer>

            <PremiumOverlay isOpen={isPremiumOverlayOpen} onClose={() => setIsPremiumOverlayOpen(false)} onSubscribe={handleSubscriptionClick} />
            <CreateProjectModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} framework={selectedFramework} />
            <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} initialMode={authMode} />
        </div>
    );
};

export default Home;
