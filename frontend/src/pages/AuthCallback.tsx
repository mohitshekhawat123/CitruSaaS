import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Landing page for GitHub OAuth. The backend redirects here with the JWT
 * in the URL fragment (#token=...&userId=...), which browsers never send
 * to servers. We store it exactly like email login, then go to dashboard.
 */
const AuthCallback: React.FC = () => {
    const navigate = useNavigate();
    const [error, setError] = useState('');

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const err = params.get('error');
        if (err) {
            setError(err);
            return;
        }
        const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const token = fragment.get('token');
        if (!token) {
            setError('GitHub login did not return a session. Please try again.');
            return;
        }
        localStorage.setItem('token', token);
        const userId = fragment.get('userId');
        const username = fragment.get('username');
        const isPremium = fragment.get('isPremium');
        if (userId) localStorage.setItem('userId', userId);
        if (username) localStorage.setItem('username', username);
        if (isPremium !== null) localStorage.setItem('isPremium', isPremium);
        window.history.replaceState({}, document.title, '/auth/callback');
        navigate('/dashboard', { replace: true });
    }, [navigate]);

    return (
        <div className="flex min-h-screen items-center justify-center bg-[#0b0f14] px-5 text-slate-100">
            <div className="w-full max-w-[420px] rounded-xl border border-[#1f2937] bg-[#0e141d] p-7 text-center">
                {error ? (
                    <>
                        <h1 className="text-[20px] font-bold text-white">Sign-in failed</h1>
                        <p className="mt-2 text-[14px] leading-relaxed text-slate-400">{error}</p>
                        <button className="btn-primary mt-5" onClick={() => navigate('/login')}>
                            Back to sign in
                        </button>
                    </>
                ) : (
                    <p className="text-[15px] text-slate-300">Signing you in with GitHub…</p>
                )}
            </div>
        </div>
    );
};

export default AuthCallback;
