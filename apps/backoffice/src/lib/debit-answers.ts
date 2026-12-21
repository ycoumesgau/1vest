/**
 * The bank's answers « Simuler un prélèvement » offers for one debit (#897, D3 v205
 * `BO-80-prelevement-etats`), as `core` takes them: a planned debit is collected or rejected,
 * its delay cannot pass before it is collected; a collected one, within its delay, is cleared or
 * rejected, not collected again. Each with the key of its line, said whether it applies or not.
 */
export function debitAnswers(state: 'planned' | 'collected') {
  return state === 'planned'
    ? ([
        { answer: 'debit_collected', off: false, note: 'bo.sim.debit.planned.collected' },
        { answer: 'debit_cleared', off: true, note: 'bo.sim.debit.planned.cleared' },
        { answer: 'debit_rejected', off: false, note: 'bo.sim.debit.planned.rejected' },
      ] as const)
    : ([
        { answer: 'debit_collected', off: true, note: 'bo.sim.debit.collected.collected' },
        { answer: 'debit_cleared', off: false, note: 'bo.sim.debit_cleared.note' },
        { answer: 'debit_rejected', off: false, note: 'bo.sim.debit_rejected.note' },
      ] as const)
}
