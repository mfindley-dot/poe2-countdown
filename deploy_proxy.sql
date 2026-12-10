-- ==========================================
-- SECURE GEMINI SERVER-SIDE PROXY FOR SUPABASE
-- ==========================================
-- INSTRUCTIONS:
-- 1. Open your Supabase Dashboard (https://supabase.com).
-- 2. Go to "SQL Editor" in the left sidebar navigation.
-- 3. Click "New Query" (+).
-- 4. Paste this entire script and click "Run" (CMD+Enter / Ctrl+Enter).
-- ==========================================

-- 1. Enable the HTTP extension if not already present
create extension if not exists "http" with schema "extensions";

-- 2. Create the secure proxy RPC
create or replace function public.generate_gemini_content(
    p_payload jsonb
) returns jsonb as $$
declare
    v_api_key text;
    v_url text;
    v_body text;
    v_http_response extensions.http_response;
    v_json_response jsonb;
begin
    -- A. Fetch the secure Gemini API Key from poe2_guild_vault
    select data->>'api_key' into v_api_key 
    from public.poe2_guild_vault 
    where name = '__GEMINI_API_KEY__';

    if v_api_key is null or v_api_key = '' then
        raise exception 'Gemini API Key is not configured in database row __GEMINI_API_KEY__.';
    end if;

    -- B. Build standard Google generative language endpoint URL (current Flash Lite model)
    v_url := 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' || v_api_key;

    -- C. Encode prompt content payload
    v_body := p_payload::text;

    -- D. Run server-side HTTP POST request securely
    select * into v_http_response from extensions.http_post(v_url, v_body, 'application/json');

    -- E. Parse and return the content
    v_json_response := v_http_response.content::jsonb;
    return v_json_response;
end;
$$ language plpgsql security definer;

-- 3. Create helper to check if Gemini key is active without exposing the key value
create or replace function public.check_gemini_configured()
returns boolean as $$
declare
    v_api_key text;
begin
    select data->>'api_key' into v_api_key 
    from public.poe2_guild_vault 
    where name = '__GEMINI_API_KEY__';
    
    return (v_api_key is not null and v_api_key != '');
end;
$$ language plpgsql security definer;

-- 4. Enable Row Level Security (RLS) to hide the API Key from direct table access
alter table public.poe2_guild_vault enable row level security;

-- Drop existing policies if any to prevent conflicts
drop policy if exists "Allow public read for non-secret rows" on public.poe2_guild_vault;
drop policy if exists "Allow inserts/updates for all rows with valid write key" on public.poe2_guild_vault;
drop policy if exists "Allow controlled non-secret writes" on public.poe2_guild_vault;
drop policy if exists "Allow controlled non-secret updates" on public.poe2_guild_vault;
drop policy if exists "Allow controlled non-secret deletes" on public.poe2_guild_vault;

-- Allow public read of all rows EXCEPT the Gemini API Key
create policy "Allow public read for non-secret rows"
on public.poe2_guild_vault
for select
using (name != '__GEMINI_API_KEY__');

-- Restrict direct table mutations on secret row (writes must go through key-checked RPCs)
create policy "Allow controlled non-secret writes"
on public.poe2_guild_vault
for insert
with check (name != '__GEMINI_API_KEY__');

create policy "Allow controlled non-secret updates"
on public.poe2_guild_vault
for update
using (name != '__GEMINI_API_KEY__')
with check (name != '__GEMINI_API_KEY__');

create policy "Allow controlled non-secret deletes"
on public.poe2_guild_vault
for delete
using (name != '__GEMINI_API_KEY__');

-- Confirm success in query results
select 'Secure server-side proxy RPC and policies deployed successfully!' as status;
