import React, { useEffect, useState } from 'react';
import Sidebar from '../components/Sidebar/Sidebar';
import { API_BASE_URL, authFetch } from '../services/api';
import { useNavigate } from 'react-router-dom';
import { Crown, Settings, User } from 'lucide-react';

const Profile: React.FC = () => {
    const [userId, setUserId] = useState<string>('');
    const [username, setUsername] = useState<string>('');
    const [isPremium, setIsPremium] = useState<boolean>(false);
    const navigate = useNavigate();

    useEffect(() => {
        setUserId(localStorage.getItem('userId') || 'Guest');
        setUsername(localStorage.getItem('username') || '');
        setIsPremium(localStorage.getItem('isPremium') === 'true');
        // Server is the source of truth for premium (webhook-granted).
        authFetch(`${API_BASE_URL}/users/me`)
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
                if (data?.user) {
                    setIsPremium(!!data.user.isPremium);
                    localStorage.setItem('isPremium', String(!!data.user.isPremium));
                    if (data.user.username) setUsername(data.user.username);
                }
            })
            .catch(() => {});
    }, []);

    const handleCancelSubscription = async () => {
        const currentUserId = localStorage.getItem('userId');
        if (!currentUserId) return;
        try {
            const response = await authFetch(`${API_BASE_URL}/users/premium/cancel`, {
                method: 'PUT',
            });
            if (response.ok) {
                localStorage.setItem('isPremium', 'false');
                setIsPremium(false);
            }
        } catch (error) {
            console.error('Failed to cancel subscription', error);
        }
    };

    return (
        <div className="flex min-h-screen bg-[#0b0f14] text-slate-100">
            <Sidebar />
            <main className="min-w-0 flex-1 px-5 py-10 lg:px-10">
                <div className="mx-auto max-w-[760px]">
                    <h1 className="flex items-center gap-3 text-[32px] font-bold tracking-tight text-white">
                        <Settings className="text-[#fb923c]" /> Settings
                    </h1>
                    <p className="mt-2 text-[15px] text-slate-400">Your account and subscription.</p>

                    <section className="mt-9 rounded-xl border border-[#1f2937] bg-[#0e141d] p-7">
                        <div className="flex flex-wrap items-center gap-5">
                            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#2a1a08] text-[#fdba74]">
                                <User size={30} />
                            </span>
                            <div className="min-w-0">
                                <h2 className="truncate text-[20px] font-semibold text-white">{username || (userId !== 'Guest' ? 'CitruSaaS user' : 'Guest User')}</h2>
                                <p className="mt-0.5 truncate font-mono text-[12.5px] text-slate-500">{userId}</p>
                                <span className={`mt-2.5 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-semibold ${isPremium ? 'bg-[#3a2c08] text-amber-400' : 'bg-[#161e2a] text-slate-300'}`}>
                                    {isPremium && <Crown size={13} />} {isPremium ? 'Premium Member' : 'Free Tier'}
                                </span>
                            </div>
                        </div>
                    </section>

                    <section className="mt-5 rounded-xl border border-[#1f2937] bg-[#0e141d] p-7">
                        <h3 className="text-[17px] font-semibold text-white">Subscription</h3>
                        {isPremium ? (
                            <>
                                <p className="mt-2 text-[14px] leading-relaxed text-slate-400">You have full access to all premium frameworks and features.</p>
                                <button onClick={handleCancelSubscription}
                                    className="mt-6 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-[14px] font-semibold text-red-400 transition hover:bg-red-500/20">
                                    Cancel Subscription
                                </button>
                            </>
                        ) : (
                            <>
                                <p className="mt-2 text-[14px] leading-relaxed text-slate-400">You are currently on the free tier. Upgrade to access premium frameworks.</p>
                                <button className="btn-primary mt-6" onClick={() => navigate('/#pricing')}>Browse Premium Options</button>
                            </>
                        )}
                    </section>
                </div>
            </main>
        </div>
    );
};

export default Profile;
