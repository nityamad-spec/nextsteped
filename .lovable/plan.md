# RunPod integration for external project environments

## Goal
Connect one platform RunPod account, then let admins configure RunPod-specific settings on each external environment (course or learning-path module). Configuration only: nothing starts machines or spends RunPod credit in this plan.

## Step 0: Confirm the reference code
- The RunPod code from "External Tool Integrator" is in an unmerged draft, so it can't be read from here. Once you accept that draft, I'll read its RunPod and environment files and align the settings below with what it actually does.
- Until then, this plan follows the RunPod design described in that project's chat: on-demand Community/Secure pods, an A5000 → 3090 GPU fallback, a /workspace volume, a startup script that clones a repo and starts the code editor, and auto-pause after 10 idle minutes.

## Phase 1: RunPod connection (handshake)
1. Store one RunPod API key as a project secret (`RUNPOD_API_KEY`). The key is never shown in the app.
2. Admin "RunPod connection" card on the Project Environments page:
   - Status: Not connected / Connected / Failed, with when it was last checked.
   - "Test connection" button: a backend function checks the key against RunPod with a read-only account query.
   - Shows the account status RunPod returns (for example account email and whether the key is valid). No hardware list.
3. The RunPod global template refers to the key by secret name only. Its integration settings record the provider (`runpod`) and the secret reference, never the key itself.

## Phase 2: Environment-specific setup
On the Add/Edit environment dialog, a "RunPod settings" section appears when the chosen global template is the RunPod provider:
- Hardware: compute type (CPU or GPU), primary GPU type, optional fallback GPU, cloud type (Community or Secure), GPU count.
- Image and startup: base image or Dockerfile, startup script, exposed ports (list of port numbers with labels, e.g. 8080 editor, 5173 preview).
- Storage and idle pause: container disk size, workspace volume size, auto-pause after N idle minutes.
- Git repo: starter repository URL cloned into the workspace (public URL; no Git credentials stored).
Validation runs on save in the browser and on the server: ports 1–65535 with no duplicates, positive disk sizes, the fallback GPU must differ from the primary, a GPU type is required when compute is GPU, the repo must be an https URL.

## Out of scope
Launching, pausing or deleting pods, the idle watchdog callback, student access, Git credentials, cost tracking.

## Technical details
- Secret: `RUNPOD_API_KEY` (not set yet; requested through the secure form at build time).
- Edge function `runpod-handshake`: admin-only (checks the caller's admin role on the server), calls the RunPod GraphQL API with a minimal read-only query, and returns `{status, account summary, checked_at}`. Provider errors are returned with their status.
- Connection status is stored in a new admin-only table `provider_connections` (provider, secret_name, status, account_summary jsonb, last_checked_at, last_error), with grants and RLS for admins.
- Per-environment settings go into the existing columns of `configured_environments`: `dockerfile_content`, `container_port`, `resource_specs` jsonb (compute, gpu types, cloud type, disk sizes, ports), `idle_shutdown_minutes`, and `config` jsonb (start command, repo URL). No new environment columns.
- A shared validator in `src/lib/runpodConfig.ts` (with unit tests) plus a matching server-side check through the existing environment save path.
- UI lives in `EnvironmentWorkspace.tsx`, so the admin page and Course Profile stay in sync.
