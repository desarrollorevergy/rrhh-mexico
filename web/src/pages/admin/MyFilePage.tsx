import { Page, PageHeader } from '../../ui/index.ts'
import { MyFileTab } from './MyFileTab.tsx'

// «Mi ficha»: el expediente propio, para cualquier colaborador.
export default function MyFilePage() {
  return (
    <Page>
      <PageHeader eyebrow="FICHA DE EMPLEADO" title="Mi ficha" />
      <div>
        <MyFileTab />
      </div>
    </Page>
  )
}
