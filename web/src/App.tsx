import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider.tsx'
import { AppShell } from './layout/AppShell.tsx'
import { HomePage } from './pages/HomePage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { PageSkeleton } from './ui/index.ts'

// Las pantallas de cada módulo se descargan al entrar en ellas; mientras, se ve el esqueleto de la página.
const AbsencesLayout = lazy(() => import('./pages/absences/AbsencesLayout.tsx'))
const AbsenceReviewPage = lazy(() => import('./pages/absences/ReviewPage.tsx'))
const AbsenceBalancesPage = lazy(() => import('./pages/absences/BalancesPage.tsx'))
const AbsencesPage = lazy(() => import('./pages/absences/AbsencesPage.tsx'))
const AnnouncementsPage = lazy(() => import('./pages/announcements/AnnouncementsPage.tsx'))
const AnnouncementDetailPage = lazy(() => import('./pages/announcements/AnnouncementDetailPage.tsx'))
const AnnouncementFormPage = lazy(() => import('./pages/announcements/AnnouncementFormPage.tsx'))
const DocumentsPage = lazy(() => import('./pages/documents/DocumentsPage.tsx'))
const DirectoryPage = lazy(() => import('./pages/directory/DirectoryPage.tsx'))
const OrgChartPage = lazy(() => import('./pages/orgchart/OrgChartPage.tsx'))
const FaqPage = lazy(() => import('./pages/faqs/FaqPage.tsx'))
const CalendarPage = lazy(() => import('./pages/calendar/CalendarPage.tsx'))
const ComplaintsPage = lazy(() => import('./pages/complaints/ComplaintsPage.tsx'))
const ComplaintDetailPage = lazy(() => import('./pages/complaints/ComplaintDetailPage.tsx'))
const PublicComplaintsPage = lazy(() => import('./pages/complaints/PublicComplaintsPage.tsx'))
const EmployeeFilePage = lazy(() => import('./pages/admin/EmployeeFilePage.tsx'))
const EmployeeFormPage = lazy(() => import('./pages/admin/EmployeeFormPage.tsx'))
const EmployeesLayout = lazy(() => import('./pages/admin/EmployeesLayout.tsx'))
const EmployeesListPage = lazy(() => import('./pages/admin/EmployeesListPage.tsx'))
const MyFilePage = lazy(() => import('./pages/admin/MyFilePage.tsx'))
const HolidaysPage = lazy(() => import('./pages/admin/HolidaysPage.tsx'))
const HiringLayout = lazy(() => import('./pages/hiring/HiringLayout.tsx'))
const HiringMinePage = lazy(() => import('./pages/hiring/MinePage.tsx'))
const HiringNewPage = lazy(() => import('./pages/hiring/NewPage.tsx'))
const HiringReviewPage = lazy(() => import('./pages/hiring/ReviewPage.tsx'))
const HiringOpenPage = lazy(() => import('./pages/hiring/OpenPage.tsx'))
const HiringDetailPage = lazy(() => import('./pages/hiring/DetailPage.tsx'))
const HiringCandidatePage = lazy(() => import('./pages/hiring/CandidatePage.tsx'))
const HiringAddCandidatePage = lazy(() => import('./pages/hiring/AddCandidatePage.tsx'))
const OnboardingPage = lazy(() => import('./pages/onboarding/OnboardingPage.tsx'))
const OnboardingMaterialFormPage = lazy(() => import('./pages/onboarding/MaterialFormPage.tsx'))
const ProfilesLayout = lazy(() => import('./pages/profiles/ProfilesLayout.tsx'))
const ProfilesCatalogPage = lazy(() => import('./pages/profiles/CatalogPage.tsx'))
const MyProfilePage = lazy(() => import('./pages/profiles/MyProfilePage.tsx'))
const ProfileDetailPage = lazy(() => import('./pages/profiles/ProfileDetailPage.tsx'))
const ProfileFormPage = lazy(() => import('./pages/profiles/ProfileFormPage.tsx'))
const TerminationsLayout = lazy(() => import('./pages/terminations/TerminationsLayout.tsx'))
const TerminationsMinePage = lazy(() => import('./pages/terminations/MinePage.tsx'))
const TerminationsNewPage = lazy(() => import('./pages/terminations/NewPage.tsx'))
const TerminationsReviewPage = lazy(() => import('./pages/terminations/ReviewPage.tsx'))
const TerminationsDebtsPage = lazy(() => import('./pages/terminations/DebtsPage.tsx'))
const TerminationsItPage = lazy(() => import('./pages/terminations/ItPage.tsx'))
const TerminationsDetailPage = lazy(() => import('./pages/terminations/DetailPage.tsx'))
const TimesheetLayout = lazy(() => import('./pages/timesheet/TimesheetLayout.tsx'))
const TimesheetPage = lazy(() => import('./pages/timesheet/TimesheetPage.tsx'))
const WeekPage = lazy(() => import('./pages/timesheet/WeekPage.tsx'))
const TeamPage = lazy(() => import('./pages/timesheet/team/TeamPage.tsx'))
const PayrollPage = lazy(() => import('./pages/timesheet/payroll/PayrollPage.tsx'))

