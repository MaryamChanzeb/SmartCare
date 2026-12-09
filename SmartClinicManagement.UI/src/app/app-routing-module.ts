import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { Login } from './features/auth/login/login';
import { Register } from './features/auth/register/register';
import { ForgotPassword } from './features/auth/forgot-password/forgot-password';
import { ResetPassword } from './features/auth/reset-password/reset-password';
import { Dashboard } from './features/dashboard/dashboard';
import { Department } from './features/departments/department';
import { Users } from './features/users/users';
import { Roles } from './features/roles/roles';
import { Landing } from './features/landing/landing';
import { CheckInDesk } from './features/check-in/check-in';
import { DoctorQueuePage } from './features/queue/queue';
import { Consultation } from './features/consultation/consultation';
import { MyHealth } from './features/my-health/my-health';
import { Reports } from './features/reports/reports';
import { Doctors } from './features/doctors/doctors';
import { DoctorDetails } from './features/doctor-details/doctor-details';
import { DoctorSchedule } from './features/doctor-schedule/doctor-schedule';
import { Patients } from './features/patients/patients';
import { PatientDetails } from './features/patient-details/patient-details';
import { PatientRegistration } from './features/patient-registration/patient-registration';
import { Appointments } from './features/appointments/appointments';
import { MedicalRecords } from './features/medical-records/medical-records';
import { Prescriptions } from './features/prescriptions/prescriptions';
import { Billing } from './features/billing/billing';
import { Payments } from './features/payments/payments';
import { Profile } from './features/profile/profile';
import { FindDoctors } from './features/find-doctors/find-doctors';
import { Unauthorized } from './features/unauthorized/unauthorized';
import { MainLayout } from './layout/main-layout/main-layout';
import { RxWorkspace } from './features/rx/rx';
import { ErBoard } from './features/er/er';
import { PharmacyWorkspace } from './features/pharmacy/pharmacy';

import { AuthGuard } from './core/guards/auth.guard';
import { RoleGuard } from './core/guards/role.guard';

const ADMIN_ONLY = ['Admin', 'SuperAdmin'];
const ADMIN_RECEPTIONIST = ['Admin', 'SuperAdmin', 'Receptionist'];
const ADMIN_RECEPTIONIST_DOCTOR = ['Admin', 'SuperAdmin', 'Receptionist', 'Doctor'];

// Clinical *detail* (prescriptions) stays Doctor/Patient/Admin only.
const MEDICAL_ROLES = ['Admin', 'SuperAdmin', 'Doctor', 'Patient', 'Receptionist'];


const MEDICAL_RECORD_VIEW_ROLES = ['Admin', 'SuperAdmin', 'Doctor', 'Patient', 'Receptionist'];

const BILLING_ROLES = ['Admin', 'SuperAdmin', 'Receptionist', 'Accountant', 'Patient','Doctor'];
const APPOINTMENT_ROLES = ['Admin', 'SuperAdmin', 'Receptionist', 'Doctor', 'Patient'];
const PATIENT_ONLY = ['Patient'];
const RX_ROLES = ['Admin', 'SuperAdmin', 'Doctor'];
const CLINICAL_OPS_ROLES = ['Admin', 'SuperAdmin', 'Doctor', 'Receptionist'];

const routes: Routes = [

  {
    path: '',
    component: Landing,
    pathMatch: 'full'
  },

  {
    path: 'login',
    component: Login
  },

  {
    path: 'register',
    component: Register
  },

  {
    path: 'forgot-password',
    component: ForgotPassword
  },

  {
    path: 'reset-password',
    component: ResetPassword
  },

  {
    path: 'unauthorized',
    component: Unauthorized
  },

  {
    path: '',
    component: MainLayout,
    canActivate: [AuthGuard],

    children: [

      {
        path: 'dashboard',
        component: Dashboard
      },

      {
        path: 'profile',
        component: Profile
      },

      {
        path: 'users',
        component: Users,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_ONLY }
      },

      {
        path: 'departments',
        component: Department,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_ONLY }
      },

      {
        path: 'roles',
        component: Roles,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_ONLY }
      },

      {
        path: 'doctors',
        component: Doctors,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_ONLY }
      },

      {
        path: 'doctors/:doctorId',
        component: DoctorDetails
        // No 'roles' restriction — read-only professional info.
      },

      {
        path: 'doctor-schedule',
        component: DoctorSchedule,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_RECEPTIONIST }
      },

      {
        path: 'find-doctors',
        component: FindDoctors,
        canActivate: [RoleGuard],
        data: { roles: PATIENT_ONLY }
      },

      {
        path: 'patients',
        component: Patients,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_RECEPTIONIST_DOCTOR }
      },

      {
        path: 'patients/:patientId',
        component: PatientDetails,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_RECEPTIONIST_DOCTOR }
      },

      {
        path: 'patient-registration',
        component: PatientRegistration,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_RECEPTIONIST }
      },

      {
        path: 'appointments',
        component: Appointments,
        canActivate: [RoleGuard],
        data: { roles: APPOINTMENT_ROLES }
      },

      {
        path: 'medical-records',
        component: MedicalRecords,
        canActivate: [RoleGuard],
        data: { roles: MEDICAL_RECORD_VIEW_ROLES }
      },

      {
        path: 'prescriptions/:recordId',
        component: Prescriptions,
        canActivate: [RoleGuard],
        data: { roles: MEDICAL_ROLES }
      },

      {
        path: 'billing',
        component: Billing,
        canActivate: [RoleGuard],
        data: { roles: BILLING_ROLES }
      },

      {
        path: 'check-in',
        component: CheckInDesk,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_RECEPTIONIST }
      },

      {
        path: 'queue',
        component: DoctorQueuePage,
        canActivate: [RoleGuard],
        data: { roles: ['Doctor'] }
      },

      {
        path: 'consultation/:appointmentId',
        component: Consultation,
        canActivate: [RoleGuard],
        data: { roles: ['Admin', 'SuperAdmin', 'Doctor'] }
      },

      {
        path: 'my-health',
        component: MyHealth,
        canActivate: [RoleGuard],
        data: { roles: PATIENT_ONLY }
      },

      {
        path: 'reports',
        component: Reports,
        canActivate: [RoleGuard],
        data: { roles: ADMIN_ONLY }
      },

      { path: 'rx', component: RxWorkspace, canActivate: [RoleGuard], data: { roles: RX_ROLES } },
      { path: 'er', component: ErBoard, canActivate: [RoleGuard], data: { roles: CLINICAL_OPS_ROLES } },
      { path: 'pharmacy', component: PharmacyWorkspace, canActivate: [RoleGuard], data: { roles: CLINICAL_OPS_ROLES } },

      {
        path: 'payments',
        component: Payments,
        canActivate: [RoleGuard],
        data: { roles: BILLING_ROLES }
      }

    ]

  },

  {
    path: '**',
    redirectTo: 'login'
  }

];

@NgModule({
  // View Transitions API: smooth cross-fades between Landing, Login and
  // Dashboard (browsers without support simply navigate instantly).
  imports: [RouterModule.forRoot(routes, { enableViewTransitions: true })],
  exports: [RouterModule]
})
export class AppRoutingModule { }
