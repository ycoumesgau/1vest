# Critical path

Rules that keep a workstream moving while it waits on others, the design session above all.
Detail of `AGENTS.md` section 6 and `docs/external-workstreams.md` section 4. No check
enforces them; review holds them. They are the owner's (13 December 2026), after workstreams
waited two to three hours for a design answer at each step.

## Rules

1. **Ask the design once you are sure of what you ask, and ask it in one go.** At the start
   of a workstream or of a run of screens, read each screen against the PRD and the frames.
   Every screen, state or kit part that is analysed and still undrawn goes
   into one `needs-design` issue, listed with its states, its nearest frames and what it
   blocks. Do not ask one state per step.
2. **Not before.** Anticipate with measure: a screen whose behaviour is not yet settled
   (the PRD leaves a point open, a contract or a product decision is pending, the analysis is
   not done) is not asked yet. A drawing asked too early is redrawn once the need changes,
   which costs more than the wait. Ask it, in a second batch, as soon as it is settled.
3. **Build while the design draws.** Code what is drawn, and the core, the contract and the
   tests of what is not. An undrawn screen or state is never invented: it stays out of the
   interface (hidden, not stubbed) until its frame is copied. Then pull `main` and finish it.
4. **No button that ends in an error.** An action the user cannot take is explained before
   the click (disabled with its reason, or not offered), from the same coherence checks the
   server runs. If the design draws no such state, it goes into the batch of rule 1.
5. **One session in sequence beats two in parallel** when the steps share files (a service,
   the seed, a migration's journal, a screen) or when the second step needs the first one's
   context: the conflicts and the re-reading cost more than the parallel time saves. Split
   into parallel sessions only steps that touch disjoint files.
6. **Waiting costs nothing.** Once only a merge, CI or a design answer is awaited, the
   session runs at its lowest effort (`docs/agents/token-economy.md`, rule 5) and works on
   what does not depend on the answer.
