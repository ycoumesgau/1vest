import type { IPAPhoneme } from '@mistralai/mistralai/models/components'

/**
 * How the voice says words it would otherwise swallow (Voxtral 3's phoneme hints, case-sensitive,
 * HTTP only). The owner, 1 December 2026 (#374): « je », never « j'peux »; the French has to be
 * impeccable. Each word maps to its IPA phones, from Mistral's closed inventory
 * (typed, so that a phone Mistral would refuse fails the type check, not the voice).
 */
export const PRONUNCIATIONS: Record<string, IPAPhoneme[]> = {
  je: ['ʒ', 'ə'],
  Je: ['ʒ', 'ə'],
}
