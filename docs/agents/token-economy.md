# Token economy

Rules for spending an agent's tokens where they buy quality. Detail of `AGENTS.md` section 6,
"Token economy". The pairs below are the owner's choice of 14 December 2026, taken from
Anthropic's documentation and from users' published reports (sources at the end); no eval of
this project's own tasks backs them. `tests/structure/agents.test.ts` holds that every agent
file names its model and effort; the rest is held by review.

## Rules

1. **Model and effort are named at every launch** of a thread, a sub-agent or an agent,
   whatever the subject. Left unsaid, a thread takes those of the last one launched, and a
   sub-agent those of its parent. Every file in `.claude/agents/` states `model:` and
   `effort:`, and the test holds the pairs of the table below.
2. **The pair follows the reasoning the task needs, not its domain.** "It is code, so Opus"
   is not a reason; neither is "it is cheap". Ask: how many unwritten decisions does the task
   take, and what does an error nobody sees cost? Use the grid below.
3. **Quality is not traded for price.** Code built on a weak model and reviewed on a strong one
   costs more than code built right. In doubt between Sonnet and Opus for code, take Opus.
   The reviewers, the full verify before a pull request and the second pass on tier 2 keep
   their pair.
4. **A task of one tool call opens no thread.** The coordinator does it, on its own model: a
   new thread reloads the whole project context to paste one link. The Haiku row below is for
   a precise action of several calls handed to a thread or a sub-agent.
5. **Effort goes down as the work goes down.** Once the pull request is open, watching the
   queue, CI and review events runs at the lowest effort, without being asked; a long CI log is
   read by a sub-agent launched on Haiku, low, with the shell (Explore has none). Raise it
   again only for a fix that needs thought. Keep the model: a switch mid-thread re-reads the
   whole context (an assumption, not measured).
6. **Never pay twice.** Re-run only the failing tests; do not re-run a check that passed on
   unchanged files; read a file once and cite it; subscribe to events rather than poll.

## The grid

| What the task asks | Examples | Model, effort |
| --- | --- | --- |
| One precise action at a known place, of several calls | set a list of CMS texts given word for word, find files, read a long log | Haiku 5.5, low; medium if the action includes a check |
| A scoped change with no design decision | configuration, text keys, translations, a targeted CSS fix, a bug whose cause is known | Sonnet 5.5, medium |
| The default build work, several steps | a feature, a screen from a frozen frame, a route, a fix, following a pull request through a fix | Opus 5.5, medium |
| Work where verification matters | schema, migrations, rights, a status machine, a bug whose cause is unknown | Opus 5.5, high |
| Large ambiguous design, where an error is paid by everything after it | architecture, setting up a design system or a design pass, a root cause nobody finds | Fable 5.2, high (its Claude Code default is medium: set it), with its reason written in the brief |
| Additions to an existing design | a missing state or screen in a frozen canvas | Opus 5.5, medium |

Haiku never writes code, CSS included, and never gives a decision or a review verdict.

## The agents of this repository

| Agent | Model, effort | Why |
| --- | --- | --- |
| `reviewer-risk` | Opus, high | Security, access, migrations, a mutation it replays: where Opus finds clearly more defects than Sonnet |
| `reviewer-conformity` | Opus, high | A gap against the request word for word costs another pull request; it runs once per lot |
| `reviewer-prototype` | Opus, medium | Visual comparison: Opus 5.5 reads screenshots accurately "even at its lowest effort setting"; it runs most often |
| `Explore` | Haiku, low | Replaces Claude Code's built-in Explore by its exact name, so the pair does not depend on the CLI version (users report the built-in on the parent's model; an older CLI pins it to Haiku). It reads only: a long CI log goes to a sub-agent with the shell |

## Signs to raise the level

A session that stops early, skips a file or a check, or reports done without running it moves
one effort level up, then one model up, for that task only.

## Sources

- Anthropic, Choosing a model: Sonnet 5.5 for "bug fixes, targeted code generation", Opus 5.5
  for "multihour autonomous coding agents … complex systems engineering", Haiku 5.5 for
  "subagent tasks". https://platform.claude.com/docs/en/about-claude/models/choosing-a-model
- Anthropic, Effort: per-model levels; Haiku 5.5 at low "more likely to skip a search, stop
  early, or skip a check" in long agent prompts.
  https://platform.claude.com/docs/en/build-with-claude/effort
- Claude Code, Model configuration: every current model defaults to medium; sub-agents
  resolve their model from the session's unless their definition sets one.
  https://code.claude.com/docs/en/model-config
- Anthropic, Optimizing for cost and intelligence: Haiku sub-agents on code cut cost by 32 %
  and the pass rate by about 4 points, about what a lower effort gives.
  https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence
- Users' reports, small samples: Sonnet and Opus equal on short scoped tasks
  (https://wmedia.es/en/tips/claude-code-sonnet-5-5-vs-opus-5-5-benchmark); Opus ahead on
  risky pull request review (https://pondero.ai/coding/guides/claude-sonnet-5-5-vs-opus-5-5/);
  Haiku good for file search, poor for parallel research
  (https://www.aiviolabs.com/en/blog/haiku-5-5-as-a-subagent); Fable at high about four times
  medium's cost (https://wmedia.es/en/tips/claude-code-fable-5-2-effort-level).
- Anthropic, Prompting Claude Opus 5.5: reads charts and screenshots accurately "even at its
  lowest effort setting".
  https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5
- Users' report of an `Explore` agent file overriding the built-in one:
  https://www.developersdigest.tech/blog/claude-code-subagent-model-haiku-explore-2026
- The owner's study of 25 November 2026 and decision of 14 December 2026.
