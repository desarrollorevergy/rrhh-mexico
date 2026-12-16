// Organigrama: estructura en árbol a partir del responsable de cada ficha activa. Funciones puras.

export interface OrgPerson {
  id: number
  fullName: string
  jobTitle: string | null
  department: string | null
  email: string | null
  workPhone: string | null
  /** Responsable activo; null si no tiene. */
  supervisorId: number | null
}

export interface OrgIndex {
  byId: Map<number, OrgPerson>
  /** Personas a cargo directas de cada uno, por nombre. */
  reportsOf: Map<number, OrgPerson[]>
  /** Sin responsable y con gente a cargo: la cima de cada rama. */
  roots: OrgPerson[]
  /** Sin responsable y sin nadie a cargo: fuera de toda rama. */
  loose: OrgPerson[]
}

export function indexPeople(people: OrgPerson[]): OrgIndex {
  const byId = new Map(people.map((person) => [person.id, person]))
  const reportsOf = new Map<number, OrgPerson[]>()
  for (const person of people) {
    if (person.supervisorId === null || !byId.has(person.supervisorId)) continue
    const list = reportsOf.get(person.supervisorId) ?? []
    list.push(person)
    reportsOf.set(person.supervisorId, list)
  }
  const tops = people.filter((person) => person.supervisorId === null || !byId.has(person.supervisorId))
  return {
    byId,
    reportsOf,
    roots: tops.filter((person) => reportsOf.has(person.id)),
    loose: tops.filter((person) => !reportsOf.has(person.id)),
  }
}

/** Cadena de responsabilidad, de la cima hasta el responsable directo (sin la persona). */
export function chainOf(index: OrgIndex, id: number): OrgPerson[] {
  const chain: OrgPerson[] = []
  const seen = new Set<number>([id])
  let current = index.byId.get(id)?.supervisorId ?? null
  while (current !== null && !seen.has(current)) {
    const boss = index.byId.get(current)
    if (!boss) break
    chain.unshift(boss)
    seen.add(current)
    current = boss.supervisorId
  }
  return chain
}

/** Todas las personas por debajo de `id`, a cualquier nivel. */
export function descendantsOf(index: OrgIndex, id: number): Set<number> {
  const found = new Set<number>()
  const pending = [id]
  while (pending.length > 0) {
    for (const report of index.reportsOf.get(pending.pop()!) ?? []) {
      if (found.has(report.id)) continue
      found.add(report.id)
      pending.push(report.id)
    }
  }
  return found
}

/** Quita acentos y mayúsculas para buscar «garcia» y encontrar «García». */
export const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
