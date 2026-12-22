import type { EmployeeDocument } from '../types'

/** Types de fichiers acceptés (mêmes que le stockage « employee-docs ») */
export const DOC_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp']
export const DOC_MAX_BYTES = 15 * 1024 * 1024
/** Pour <input accept> */
export const DOC_ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,' + DOC_MIME_TYPES.join(',')

const BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  webp: 'image/webp',
}

/** Type du fichier : celui donné par le navigateur, sinon d'après l'extension (iPhone : parfois vide) */
export function docMimeType(file: { type?: string; name?: string }): string {
  if (file.type && DOC_MIME_TYPES.includes(file.type)) return file.type
  const ext = /\.([a-z0-9]+)$/i.exec(file.name ?? '')?.[1]?.toLowerCase() ?? ''
  return BY_EXT[ext] ?? file.type ?? ''
}

/** Problème du fichier, ou null s'il est accepté */
export function docFileProblem(file: { type?: string; name?: string; size: number }): string | null {
  if (!DOC_MIME_TYPES.includes(docMimeType(file))) return 'Format non accepté : PDF ou photo (JPEG, PNG, HEIC) seulement.'
  if (file.size > DOC_MAX_BYTES) return `Fichier trop lourd (${formatBytes(file.size)}) : 15 Mo au plus.`
  if (file.size === 0) return 'Fichier vide.'
  return null
}

/** Nom de fichier sûr pour le chemin de stockage : « Contrat Marc.pdf » → « contrat-marc.pdf » */
export function safeFileName(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/-+\./g, '.')
    .replace(/^-+|-+$/g, '')
    .slice(-60)
  return base || 'document'
}

/** Chemin : « <employé>/<id>-<nom> » */
export const docPath = (employeeId: string, id: string, name: string) => `${employeeId}/${id}-${safeFileName(name)}`

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`
  return `${(n / 1024 / 1024).toFixed(1).replace('.0', '')} Mo`
}

/** Plus récent d'abord : date du document, sinon date d'ajout */
export const byDocDate = (a: EmployeeDocument, b: EmployeeDocument) =>
  (b.docDate || b.createdAt.slice(0, 10)).localeCompare(a.docDate || a.createdAt.slice(0, 10)) || b.createdAt.localeCompare(a.createdAt)
