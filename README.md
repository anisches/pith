# pith

**The essential core after the bark is stripped.**

A [Pi](https://github.com/earendil-works/pi) package that keeps **lean memory across context compaction**.

When Pi compacts a session, the transcript dies. Decisions, blockers, and next steps vanish. Pith extracts only what must survive — a small durable ledger — and injects it back after compaction and on new sessions.

> Scope: **memory that survives compaction only.** Not multi-agent, not verification, not a full second brain.

## Why "pith"

In botany, **pith** is the soft core of a stem. Strip the bark and outer layers; the pith remains. Same idea for agent context: strip the chat flood, keep the core.

## Install

```bash
# from git
pi install git:github.com/anisches/pith

# local (dev)
pi install /absolute/path/to/pith
```

Then enable resources if needed:

```bash
pi config
```

## What it does

| Hook | Behavior |
|------|----------|
| `session_before_compact` | Score conversation → write lean pith → optionally shape compaction summary |
| `session_start` | Load last pith for this project into context |
| `/pith` | Show current pith / force extract / clear |

### What gets kept (lean)

- Goals in flight
- Decisions + **why**
- Blockers / open loops
- Files that matter (paths only)
- Next steps for the next turn

### What does **not** get kept

- Full chat transcripts
- Tool dumps
- Casual back-and-forth
- Anything the model can re-derive from the repo

Target: **small** (hundreds of lines max, not 200k of self-written memory).

## Status

Scaffold `0.1.0` — extension + skill layout ready. Extraction quality and storage format will harden next.

## Package layout

```
pith/
  package.json          # pi-package manifest
  extensions/pith.ts    # compaction + session hooks
  skills/pith/SKILL.md  # agent-facing discipline for lean memory
```

## License

MIT
