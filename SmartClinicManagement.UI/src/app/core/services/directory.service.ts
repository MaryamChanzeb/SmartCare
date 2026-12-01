import { Injectable } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, shareReplay } from 'rxjs/operators';

import { UserService } from './user.service';
import { DoctorService } from './doctor.service';
import { PatientService } from './patient.service';
import { UserModel } from '../models/user.model';
import { DoctorModel } from '../models/doctor.model';
import { PatientModel } from '../models/patient.model';

export interface Directory {
  users: UserModel[];
  doctors: DoctorModel[];
  patients: PatientModel[];
  patientName(id: number | null | undefined): string;
  doctorName(id: number | null | undefined): string;
  doctor(id: number | null | undefined): DoctorModel | undefined;
  patientUser(id: number | null | undefined): UserModel | undefined;
}

// One cached load of users + doctors + patients, used by the workflow pages
// to turn IDs into names. Each list is already scoped by the API to what the
// caller may see. Call refresh() after creating users/patients.
@Injectable({ providedIn: 'root' })
export class DirectoryService {

  private cache$?: Observable<Directory>;

  constructor(
    private users: UserService,
    private doctors: DoctorService,
    private patients: PatientService
  ) { }

  load(): Observable<Directory> {
    if (!this.cache$) {
      this.cache$ = forkJoin({
        users: this.users.getAllUsers().pipe(catchError(() => of([] as UserModel[]))),
        doctors: this.doctors.getAllDoctors().pipe(catchError(() => of([] as DoctorModel[]))),
        patients: this.patients.getAllPatients().pipe(catchError(() => of([] as PatientModel[])))
      }).pipe(
        map(({ users, doctors, patients }) => this.build(users, doctors, patients)),
        shareReplay(1)
      );
    }
    return this.cache$;
  }

  refresh(): void {
    this.cache$ = undefined;
  }

  private build(users: UserModel[], doctors: DoctorModel[], patients: PatientModel[]): Directory {
    const userById = new Map(users.map(u => [u.userID, u]));
    const doctorById = new Map(doctors.map(d => [d.doctorID, d]));
    const patientById = new Map(patients.map(p => [p.patientID, p]));

    const fullName = (u?: UserModel) => u ? `${u.firstName} ${u.lastName}`.trim() : '';

    return {
      users, doctors, patients,
      patientName: id => {
        const p = id != null ? patientById.get(id) : undefined;
        return fullName(p ? userById.get(p.userID) : undefined) || (id != null ? `Patient #${id}` : '—');
      },
      doctorName: id => {
        const d = id != null ? doctorById.get(id) : undefined;
        const n = fullName(d ? userById.get(d.userID) : undefined);
        return n ? `Dr. ${n}` : (id != null ? `Doctor #${id}` : '—');
      },
      doctor: id => (id != null ? doctorById.get(id) : undefined),
      patientUser: id => {
        const p = id != null ? patientById.get(id) : undefined;
        return p ? userById.get(p.userID) : undefined;
      }
    };
  }
}

// Local yyyy-MM-dd (not UTC) — matches the API's DateOnly values.
export function localDate(d: Date = new Date()): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
