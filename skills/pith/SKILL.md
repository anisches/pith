---
name: pith
description: Keep lean durable memory across Pi context compaction. Use when decisions, blockers, or next steps must survive after the transcript is compacted away.
---

# Pith — lean memory across compaction

**Pith** is the essential core of a session after the chat bark is stripped.

## Rules

1. Prefer a short durable ledger over stuffing the context window.
2. Only persist what cannot be re-derived from the repo: decisions + why, blockers, goals, next steps, key file paths.
3. Never dump full transcripts, tool outputs, or casual chat into pith.
4. Keep each pith entry lean — under ~200 lines total for a project when possible.
5. On compaction, assume the transcript dies. Anything important must already be in pith or written to the repo.

## Sections (when writing pith)

```markdown
## Goals
- ...

## Decisions
- Decision — rationale

## Open loops
- Claimed / not verified yet

## Files
- path/to/file — why it matters

## Next
- Immediate next step for the following turn
```

## Commands

- `/pith` — show current project pith
- `/pith extract` — force an extract from the current branch (without compacting)
- `/pith clear` — wipe project pith (confirm first)

## Anti-patterns

- Fat auto-memory that loads every session and rots
- Self-critique theater without durable evidence
- Treating "I said I fixed it" as proof (that's verification, not pith)
