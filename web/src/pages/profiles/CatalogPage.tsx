import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Page, PageHeader } from '../../ui/index.ts'
import { CatalogTab } from './ProfileLists.tsx'

// Catálogo de perfiles: RRHH lo mantiene; responsables y Dirección lo consultan.
export default function CatalogPage() {
  const { roles } = useAuth()
  return (
    <Page>
      <PageHeader eyebrow="PERFILES DE PUESTO" title="Catálogo de perfiles" />
      <CatalogTab isHr={hasRole(roles, 'rrhh')} />
    </Page>
  )
}
