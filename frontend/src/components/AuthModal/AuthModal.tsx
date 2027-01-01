import React, { useState, useEffect } from 'react';
import { api, API_BASE_URL } from '@/services/api';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { Brand, GithubIcon } from '../Brand/Brand';
import signinStudio from '../../assets/signin-studio.png';

interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    initialMode?: 'login' | 'signup';
    /** Render as a full page (for /login and /signup routes) instead of a modal. */
    page?: boolean;
}

const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, initialMode = 'login', page = false }) => {
    const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    useEffect(() => {
        if (isOpen) {
            setMode(initialMode);
            setUsername(''); setEmail(''); setPassword(''); setConfirmPassword('');
            setError(''); setSuccess('');
        }
    }, [isOpen, initialMode]);

    if (!isOpen) return null;

    const storeSession = (data: any) => {
        if (data.token) localStorage.setItem('token', data.token);
        if (data.user?.id) localStorage.setItem('userId', data.user.id);
        if (data.user?.username) localStorage.setItem('username', data.user.username);
        if (data.user?.isPremium !== undefined) localStorage.setItem('isPremium', String(data.user.isPremium));
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(''); setSuccess(''); setLoading(true);
        try {
            const res = await api.post('/users/login', { email, password });
            storeSession(res.data);
            onClose();
            navigate('/dashboard');
        } catch (err: any) {
            setError(err.response?.data?.error || 'Invalid credentials. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleSignup = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(''); setSuccess('');
        if (password !== confirmPassword) { setError('Passwords do not match.'); return; }
        if (password.length < 6) { setError('Password must be at least 6 characters.'); return; }
        setLoading(true);
        try {
            const res = await api.post('/users/signup', { username, email, password });
            storeSession(res.data);
            setSuccess(`Account created! Please sign in, ${username}.`);
            setTimeout(() => { setSuccess(''); setMode('login'); }, 1800);
        } catch (err: any) {
            setError(err.response?.data?.error || 'Could not create account. Try again.');
        } finally {
            setLoading(false);
        }
    };

    const githubLogin = () => {
        // Backend GitHub OAuth lives at /auth/login (outside the /api prefix).
        const origin = new URL(API_BASE_URL, window.location.origin).origin;
        window.location.href = `${origin}/auth/login`;
    };

    const card = (
        <div className="grid w-full max-w-[1120px] overflow-hidden rounded-xl border border-[#263449] bg-[#0d1219] shadow-[0_24px_64px_rgba(0,0,0,0.5),-16px_12px_90px_rgba(249,115,22,0.09)] md:grid-cols-[544px_1fr]" onClick={(e) => e.stopPropagation()}>
            <img src={signinStudio} alt="Pixel-art studio at sunset with a vintage terminal and a cat" className="hidden h-full max-h-[720px] w-full object-cover md:block" />
            <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-16">
                <h2 className="text-[34px] font-bold tracking-tight text-white">
                    {mode === 'login' ? 'Welcome back' : 'Create your account'}
                </h2>
                <p className="mt-2 text-[15px] text-slate-400">
                    {mode === 'login' ? 'Sign in to pick up where you left off.' : 'Join CitruSaaS and start building in your browser.'}
                </p>

                <button type="button" onClick={githubLogin}
                    className="mt-8 flex w-full items-center justify-center gap-2.5 rounded-lg bg-slate-100 px-4 py-3 text-[15px] font-semibold text-slate-900 transition hover:bg-white">
                    <GithubIcon size={19} /> Continue with GitHub
                </button>

                <div className="my-6 flex items-center gap-4 text-[13px] text-slate-500">
                    <span className="h-px flex-1 bg-[#1f2937]" />
                    or {mode === 'login' ? 'sign in' : 'sign up'} with email
                    <span className="h-px flex-1 bg-[#1f2937]" />
                </div>

                <form onSubmit={mode === 'login' ? handleLogin : handleSignup} className="space-y-5">
                    {error && <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300" role="alert">{error}</div>}
                    {success && <div className="rounded-lg border border-lime-500/40 bg-lime-500/10 px-4 py-3 text-sm text-lime-300">{success}</div>}

                    {mode === 'signup' && (
                        <label className="block">
                            <span className="mb-2 block text-sm font-medium text-slate-200">Username</span>
                            <input className="input-dark" type="text" placeholder="johndoe" value={username}
                                onChange={(e) => setUsername(e.target.value)} required autoComplete="username" />
                        </label>
                    )}
                    <label className="block">
                        <span className="mb-2 block text-sm font-medium text-slate-200">Email address</span>
                        <span className="relative block">
                            <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input className="input-dark" style={{ paddingLeft: 40 }} type="email" placeholder="you@example.com" value={email}
                                onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
                        </span>
                    </label>
                    <label className="block">
                        <span className="mb-2 flex items-center justify-between text-sm font-medium text-slate-200">
                            Password
                            {mode === 'login' && <span className="text-[13px] font-normal text-[#fb923c]">Forgot password?</span>}
                        </span>
                        <span className="relative block">
                            <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" />
                            <input className="input-dark" style={{ paddingLeft: 40, paddingRight: 44 }} type={showPassword ? 'text' : 'password'}
                                placeholder="Enter your password" value={password}
                                onChange={(e) => setPassword(e.target.value)} required
                                autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
                            <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                                onClick={() => setShowPassword((s) => !s)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300">
                                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                            </button>
                        </span>
                        {mode === 'signup' && <span className="mt-2 block text-[12.5px] text-slate-500">Must be at least 6 characters long.</span>}
                    </label>
                    {mode === 'signup' && (
                        <label className="block">
                            <span className="mb-2 block text-sm font-medium text-slate-200">Confirm password</span>
                            <input className="input-dark" type={showPassword ? 'text' : 'password'} placeholder="Repeat your password"
                                value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" />
                        </label>
                    )}

                    <button type="submit" disabled={loading} className="btn-primary w-full py-3 text-[15px]">
                        {loading ? 'Please wait…' : mode === 'login' ? <>Sign in <ArrowRight size={16} /></> : <>Create account <ArrowRight size={16} /></>}
                    </button>
                </form>

                <p className="mt-6 text-center text-sm text-slate-400">
                    {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
                    <button type="button" className="font-semibold text-[#fb923c] hover:underline"
                        onClick={() => { setError(''); setSuccess(''); setMode(mode === 'login' ? 'signup' : 'login'); }}>
                        {mode === 'login' ? 'Create account' : 'Sign in'}
                    </button>
                </p>
            </div>
        </div>
    );

    if (page) {
        return (
            <div className="flex min-h-screen flex-col bg-[#0b0f14] px-5 py-8">
                <div className="mx-auto flex w-full max-w-[1120px] items-center justify-between">
                    <span className="inline-flex items-center gap-3"><Brand /><span className="text-slate-600">/</span><span className="text-slate-400">Account</span></span>
                    <button className="btn-ghost" onClick={() => navigate('/')}><ArrowLeft size={16} /> Back to CitruSaaS</button>
                </div>
                <main className="mx-auto flex w-full max-w-[1120px] flex-1 items-center py-10">{card}</main>
                <footer className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-3 text-[13px] text-slate-500">
                    <span className="inline-flex items-center gap-2"><Lock size={13} /> Secure sign-in for your workspace</span>
                    <span>Privacy · Terms</span>
                </footer>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true">
            {card}
        </div>
    );
};

export default AuthModal;
