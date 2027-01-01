-- CitruSaaS Git integration: per-project GitHub repository connection.
-- Run this once in the Supabase SQL Editor (Dashboard -> SQL Editor -> New query),
-- like the earlier migrations. The Personal Access Token stored here is
-- AES-256-GCM encrypted by the backend (ENV_ENCRYPTION_KEY); plaintext
-- tokens never reach the database. Row Level Security is enabled with no
-- policies, matching the other tables.

create table if not exists public.project_git_connections (
    id uuid primary key default gen_random_uuid(),
    "projectId" uuid not null unique references public.projects (id) on delete cascade on update cascade,
    "repoUrl" text not null,
    "encryptedToken" text not null,
    created_at timestamp(3) not null default current_timestamp,
    updated_at timestamp(3) not null default current_timestamp
);

alter table public.project_git_connections enable row level security;
