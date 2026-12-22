import { beforeEach, describe, expect, it } from 'vitest'
import { createLocalStore } from '../local'

beforeEach(() => {
  const m = new Map<string, string>()
  globalThis.localStorage = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
})

const file = (name: string, type: string, text = '%PDF-1.4 test') => Object.assign(new Blob([text], { type }), { name })

describe('documents des employés en mode démo', () => {
  it('ajout, liste par employé, ouverture, suppression', async () => {
    const store = createLocalStore()
    const contrat = await store.addEmployeeDocument('e1', file('Contrat Marc.pdf', 'application/pdf'), { kind: 'contrat', title: '', docDate: '2026-03-01' })
    expect([contrat.title, contrat.mimeType, contrat.filePath]).toEqual(['Contrat Marc.pdf', 'application/pdf', `e1/${contrat.id}-contrat-marc.pdf`])
    // iPhone : type parfois vide, reconnu d'après l'extension
    const fiche = await store.addEmployeeDocument('e1', file('IMG_0001.HEIC', '', 'x'), { kind: 'salaire', title: 'Fiche janvier', docDate: '2027-01-31' })
    expect(fiche.mimeType).toBe('image/heic')
    await store.addEmployeeDocument('e2', file('a.pdf', 'application/pdf'), { kind: 'autre', title: 'Permis', docDate: '' })

    expect((await store.listEmployeeDocuments('e1')).map((d) => d.title)).toEqual(['Fiche janvier', 'Contrat Marc.pdf'])
    expect(await store.listEmployeeDocuments()).toHaveLength(3)
    expect(await store.employeeDocumentUrl(contrat.filePath)).toMatch(/^data:application\/pdf;base64,/)

    await expect(store.addEmployeeDocument('e1', file('virus.exe', 'application/x-msdownload'), { kind: 'autre', title: '', docDate: '' })).rejects.toThrow(
      /Format non accepté/,
    )
    await expect(store.addEmployeeDocument('e1', file('vide.pdf', 'application/pdf', ''), { kind: 'autre', title: '', docDate: '' })).rejects.toThrow(/vide/)

    await store.deleteEmployeeDocument(contrat.id)
    expect((await store.listEmployeeDocuments('e1')).map((d) => d.id)).toEqual([fiche.id])
    await expect(store.employeeDocumentUrl(contrat.filePath)).rejects.toThrow(/introuvable/)
  })
})
