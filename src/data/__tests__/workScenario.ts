/** Heures de travail et heure du rendez-vous : mêmes règles attendues en démo et sur Supabase. */
import { expect } from 'vitest'
import type { DataStore } from '../types'

export async function workScenario(store: DataStore) {
  // heure du rendez-vous sur le devis
  const q = await store.createQuote()
  await store.saveQuote({ ...q, moveDate: '2027-01-14', moveTime: '09:30', moveEndTime: '' })
  const saved = await store.getQuote(q.id)
  expect(saved?.moveTime).toBe('09:30')
  expect(saved?.moveEndTime).toBe('')
  expect((await store.listQuotes()).find((x) => x.id === q.id)?.moveTime).toBe('09:30')

  // saisie d'équipe : une ligne par employé
  const created = await store.createWorkEntries(
    ['Marc', 'Léa'].map((name, i) => ({ date: '2027-01-14', employeeId: `e${i}`, employeeName: name, start: '08:00', end: '17:00', breakMinutes: 60, quoteId: q.id })),
  )
  expect(created).toHaveLength(2)
  expect(created[0]?.start).toBe('08:00')
  expect((await store.listQuoteWorkEntries(q.id)).map((e) => e.employeeName).sort()).toEqual(['Léa', 'Marc'])

  const first = created[0]!
  await store.saveWorkEntry({ ...first, end: '16:30', note: 'Départ anticipé' })
  expect((await store.getWorkEntry(first.id))?.end).toBe('16:30')

  await expect(store.createWorkEntries([{ date: '2027-01-14', employeeId: 'e0', start: '17:00', end: '08:00' }])).rejects.toThrow(/après le début/)
  await expect(store.saveWorkEntry({ ...first, start: '08:00', end: '09:00', breakMinutes: 90 })).rejects.toThrow(/pause/)

  await store.deleteWorkEntry(first.id)
  expect(await store.getWorkEntry(first.id)).toBeNull()
  return created[1]!
}
