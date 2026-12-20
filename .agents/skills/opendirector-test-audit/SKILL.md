---
name: opendirector-test-audit
description: Audit and prune OpenDirector tests across pytest, Node, browser, desktop and plugins. Use for suite cleanup, duplicate scenarios, slow PR checks, or deciding whether new tests add distinct regression protection. Do not run as an automatic merge gate.
---

# OpenDirector test audit

## Scope and baseline

- Follow AGENTS.md and docs/development/lessons.md. Inspect the working tree first. Preserve unrelated edits. For an audit request, report candidates. Apply changes when cleanup is requested.
- For a whole-repo sweep, run `python3 .agents/skills/opendirector-test-audit/scripts/inventory.py` at the root. The read-only scan groups repeated lines in tracked sources. Inspect the reported blocks and the surrounding tests. Check new files separately. Similar text can represent independent evidence.
- Use the actual runners, shard manifest and CI logs to identify expensive setup, repeated process launches, skips and failures. Count collected cases separately from functions, loop iterations and jobs. Record the starting revision and existing failures. Prioritize slow or fragile paths and recent escaped bugs.

## Decide by failure mode

For each proposed cut, identify the observable failure, where it is still detected and what work disappears. Search for node IDs, parametrizations, imports and browser registrations before removal. Retain uncertain cases. Do not prune to a numerical quota.

- Delete tautologies, assertions implied by stronger checks on the same immutable observation and tests for retired behavior with no live callers. Two calls may test replay, caching, or a transition. Compare inputs, timing and side effects first.
- Move repeated setup into a narrow helper or share immutable media bytes. Keep fresh projects, leases, clocks, transports and mutable models where isolation matters. Preserve independent failures and skip boundaries. Avoid wrapping unrelated tests in one loop.
- Put rule variations at the service that owns the decision. Keep distinct UI and tool translation, authorization, stale edits, restart, OS and installed-package proofs. Verify bytes, ordering, identity, saved state or readback where those can fail independently. A fake provider should leave request construction and publication observable.
- Prefer enhancing an existing example. If a test needs a new seam, first try the existing public operation. Remove test-only seams only after checking all callers and public contracts.

## Prove the change

1. Work in small batches. For uncertain redundancy, replay the historical defect or introduce one reversible fault in an isolated copy. Check imports resolve there. Show the retained test fails for the intended reason and passes on correct code. Never corrupt a real workspace or contact paid models for fault injection.
2. Run each affected suite or focused owner and sibling checks. Use pytest with the repository environment, npm test for Web, node --test for Node files and the matching isolated browser fixture for browser journeys. Check the browser manifest when changing registrations. Recollect pytest and verify shard inventory and representative cases under docs/development/validation.md when selection changes. Respect existing skip, release and rerun contracts.
3. Report concrete removals, consolidation, unique proofs retained, commands, failures and unverified areas. Compare timing only under equivalent conditions. Static scan results, coverage percentages and fewer files alone cannot establish equivalent protection or faster PRs. Keep the audit local unless a separate workflow change is requested.
