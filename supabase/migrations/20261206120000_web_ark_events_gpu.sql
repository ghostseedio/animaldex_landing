-- PERF lane (Dec 2026, coordinator 70): what the visitors' browsers can draw the Ark with, ahead of the WebGPU flip.
--
-- ark_open gains gpu: webgpu (the browser offers navigator.gpu), webgl2 (else a WebGL2 context can be made) or none.
-- A capability only, counted (src/lib/ark-measure-client.ts arkGpu): no adapter name, no visitor detail beyond what the
-- row already holds. The share of opens on webgl2 is the share the flip leaves on three's WebGL2 backend.
--
-- Additive: one nullable column, other events never set it. Until this is applied the server writes opens without it
-- (src/lib/ark-measure-server.ts, the gpu-column fallback): nothing is lost.
-- Rollback: supabase/rollbacks/20261206120000_web_ark_events_gpu.rollback.sql.

begin;

alter table public.web_ark_events
    add column if not exists gpu text check (gpu in ('webgpu', 'webgl2', 'none'));

comment on column public.web_ark_events.gpu is
    'PERF (landing migration 20261206120000): ark_open only, what the browser can draw with (webgpu, webgl2, none).';

commit;
