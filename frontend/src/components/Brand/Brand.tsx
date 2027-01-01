import React from 'react';

export const CitrusMark: React.FC<{ size?: number }> = ({ size = 34 }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <circle cx="20" cy="21" r="15" fill="#F97316" />
    <circle cx="20" cy="21" r="11.5" fill="#FB923C" />
    <g stroke="#FFF7ED" strokeWidth="2" strokeLinecap="round">
      <path d="M20 21V10.5M20 21l7.5-7.5M20 21h10.5M20 21l7.5 7.5M20 21v10.5M20 21l-7.5 7.5M20 21H9.5M20 21l-7.5-7.5" />
    </g>
    <circle cx="20" cy="21" r="2.4" fill="#FFF7ED" />
    <path d="M21 5c3-2.6 7-2.8 10-1-1.2 3.2-4.4 5-8 4.6C21.6 8.4 20.8 6.8 21 5z" fill="#84CC16" />
  </svg>
);

export const Brand: React.FC<{ size?: number; textSize?: number }> = ({ size = 34, textSize = 20 }) => (
  <span className="inline-flex items-center gap-2.5 shrink-0">
    <CitrusMark size={size} />
    <span className="font-bold tracking-tight text-white" style={{ fontSize: textSize }}>CitruSaaS</span>
  </span>
);

export const GithubIcon: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.55v-2.15c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 1.28.41.36.78 1.06.78 2.14v3.17c0 .3.2.67.8.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
  </svg>
);
