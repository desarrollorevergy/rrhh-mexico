import { Page, PageHeader } from '../../ui/index.ts'
import { MyProfileTab } from './ProfileLists.tsx'

// «Mi perfil de puesto»: el perfil del puesto de quien consulta, para cualquier colaborador.
export default function MyProfilePage() {
  return (
    <Page>
      <PageHeader eyebrow="PERFILES DE PUESTO" title="Mi perfil de puesto" />
      <div>
        <MyProfileTab />
      </div>
    </Page>
  )
}
