-- CitruSaaS Env Manager: per-project environment variables.
-- Run this once in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query),
-- like the initial migration. Values stored here are AES-256-GCM encrypted by
-- the backend (ENV_ENCRYPTION_KEY); plaintext secrets never reach the database.
-- Row Level Security is enabled with no policies, matching the other tables:
-- the anon/publishable key cannot read or write; the backend connection bypasses RLS.

create table if not exists public.project_env_vars (
    id uuid primary key default gen_random_uuid(),
    "projectId" uuid not null references public.projects (id) on delete cascade on update cascade,
    key text not null,
    "encryptedValue" text not null,
    created_at timestamp(3) not null default current_timestamp,
    updated_at timestamp(3) not null default current_timestamp,
    unique ("projectId", key)
);

alter table public.project_env_vars enable row level security;
