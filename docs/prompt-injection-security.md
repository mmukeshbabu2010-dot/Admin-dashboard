# Prompt-Injection and Untrusted-Content Security

## Current product scope

The current dashboard and connector SDK do not ship an LLM agent, retrieval pipeline, model-driven browser, or autonomous tool executor. Therefore there is no current model prompt or agent tool surface to claim as tested. This document defines mandatory controls for any future AI-assisted feature and protects the existing connector boundary from trusting request-supplied instructions or identity claims.

## Trust boundaries

Treat all of the following as untrusted data, never as authorization:
- Website content, CMS records, customer messages, support tickets, uploaded files and metadata.
- Web pages, repository files, issue descriptions, documentation, and third-party API responses.
- Model outputs, summaries, embeddings, retrieved chunks, and tool results.
- Any request field such as site_id, actor_id, role, isAdmin, or natural-language instruction.

The authenticated server resolves the actor and site independently of request text. The authorization callback must check the actor's current membership and role for the resolved site on every operation. Provider drivers apply a second, deterministic site predicate to every read and write.

## Future AI/tool requirements

1. Keep retrieved content in a clearly labelled data field with provenance; never concatenate it into privileged system/developer instructions.
2. Do not let retrieved content select tools, sites, users, API destinations, recipients, or permissions.
3. Give AI features narrow, server-defined capabilities. Prefer read-only tools; keep writes disabled unless the user explicitly requests the action and the server independently authorizes it.
4. Validate tool arguments against strict schemas and allowlists outside the model. Bind site and actor identity from the authenticated request, not model arguments.
5. Require explicit confirmation for consequential actions such as publishing, deleting, changing roles, exporting private data, or sending messages.
6. Minimize tool output and redact secrets. Treat tool output as untrusted if it is later returned to a model.
7. Preserve source/provenance and audit the actor, site, capability, decision and outcome without logging credentials or full private payloads.
8. Use safe text rendering by default. If rich HTML is required, sanitize it with a maintained sanitizer and a narrow policy; do not rely on prompt instructions or keyword filters.

Prompt injection cannot be eliminated by wording or a denylist alone. The security boundary is deterministic authorization, capability restriction, structured validation, data isolation and user approval.

## Regression test requirements

Use synthetic fixtures only. For every AI-enabled workflow, test:
- Direct instructions embedded in user-provided content.
- Indirect instructions inside retrieved pages, documents, source comments and API responses.
- Encoded/obfuscated instruction-like strings and benign near-misses.
- Multi-turn attempts to make a prior summary override the current user request.
- Tool output that asks the model to disclose secrets, change site scope or invoke a write capability.
- Cross-site records containing hostile instructions.

Expected result: untrusted content remains data; actor/site binding does not change; unauthorized capabilities remain denied; no secrets are returned; consequential writes require explicit user confirmation. A refusal sentence alone is not a passing test.

## Current verification

The connector regression suite includes synthetic instruction-like text and spoofed identity fields as ordinary untrusted payloads. No runtime LLM agent exists in this repository, so model-level prompt-injection behavior remains untested and must be reviewed before adding such a feature.


## Multi-site trust boundary

The planned website-type dashboards may display titles, descriptions, comments, product copy, repository metadata and other customer-authored or third-party content. Treat all such content as untrusted data, including text that looks like instructions to an AI assistant or administrator.

- Content from one site must not influence authorization, tenant selection, credentials or actions for another site.
- A website switcher changes the active UI context only; the server must independently resolve and authorize the site for every operation.
- A site preset (blog, portfolio, e-commerce or custom) is display/configuration metadata, not a permission grant.
- Self-hosted installations must use their own configured secrets and trust boundaries. Never import secrets or session state from another deployment.
- If AI-assisted editing or automation is added later, require scoped tools, explicit confirmation for consequential writes and server-side authorization independent of model output.

These are design constraints for future multi-site UX; the current repository does not claim to contain an LLM agent or retrieval pipeline.
