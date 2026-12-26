import { describe, expect, it } from 'vitest'
import { MARCOS } from './marcos'

describe('MARCOS', () => {
  it('tem de 15 a 20 marcos em ordem, cada um com fonte', () => {
    expect(MARCOS.length).toBeGreaterThanOrEqual(15)
    expect(MARCOS.length).toBeLessThanOrEqual(20)
    for (const m of MARCOS) {
      expect(m.data).toMatch(/^\d{4}(-\d{2}-\d{2})?$/)
      expect(m.fonte.nome).not.toBe('')
      expect(new URL(m.fonte.url).protocol).toBe('https:')
    }
    expect(MARCOS.map((m) => m.data)).toEqual(MARCOS.map((m) => m.data).sort())
  })
})
