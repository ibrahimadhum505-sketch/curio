-- ============================================================================
-- OpenStax Business & Startup Education Platform Schema
-- Project: cncielddmovetqpvnizb
-- Note: Already applied via Supabase MCP migration create_openstax_platform_schema.
-- ============================================================================

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  description text not null default '',
  authors text not null default '',
  license text not null default 'CC BY-NC-SA 4.0',
  license_url text,
  source_url text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  unit_title text,
  chapter_number integer not null,
  title text not null,
  slug text not null,
  sort_order integer not null default 0,
  unique (book_id, slug)
);

create index if not exists idx_chapters_book_sort
  on public.chapters (book_id, sort_order);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  book_id uuid not null references public.books(id) on delete cascade,
  module_code text not null,
  title text not null,
  slug text not null,
  summary text not null default '',
  learning_objectives jsonb not null default '[]'::jsonb,
  content_markdown text not null default '',
  estimated_read_minutes integer not null default 1 check (estimated_read_minutes >= 1),
  sort_order integer not null default 0,
  search_vector tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(summary, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(content_markdown, '')), 'C')
  ) stored,
  unique (book_id, slug)
);

create index if not exists idx_lessons_chapter_sort
  on public.lessons (chapter_id, sort_order);

create index if not exists idx_lessons_book_sort
  on public.lessons (book_id, sort_order);

create index if not exists idx_lessons_module_code
  on public.lessons (book_id, module_code);

create index if not exists idx_lessons_search_vector
  on public.lessons using gin (search_vector);

create table if not exists public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  term text not null,
  definition text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_glossary_terms_term
  on public.glossary_terms (lower(term));

create index if not exists idx_glossary_terms_book_id
  on public.glossary_terms (book_id);

create index if not exists idx_glossary_terms_lesson_id
  on public.glossary_terms (lesson_id);

grant select on table public.books, public.chapters, public.lessons, public.glossary_terms
  to anon, authenticated;

alter table public.books enable row level security;
alter table public.chapters enable row level security;
alter table public.lessons enable row level security;
alter table public.glossary_terms enable row level security;

create policy "Public read books" on public.books for select to anon, authenticated using (true);
create policy "Public read chapters" on public.chapters for select to anon, authenticated using (true);
create policy "Public read lessons" on public.lessons for select to anon, authenticated using (true);
create policy "Public read glossary_terms" on public.glossary_terms for select to anon, authenticated using (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'textbook-media',
  'textbook-media',
  true,
  15728640,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
on conflict (id) do update set public = true;

create policy "Public read textbook-media"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'textbook-media');
