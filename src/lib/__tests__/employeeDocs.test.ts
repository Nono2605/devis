import { describe, expect, it } from 'vitest'
import { DOC_MAX_BYTES, docFileProblem, docMimeType, formatBytes, safeFileName } from '../employeeDocs'

describe('documents des employés', () => {
  it('type d’après le navigateur ou l’extension', () => {
    expect(docMimeType({ type: 'application/pdf', name: 'x' })).toBe('application/pdf')
    expect(docMimeType({ type: '', name: 'photo.JPG' })).toBe('image/jpeg')
    expect(docMimeType({ type: 'application/octet-stream', name: 'scan.pdf' })).toBe('application/pdf')
  })
  it('refuse les formats inconnus, les fichiers trop lourds et vides', () => {
    expect(docFileProblem({ type: 'application/pdf', name: 'a.pdf', size: 10 })).toBeNull()
    expect(docFileProblem({ type: 'text/plain', name: 'a.txt', size: 10 })).toMatch(/Format/)
    expect(docFileProblem({ type: 'application/pdf', name: 'a.pdf', size: DOC_MAX_BYTES + 1 })).toMatch(/trop lourd/)
    expect(docFileProblem({ type: 'application/pdf', name: 'a.pdf', size: 0 })).toMatch(/vide/)
  })
  it('noms de fichiers sûrs et tailles lisibles', () => {
    expect(safeFileName('Fiche de salaire – Janvier 2027 (Léa).PDF')).toBe('fiche-de-salaire-janvier-2027-lea.pdf')
    expect(safeFileName('???')).toBe('document')
    expect([formatBytes(500), formatBytes(2048), formatBytes(3 * 1024 * 1024), formatBytes(1.5 * 1024 * 1024)]).toEqual(['500 o', '2 Ko', '3 Mo', '1.5 Mo'])
  })
})
