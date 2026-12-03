import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { isHr, OnboardingError, type MaterialInput, type MoveDirection } from './rules.js'

// Onboarding (módulo 05). Etapa 1: catálogo de materiales, solo RRHH.

export interface OnboardingMaterial {
  id: number
  title: string
  description: string | null
  url: string
  /** null = general, para todos los puestos. */
  jobProfileId: number | null
  jobProfileTitle: string | null
  departmentName: string | null
  sortOrder: number
  isActive: boolean
  createdAt: Date
  updatedAt: Date
}

export interface MaterialProfileOption {
  id: number
  title: string
  departmentName: string
}

interface Viewer {
  email: string
  roles: readonly Role[]
}

const COLUMNS = `
  m.id, m.title, m.description, m.url, m.job_profile_id AS jobProfileId,
  jp.title AS jobProfileTitle, d.name AS departmentName,
  m.sort_order AS sortOrder, m.is_active AS isActive, m.created_at AS createdAt, m.updated_at AS updatedAt`

const JOINS = `
  FROM onboarding_materials AS m
  LEFT JOIN job_profiles AS jp ON jp.id = m.job_profile_id
  LEFT JOIN departments AS d ON d.id = jp.department_id`

/** Mismo grupo: los generales (perfil NULL) o los de un mismo perfil. */
const SAME_GROUP = '((job_profile_id IS NULL AND @profileId IS NULL) OR job_profile_id = @profileId)'

function requireHr(roles: readonly Role[]): void {
  if (!isHr(roles)) throw new OnboardingError(403, 'Solo RRHH administra los materiales de onboarding')
}

