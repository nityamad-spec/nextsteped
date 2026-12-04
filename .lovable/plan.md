# RunPod integration for external project environments

## Goal
Connect one platform RunPod account, then let admins configure RunPod-specific settings on each external environment (course or learning-path module). Configuration only: nothing starts machines or spends RunPod credit in this plan.

## What the reference project does (read from its merged code)
- One RunPod key (`RUNPOD_API_KEY`), used only on the server, talking to RunPod's GraphQL API. It keeps no database records: it asks RunPod which machines exist each time.
- GPU machines run on Community cloud, trying an RTX A5000 first and falling back to an RTX 3090. CPU machines run on Secure cloud from a fixed list of instance types.
- Three stack presets (Full Stack Web on CPU, ML with GPU, Full Stack + AI), each with a base image, setup commands and preview ports. Workspace sizes are 20/50/100 GB at /workspace; the code editor runs on port 8080.
- A startup script installs the tools, clones the Git repo, starts an idle watchdog and launches the code editor.
- After 10 idle minutes the watchdog calls a webhook protected by `RUNPOD_WEBHOOK_SECRET`, which pauses the machine.
- Changes when bringing it here: the key goes in an `Authorization` header instead of the URL, the fixed choices become admin settings per environment, and the GraphQL helper is rewritten for backend functions.

## Phase 1: RunPod connection (handshake)
1. Store one RunPod API key as a project secret (`RUNPOD_API_KEY`). The key is never shown in the app.
2. Admin "RunPod connection" card on the Project Environments page:
   - Status: Not connected / Connected / Failed, with when it was last checked.
   - "Test connection" button: a backend function checks the key against RunPod with a read-only account query.
   - Shows the account status RunPod returns (for example account email and whether the key is valid). No hardware list.
3. The RunPod global template refers to the key by secret name only. Its integration settings record the provider (`runpod`) and the secret reference, never the key itself.

## Phase 2: Environment-specific setup
On the Add/Edit environment dialog, a "RunPod settings" section appears when the chosen global template is the RunPod provider:
- Hardware: compute type (CPU or GPU); for GPU, a primary GPU type, an optional fallback GPU and a GPU count; for CPU, an ordered list of instance types; cloud type (Community or Secure). The reference project's choices are pre-filled: A5000 → 3090 on Community for GPU, cpu3c-4-8 / cpu3g-4-16 / cpu5c-4-8 on Secure for CPU.
- Image and startup: base image (e.g. runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04) or a Dockerfile, extra setup commands, and exposed ports with labels (8080 editor, 3000/5173/8000 previews). The reference stacks are offered as a preset that fills these fields.
- Storage and idle pause: container disk size, workspace volume size (20/50/100 GB or a custom size) mounted at /workspace, and auto-pause after N idle minutes (default 10).
- Git repo: starter repository URL cloned into the workspace (public URL; no Git credentials stored).
Validation runs on save in the browser and on the server: ports 1–65535 with no duplicates, positive disk sizes, the fallback GPU must differ from the primary, a GPU type is required when compute is GPU, the repo must be an https URL.

## Out of scope
Launching, pausing or deleting pods, the idle watchdog callback, student access, Git credentials, cost tracking.

## Technical details
- Secret: `RUNPOD_API_KEY` (not set yet; requested through the secure form at build time).
- Edge function `runpod-handshake`: admin-only (checks the caller's admin role on the server), calls the RunPod GraphQL API with the `{ myself { id email } }` query, using the key in an `Authorization: Bearer` header, and returns `{status, account summary, checked_at}`. Provider errors are returned with their status.
- Connection status is stored in a new admin-only table `provider_connections` (provider, secret_name, status, account_summary jsonb, last_checked_at, last_error), with grants and RLS for admins.
- Per-environment settings go into the existing columns of `configured_environments`: `dockerfile_content`, `container_port`, `resource_specs` jsonb (compute, gpu types, cloud type, disk sizes, ports), `idle_shutdown_minutes`, and `config` jsonb (start command, repo URL). No new environment columns.
- A shared validator in `src/lib/runpodConfig.ts` (with unit tests) plus a matching server-side check through the existing environment save path.
- UI lives in `EnvironmentWorkspace.tsx`, so the admin page and Course Profile stay in sync.
