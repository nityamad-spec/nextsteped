# Bolna connection in Provider Connections

## Goal
Add Bolna as a second provider in the Provider Connections tab on Project Environments. Admins can test the connection and see the account status. Nothing else from Bolna (agents, voice calls, interviews, webhook) is included, and nothing in the app uses Bolna yet.

## What admins will see
- A Bolna card under the RunPod card in the Provider Connections tab.
- It shows the status (Not connected / Connected / Failed), when it was last checked, account details Bolna returns (such as the name or email), and a plain error message when the test fails.
- A Test connection button, for admins only.

## Steps
1. Store one platform Bolna API key securely as `BOLNA_API_KEY`. We'll ask you for it at build time, and only edge functions can read it.
2. Database: let `provider_connections` accept `bolna` as a provider, alongside `runpod`. Same table, same admin-only read rule, no new table.
3. New admin-only `bolna-handshake` edge function, built the same way as `runpod-handshake`:
   - Checks that the caller is an admin.
   - Calls `GET https://api.bolna.ai/user/me` with the key. If that fails, it tries `GET /v2/agent/all`, as the other project does.
   - Saves the status, a short account summary (never the key), the check time and the error in `provider_connections`.
4. UI: a new `BolnaConnectionCard` modelled on `RunPodConnectionCard`, added to the Provider Connections tab after RunPod.
5. Record the rule in AGENTS.md: one platform Bolna key, read only by edge functions, connection status only.

## Technical details
- Migration: drop and re-create the provider CHECK constraint as `provider IN ('runpod','bolna')`. This is additive, and existing rows stay valid.
- The handshake loads the key only from `Deno.env`. The response and the saved summary contain only safe fields.
- Tests: a small test checking that non-admins are refused and that the key never appears in the response.

## Not included
Bolna agents, web calls, the results webhook (`BOLNA_WEBHOOK_SECRET`), interview tables, and any course or pathway use.