export function createOnboardingService(db: DbConfig) {
  async function loadById(id: number): Promise<OnboardingMaterial> {
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query<OnboardingMaterial>(`SELECT ${COLUMNS} ${JOINS} WHERE m.id = @id`)
    const row = result.recordset[0]
    if (!row) throw new OnboardingError(404, 'Material no encontrado')
    return row
  }

  /** El perfil debe existir y estar activo, salvo que sea el que el material ya tenía. */
  async function ensureProfile(profileId: number | null, currentProfileId?: number | null): Promise<void> {
    if (profileId === null || profileId === currentProfileId) return
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('id', sql.Int, profileId)
      .query<{ n: number }>('SELECT COUNT(*) AS n FROM job_profiles WHERE id = @id AND is_active = 1')
    if (!result.recordset[0]?.n) throw new OnboardingError(400, 'El perfil de puesto no existe o está inactivo')
  }

  /** Siguiente posición al final del grupo. */
  async function nextOrder(request: sql.Request, profileId: number | null): Promise<number> {
    const result = await request
      .input('profileId', sql.Int, profileId)
      .query<{ next: number }>(`SELECT ISNULL(MAX(sort_order), -1) + 1 AS next FROM onboarding_materials WHERE ${SAME_GROUP}`)
    return result.recordset[0]!.next
  }

  /** Catálogo completo (activos e inactivos): generales primero, luego por perfil, en su orden. */
  async function listMaterials(viewer: Viewer): Promise<OnboardingMaterial[]> {
    requireHr(viewer.roles)
    const pool = await getPool(db)
    const result = await pool.request().query<OnboardingMaterial>(`
      SELECT ${COLUMNS} ${JOINS}
      ORDER BY CASE WHEN m.job_profile_id IS NULL THEN 0 ELSE 1 END, jp.title, d.name, m.job_profile_id, m.sort_order, m.id`)
    return result.recordset
  }

  return {
    listMaterials,

    /** Perfiles de puesto activos para elegir a quién va dirigido un material. */
    async materialOptions(viewer: Viewer): Promise<{ jobProfiles: MaterialProfileOption[] }> {
      requireHr(viewer.roles)
      const pool = await getPool(db)
      const result = await pool.request().query<MaterialProfileOption>(`
        SELECT jp.id, jp.title, d.name AS departmentName
        FROM job_profiles AS jp JOIN departments AS d ON d.id = jp.department_id
        WHERE jp.is_active = 1
        ORDER BY jp.title, d.name`)
      return { jobProfiles: result.recordset }
    },

    async getMaterial(viewer: Viewer, id: number): Promise<OnboardingMaterial> {
      requireHr(viewer.roles)
      return loadById(id)
    },

    async createMaterial(viewer: Viewer, input: MaterialInput): Promise<OnboardingMaterial> {
      requireHr(viewer.roles)
      await ensureProfile(input.jobProfileId)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      const transaction = new sql.Transaction(pool)
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE)
      try {
        const order = await nextOrder(new sql.Request(transaction), input.jobProfileId)
        const result = await new sql.Request(transaction)
          .input('title', sql.NVarChar(150), input.title)
          .input('description', sql.NVarChar(1000), input.description)
          .input('url', sql.NVarChar(1000), input.url)
          .input('profileId', sql.Int, input.jobProfileId)
          .input('order', sql.Int, order)
          .input('isActive', sql.Bit, input.isActive)
          .input('createdBy', sql.Int, actor?.id ?? null)
          .query<{ id: number }>(`
            INSERT INTO onboarding_materials (title, description, url, job_profile_id, sort_order, is_active, created_by)
            OUTPUT INSERTED.id
            VALUES (@title, @description, @url, @profileId, @order, @isActive, @createdBy)`)
        await transaction.commit()
        return loadById(result.recordset[0]!.id)
      } catch (error) {
        await transaction.rollback()
        throw error
      }
    },

    /** Si cambia de grupo (general ↔ perfil), pasa al final del grupo nuevo. */
    async updateMaterial(viewer: Viewer, id: number, input: MaterialInput): Promise<OnboardingMaterial> {
      requireHr(viewer.roles)
      const current = await loadById(id)
      await ensureProfile(input.jobProfileId, current.jobProfileId)
      const pool = await getPool(db)
      const transaction = new sql.Transaction(pool)
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE)
      try {
        const order =
          input.jobProfileId === current.jobProfileId
            ? current.sortOrder
            : await nextOrder(new sql.Request(transaction), input.jobProfileId)
        await new sql.Request(transaction)
          .input('id', sql.Int, id)
          .input('title', sql.NVarChar(150), input.title)
          .input('description', sql.NVarChar(1000), input.description)
          .input('url', sql.NVarChar(1000), input.url)
          .input('profileId', sql.Int, input.jobProfileId)
          .input('order', sql.Int, order)
          .input('isActive', sql.Bit, input.isActive)
          .query(`
            UPDATE onboarding_materials
            SET title = @title, description = @description, url = @url, job_profile_id = @profileId,
                sort_order = @order, is_active = @isActive, updated_at = SYSUTCDATETIME()
            WHERE id = @id`)
        await transaction.commit()
        return loadById(id)
      } catch (error) {
        await transaction.rollback()
        throw error
      }
    },

    /** Sube o baja un puesto dentro de su grupo. En los extremos no hace nada. */
    async moveMaterial(viewer: Viewer, id: number, direction: MoveDirection): Promise<OnboardingMaterial[]> {
      requireHr(viewer.roles)
      const current = await loadById(id)
      const pool = await getPool(db)
      const transaction = new sql.Transaction(pool)
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE)
      try {
        const group = await new sql.Request(transaction)
          .input('profileId', sql.Int, current.jobProfileId)
          .query<{ id: number }>(`SELECT id FROM onboarding_materials WHERE ${SAME_GROUP} ORDER BY sort_order, id`)
        const ids = group.recordset.map((row) => row.id)
        const index = ids.indexOf(id)
        const target = direction === 'up' ? index - 1 : index + 1
        if (index >= 0 && target >= 0 && target < ids.length) {
          ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
          // Se renumera todo el grupo (0, 1, 2…) para que el orden quede limpio.
          for (const [position, materialId] of ids.entries()) {
            await new sql.Request(transaction)
              .input('id', sql.Int, materialId)
              .input('order', sql.Int, position)
              .query('UPDATE onboarding_materials SET sort_order = @order WHERE id = @id')
          }
        }
        await transaction.commit()
      } catch (error) {
        await transaction.rollback()
        throw error
      }
      return listMaterials(viewer)
    },

    async removeMaterial(viewer: Viewer, id: number): Promise<{ outcome: 'deleted' }> {
      requireHr(viewer.roles)
      await loadById(id)
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, id).query('DELETE FROM onboarding_materials WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type OnboardingService = ReturnType<typeof createOnboardingService>
