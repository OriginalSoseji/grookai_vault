# Contract Checkpoint Index

## REPOSITORY_RECONCILIATION_PROJECT_20260901_V1

Status: INITIATED

Date: 2026-09-01

Scope: Preservation-first branch and worktree reconciliation into a fresh-main candidate, with no deletion or production mutation

File: `docs/checkpoints/contracts/REPOSITORY_RECONCILIATION_PROJECT_20260901_V1.md`

## CONTRACT_RUNTIME_LAYER_V1

Status: ACTIVE  
Date: 2026-04-23  
Scope: Contract runtime enforcement, scope validation, quarantine, post-write proof  
File: `docs/checkpoints/contracts/CONTRACT_RUNTIME_LAYER_V1.md`

## AUTHORITY_CONVERGENCE_POSTMORTEM_V1

Status: COMPLETE  
Date: 2026-04-23  
Scope: Runtime authority convergence and hidden authority containment  
File: `docs/checkpoints/contracts/AUTHORITY_CONVERGENCE_POSTMORTEM_V1.md`

## GROOKAI_EXECUTION_CONTRACT_V1

On 2026-12-16 the founder established the [execution directive](../../contracts/GROOKAI_EXECUTION_CONTRACT_V1.md)
for commercial delivery and Pokémon completeness. The [contract index](../../CONTRACT_INDEX.md)
marks it Active. Use the [existing handoff procedure](../../ops/GROOKAI_OPERATOR_PLAYBOOK_V1.md)
with the current owners and exclusive pricing publisher.

The operator copy matches the supplied SHA-256
`ee5f9aaf395cbb5057b769532b6a7422d4a221bb2f013c018170317b5e512fef`.
The existing assignment selector checks this digest separately from its 92
technical bindings. Local review and the isolated `test_execution.py` suite
covered altered instructions and missing specialist guidance. These checks
establish local adoption only. Open sessions and other machines require their
own instruction reload or scoped handoff. No release or production authority changed.
