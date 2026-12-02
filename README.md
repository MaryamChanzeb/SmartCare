# SmartCare – Clinic Operations & Patient Care Platform

SmartCare connects the whole patient journey into one workflow:

**Registration → Appointment → Check-in → Consultation → Medical Record → Prescription → Billing → Payment**

Each clinic role works through its own dashboard:

| Role | What they do |
|---|---|
| Admin | Users, roles, departments, doctors, clinic-wide reports |
| Receptionist | Patient registration, slot booking, check-in desk, bills & payments |
| Doctor | Live patient queue, consultation with full visit history, prescriptions |
| Patient | Book appointments, view health record, print prescriptions, view bills |



## Tech stack

- **Backend:** ASP.NET Core Web API (.NET 10), clean architecture (API → Application → Domain → Infrastructure/Persistence), Generic Repository + Unit of Work
- **Frontend:** Angular 22, Bootstrap 5, Chart.js (ng2-charts)
- **Database:** MySQL 8 with Entity Framework Core (Pomelo provider)
- **Auth:** JWT with role-based access control

## Workflow rules

- **Appointments:** Booked → Confirmed → Checked-In → Completed, or → Cancelled. Overlapping bookings for a doctor or patient are rejected.
- **Bills:** Generated → Pending → Paid, or → Partially Paid → Paid. Overpayment is rejected.
- **Visit:** completing a consultation creates the medical record, prescriptions and the bill in one transaction.

---

## Running locally

### Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download)
- [Node.js 22+](https://nodejs.org/) and npm
- MySQL 8 with a database named `UserManagementDb`

### 1. Configure secrets

The API reads passwords and keys from `SmartClinicManagement.API/appsettings.Local.json`, which is git-ignored. Create it from the template:

```bash
cd SmartClinicManagement.API
cp appsettings.Local.example.json appsettings.Local.json
```

Then fill in your MySQL password, a random JWT key (32+ characters) and, optionally, a Gmail address and [app password](https://myaccount.google.com/apppasswords) for email notifications.

### 2. Start the API

```bash
cd SmartClinicManagement.API
dotnet run --launch-profile https
```

- API: `https://localhost:7006`
- Swagger: `https://localhost:7006/swagger`

On first start the API applies a small, additive schema upgrade (see `SmartClinicManagement.Persistence/Schema/SchemaUpgrader.cs`). To apply it by hand instead, run `SmartClinicManagement.Persistence/Scripts/2026-12-workflow-upgrade.sql`.

The upgrade also adds **foreign keys** between users, patients, doctors, appointments, medical records, prescriptions, bills and payments, so a record can never point at a patient or doctor that doesn't exist. If your database already contains such broken rows, the API logs a `WARNING` naming the affected table and skips that key. Run `SmartClinicManagement.Persistence/Scripts/2026-12-repair-orphaned-records.sql` once and restart the API. The script repairs what it can and moves the rest into `orphan_*` archive tables; nothing is permanently deleted.

If the browser warns about the HTTPS certificate, run `dotnet dev-certs https --trust` once.

### 3. Start the frontend

```bash
cd SmartClinicManagement.UI
npm install
npm start
```

Open **http://localhost:50704**. The landing page is at `/`, and sign-in is at `/login`.

> Use `localhost`, not `127.0.0.1`. The API's CORS policy only allows `http://localhost:50704`.

### Production build

```bash
cd SmartClinicManagement.UI
npm run build          # output in dist/
dotnet build SmartCare.sln
```

## Deployment

SmartCare has three parts, and each needs its own host:

| Part | Where | Notes |
|---|---|---|
| Angular frontend | **Vercel** | Root directory `SmartClinicManagement.UI`; `vercel.json` sets the build command, output folder and SPA routing |
| .NET API | A Docker host such as **Render** | Vercel cannot run .NET; build with the root `Dockerfile` |
| MySQL 8 | A managed MySQL such as **Aiven** or **Railway** | Import your schema and data with `mysqldump` |

Configuration is passed as environment variables, never committed:

- **Vercel:** `API_URL=https://<your-api-host>/api` (read at build time by `scripts/set-env.mjs`)
- **API host:**
  - `ConnectionStrings__DefaultConnection`
  - `Jwt__Key`
  - `Cors__AllowedOrigins__0=https://<your-app>.vercel.app`
  - optional `Cors__AllowedOrigins__1=https://*.vercel.app` for preview deployments
  - `EmailSettings__*` for email

## Project structure

```
SmartCare.sln
SmartClinicManagement.API/            Controllers, Program.cs, configuration
SmartClinicManagement.Application/    DTOs, interfaces, workflow rules
SmartClinicManagement.Domain/         Entities
SmartClinicManagement.Infrastructure/ Services, repositories, JWT, email
SmartClinicManagement.Persistence/    DbContext, schema upgrade
SmartClinicManagement.UI/             Angular app
```