// Página de prueba del motor de aprobaciones: solo existe en desarrollo.
const ApprovalsDemoPage = import.meta.env.DEV ? lazy(() => import('./pages/dev/ApprovalsDemoPage.tsx')) : null

function AuthenticatedApp() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route
            path="parte-horas"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <TimesheetLayout />
              </Suspense>
            }
          >
            <Route index element={<TimesheetPage />} />
            <Route path="semana" element={<WeekPage />} />
            <Route path="equipo" element={<TeamPage />} />
            <Route path="nomina" element={<PayrollPage />} />
          </Route>
          <Route
            path="vacaciones"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AbsencesLayout />
              </Suspense>
            }
          >
            <Route index element={<AbsencesPage />} />
            <Route path="solicitudes" element={<AbsenceReviewPage />} />
            <Route path="saldos" element={<AbsenceBalancesPage />} />
          </Route>
          <Route
            path="contratacion"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <HiringLayout />
              </Suspense>
            }
          >
            <Route path="mias" element={<HiringMinePage />} />
            <Route path="nueva" element={<HiringNewPage />} />
            <Route path="revision" element={<HiringReviewPage />} />
            <Route path="abiertas" element={<HiringOpenPage />} />
            <Route path=":id" element={<HiringDetailPage />} />
            <Route path=":id/candidatos/nuevo" element={<HiringAddCandidatePage />} />
            <Route path=":id/candidatos/:linkId" element={<HiringCandidatePage />} />
          </Route>
          <Route
            path="bajas"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <TerminationsLayout />
              </Suspense>
            }
          >
            <Route path="mias" element={<TerminationsMinePage />} />
            <Route path="nueva" element={<TerminationsNewPage />} />
            <Route path="revision" element={<TerminationsReviewPage />} />
            <Route path="adeudos" element={<TerminationsDebtsPage />} />
            <Route path="it" element={<TerminationsItPage />} />
            <Route path=":id" element={<TerminationsDetailPage />} />
          </Route>
          <Route
            path="empleados"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <EmployeesLayout />
              </Suspense>
            }
          >
            <Route path="mi-ficha" element={<MyFilePage />} />
            <Route path="lista" element={<EmployeesListPage />} />
            <Route path="nuevo" element={<EmployeeFormPage />} />
            <Route path=":id" element={<EmployeeFilePage />} />
            <Route path=":id/editar" element={<EmployeeFormPage />} />
          </Route>
          <Route
            path="perfiles"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <ProfilesLayout />
              </Suspense>
            }
          >
            <Route path="mi-perfil" element={<MyProfilePage />} />
            <Route path="catalogo" element={<ProfilesCatalogPage />} />
            <Route path="nuevo" element={<ProfileFormPage />} />
            <Route path=":id" element={<ProfileDetailPage />} />
            <Route path=":id/editar" element={<ProfileFormPage />} />
          </Route>
          <Route
            path="comunicados"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AnnouncementsPage />
              </Suspense>
            }
          />
          <Route
            path="comunicados/nuevo"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AnnouncementFormPage />
              </Suspense>
            }
          />
          <Route
            path="comunicados/:id"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AnnouncementDetailPage />
              </Suspense>
            }
          />
          <Route
            path="comunicados/:id/editar"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <AnnouncementFormPage />
              </Suspense>
            }
          />
          <Route
            path="documentos"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <DocumentsPage />
              </Suspense>
            }
          />
          <Route
            path="directorio"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <DirectoryPage />
              </Suspense>
            }
          />
          <Route
            path="organigrama"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <OrgChartPage />
              </Suspense>
            }
          />
          <Route
            path="preguntas"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <FaqPage />
              </Suspense>
            }
          />
          <Route
            path="calendario"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <CalendarPage />
              </Suspense>
            }
          />
          <Route
            path="configuracion/festivos"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <HolidaysPage />
              </Suspense>
            }
          />
          <Route
            path="onboarding"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <OnboardingPage />
              </Suspense>
            }
          />
          <Route
            path="onboarding/materiales/nuevo"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <OnboardingMaterialFormPage />
              </Suspense>
            }
          />
          <Route
            path="onboarding/materiales/:id"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <OnboardingMaterialFormPage />
              </Suspense>
            }
          />
          <Route
            path="buzon"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <ComplaintsPage />
              </Suspense>
            }
          />
          <Route
            path="buzon/:id"
            element={
              <Suspense fallback={<PageSkeleton />}>
                <ComplaintDetailPage />
              </Suspense>
            }
          />
          {ApprovalsDemoPage && (
            <Route
              path="dev/aprobaciones"
              element={
                <Suspense fallback={<PageSkeleton />}>
                  <ApprovalsDemoPage />
                </Suspense>
              }
            />
          )}
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  )
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Pública y sin sesión: no pasa por AuthProvider ni consulta /api/me. */}
        <Route
          path="buzon-anonimo"
          element={
            <Suspense fallback={<div className="h-dvh bg-bg" aria-busy="true" />}>
              <PublicComplaintsPage />
            </Suspense>
          }
        />
        <Route path="*" element={<AuthenticatedApp />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
