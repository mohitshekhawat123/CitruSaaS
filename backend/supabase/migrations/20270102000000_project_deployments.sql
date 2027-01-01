-- CitruSaaS Deploy: per-project public deployment record.
-- Run once in the Supabase SQL Editor, like the earlier migrations.
-- The app itself runs in a Docker container on the backend host and is
-- proxied publicly at /apps/:slug. RLS enabled, no policies.
create table if not exists public.project_deployments (
    id uuid primary key default gen_random_uuid(),
    "projectId" uuid not null unique references public.projects (id) on delete cascade on update cascade,
    slug text not null unique,
    status text not null default 'stopped',
    "containerName" text,
    "imageTag" text,
    port integer,
    "lastError" text,
    created_at timestamp(3) not null default current_timestamp,
    updated_at timestamp(3) not null default current_timestamp
);
alter table public.project_deployments enable row level security;
