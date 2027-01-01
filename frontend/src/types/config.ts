export interface Module {
  id: string;
  name: string;
  selected?: boolean;
}

export interface Framework {
  id: string;
  name: string;
  description: string;
  installs: string;
  modules: Module[];
  isPremium?: boolean;
}

export const frameworks: Framework[] = [
  {
    id: 'python',
    name: 'Python',
    description: 'Python is a high-level, interpreted, general-purpose programming language.',
    installs: '+ 34.8M',
    modules: [],
    isPremium: true
  },
  {
    id: 'html',
    name: 'HTML, CSS, JS (Static)',
    description: 'The languages that make up the web. HTML provides the basic structure, CSS controls formatting, and JavaScript controls the...',
    installs: '+ 10.9M',
    modules: [],
    isPremium: true
  },
  {
    id: 'node',
    name: 'Node.js',
    description: 'Node.js is an open-source, cross-platform, back-end JavaScript runtime environment.',
    installs: '+ 6.3M',
    modules: []
  },
  {
    id: 'cpp',
    name: 'C++',
    description: 'C++ is a low-level and cross-platform imperative language. It has object-oriented, generic, and functional features.',
    installs: '+ 4.7M',
    modules: [],
    isPremium: true
  },
  {
    id: 'java',
    name: 'Java',
    description: 'Java is a concurrent, class-based, statically typed object-oriented language.',
    installs: '+ 4.5M',
    modules: [],
    isPremium: true
  },
  {
    id: 'c',
    name: 'C',
    description: 'C is a general-purpose computer programming language. It\'s used in operating systems, device drivers, and...',
    installs: '+ 4.3M',
    modules: [],
    isPremium: true
  }
];

// ---------------------------------------------------------------------------
// Stack selection model (mirrors backend/src/config/stack.ts).
// Language / Auth / Database are single-choice categories; Extras are
// multi-select. The backend re-validates, so invalid combos cannot be saved.
// ---------------------------------------------------------------------------

export type StackLanguage = 'javascript' | 'typescript';
export type StackAuth = 'jwt' | 'oauth' | 'sessions' | 'none';
export type StackDatabase = 'mongodb' | 'postgresql' | 'none';
export type StackExtra =
  | 'websocket' | 'stripe' | 'zod'
  | 'redis' | 'razorpay' | 'resend' | 'cloudinary' | 'swagger' | 'docker';

export interface StackSelection {
  language: StackLanguage;
  auth: StackAuth;
  database: StackDatabase;
  extras: StackExtra[];
}

export const defaultStack: StackSelection = {
  language: 'typescript',
  auth: 'jwt',
  database: 'mongodb',
  extras: ['zod'],
};

export interface StackOption<T extends string> {
  id: T;
  name: string;
  blurb: string;
}

export const languageOptions: StackOption<StackLanguage>[] = [
  { id: 'typescript', name: 'TypeScript', blurb: 'Typed, compiled with tsc' },
  { id: 'javascript', name: 'JavaScript', blurb: 'Plain ESM, no build step' },
];

export const authOptions: StackOption<StackAuth>[] = [
  { id: 'jwt', name: 'JWT', blurb: 'Register/login + Bearer token' },
  { id: 'oauth', name: 'Google OAuth', blurb: 'Sign in with Google' },
  { id: 'sessions', name: 'Sessions', blurb: 'Cookie-based sessions' },
  { id: 'none', name: 'No auth', blurb: 'Add it later from Modules' },
];

export const databaseOptions: StackOption<StackDatabase>[] = [
  { id: 'mongodb', name: 'MongoDB', blurb: 'Mongoose + example CRUD' },
  { id: 'postgresql', name: 'PostgreSQL', blurb: 'pg pool + example CRUD' },
  { id: 'none', name: 'No database', blurb: 'Add it later from Modules' },
];

export const extraOptions: StackOption<StackExtra>[] = [
  { id: 'zod', name: 'Zod validation', blurb: 'Request validation middleware' },
  { id: 'websocket', name: 'WebSocket', blurb: 'Realtime ws server on /ws' },
  { id: 'stripe', name: 'Stripe payments', blurb: 'Checkout + webhook receiver' },
  { id: 'redis', name: 'Redis cache', blurb: 'Cache client + /api/cache routes' },
  { id: 'razorpay', name: 'Razorpay payments', blurb: 'Orders + signature verify + webhook' },
  { id: 'resend', name: 'Resend email', blurb: 'Send email via Resend API' },
  { id: 'cloudinary', name: 'Cloudinary uploads', blurb: 'File upload route (multer + Cloudinary)' },
  { id: 'swagger', name: 'Swagger docs', blurb: 'OpenAPI UI at /api/docs' },
  { id: 'docker', name: 'Docker', blurb: 'Dockerfile + docker-compose.yml' },
];

export function validateStack(s: StackSelection): string | null {
  if (!languageOptions.some((o) => o.id === s.language)) return 'Choose JavaScript or TypeScript';
  if (!authOptions.some((o) => o.id === s.auth)) return 'Choose only one auth method';
  if (!databaseOptions.some((o) => o.id === s.database)) return 'Choose only one database';
  if (s.extras.some((e) => !extraOptions.some((o) => o.id === e))) return 'Unknown extra module';
  return null;
}

export function describeStack(s: StackSelection): string {
  const name = <T extends string>(opts: StackOption<T>[], id: T) =>
    opts.find((o) => o.id === id)?.name ?? id;
  return [
    name(languageOptions, s.language),
    'Express',
    s.auth !== 'none' ? name(authOptions, s.auth) : null,
    s.database !== 'none' ? name(databaseOptions, s.database) : null,
    ...s.extras.map((e) => name(extraOptions, e)),
  ]
    .filter(Boolean)
    .join(' · ');
}
