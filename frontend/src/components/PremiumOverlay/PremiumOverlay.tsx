import React from 'react';
import { Lock, Sparkles, X } from 'lucide-react';

interface PremiumOverlayProps {
    isOpen: boolean;
    onClose: () => void;
    onSubscribe: () => void;
}

const PremiumOverlay: React.FC<PremiumOverlayProps> = ({ isOpen, onClose, onSubscribe }) => {
    if (!isOpen) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="dialog" aria-modal="true">
            <div className="relative w-full max-w-[400px] rounded-xl border border-[#f97316]/50 bg-[#0d1219] p-8 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
                <button onClick={onClose} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"><X size={18} /></button>
                <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[#f97316]/40 bg-[#2a1a08] text-[#fb923c]">
                    <Sparkles size={28} />
                </span>
                <h2 className="mt-6 text-[21px] font-bold text-white">Unlock Premium Frameworks</h2>
                <p className="mt-2.5 text-[14px] leading-relaxed text-slate-400">
                    To access this framework and other advanced features, please buy the subscription.
                </p>
                <button className="btn-primary mt-7 w-full py-3"
                    onClick={() => { onClose(); onSubscribe(); }}>
                    <Lock size={16} /> Get Subscription
                </button>
            </div>
        </div>
    );
};

export default PremiumOverlay;
