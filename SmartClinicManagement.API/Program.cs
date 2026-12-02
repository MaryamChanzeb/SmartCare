using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using SmartClinicManagement.Application.Common;
using SmartClinicManagement.Application.Interfaces;
using SmartClinicManagement.Application.Services;
using SmartClinicManagement.Infrastructure.Authentication;
using SmartClinicManagement.Infrastructure.Repositories;
using SmartClinicManagement.Infrastructure.Services;
using SmartClinicManagement.Infrastructure.UnitOfWork;
using SmartClinicManagement.Persistence.Context;
using System.Text;
using SmartClinicManagement.Infrastructure.Configuration;


var builder = WebApplication.CreateBuilder(args);

// Real secrets (DB password, JWT key, SMTP app password) live in
// appsettings.Local.json, which is git-ignored. Copy
// appsettings.Local.example.json to create it. Environment variables
// still override it (e.g. ConnectionStrings__DefaultConnection).
builder.Configuration
    .AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true)
    .AddEnvironmentVariables();
builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddDbContext<ApplicationDbContext>(options =>
{
    var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");

    options.UseMySql(
        connectionString,
        ServerVersion.AutoDetect(connectionString));
});
builder.Services.AddScoped(typeof(IGenericRepository<>),
                           typeof(GenericRepository<>));
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();
builder.Services.AddScoped<IUserService, UserService>();

builder.Services.AddScoped<IDepartmentService, DepartmentService>();
builder.Services.AddScoped<IRoleService, RoleService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IPasswordRepository, PasswordRepository>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<IActivityService, ActivityService>();
builder.Services.AddScoped<IRoleActivityService, RoleActivityService>();
builder.Services.AddScoped<IPermissionService, PermissionService>();
builder.Services.AddScoped<IDoctorService, DoctorService>();
builder.Services.AddScoped<IPatientService, PatientService>();
builder.Services.AddScoped<IAppointmentService, AppointmentService>();
builder.Services.AddScoped<IMedicalRecordService, MedicalRecordService>();
builder.Services.AddScoped<IPrescriptionService, PrescriptionService>();
builder.Services.AddScoped<IBillingService, BillingService>();
builder.Services.AddScoped<IPaymentService, PaymentService>();
builder.Services.AddScoped<IAuditService, AuditService>();

// Workflow additions (consultation, record-level access, clinic hours).
builder.Services.AddScoped<IClinicAccessService, ClinicAccessService>();
builder.Services.AddScoped<IConsultationService, ConsultationService>();
builder.Services.Configure<ClinicSettings>(
    builder.Configuration.GetSection("Clinic"));
builder.Services.Configure<EmailSettings>(
    builder.Configuration.GetSection("EmailSettings"));
builder.Services.AddScoped<IEmailService, EmailService>();
builder.Services.Configure<JwtSettings>(
    builder.Configuration.GetSection("Jwt"));
var jwtSettings = builder.Configuration
    .GetSection("Jwt")
    .Get<JwtSettings>();

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,

            ValidIssuer = jwtSettings!.Issuer,
            ValidAudience = jwtSettings.Audience,

            IssuerSigningKey = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(jwtSettings.Key)),

            ClockSkew = TimeSpan.Zero
        };
    });
// Allowed browser origins: the local dev server plus any deployed
// frontends from configuration, e.g. on the host:
//   Cors__AllowedOrigins__0=https://smartcare.vercel.app
//   Cors__AllowedOrigins__1=https://*.vercel.app   (preview deployments)
var corsOrigins = new List<string>
{
    "http://localhost:50704",
    "https://localhost:50704",
    // `npm start` serves on 127.0.0.1, which is a different origin.
    "http://127.0.0.1:50704"
};
corsOrigins.AddRange(
    (builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>())
        .Select(o => o.Trim().TrimEnd('/'))
        .Where(o => o.Length > 0));

bool IsAllowedOrigin(string origin)
{
    foreach (var allowed in corsOrigins)
    {
        if (string.Equals(allowed, origin, StringComparison.OrdinalIgnoreCase))
            return true;

        // "https://*.vercel.app" matches https://anything.vercel.app
        var star = allowed.IndexOf("://*.", StringComparison.Ordinal);
        if (star > 0 &&
            Uri.TryCreate(origin, UriKind.Absolute, out var uri) &&
            origin.StartsWith(allowed[..(star + 3)], StringComparison.OrdinalIgnoreCase) &&
            uri.Host.EndsWith(allowed[(star + 4)..], StringComparison.OrdinalIgnoreCase))
            return true;
    }
    return false;
}

builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularClient", policy =>
    {
        policy
            .SetIsOriginAllowed(IsAllowedOrigin)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});
builder.Services.AddAuthorization();

builder.Services.AddScoped<IJwtService, JwtService>();

var app = builder.Build();

// Apply the additive workflow schema changes (new nullable columns and
// extended status enum) if this database doesn't have them yet. A failure
// is logged but never stops the API from starting.
using (var scope = app.Services.CreateScope())
{
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("SchemaUpgrader");
    try
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await SmartClinicManagement.Persistence.Schema.SchemaUpgrader.UpgradeAsync(
            db, message => logger.LogInformation("{Message}", message));
    }
    catch (Exception ex)
    {
        logger.LogError(ex,
            "Schema upgrade failed. Run SmartClinicManagement.Persistence/Scripts/2026-12-workflow-upgrade.sql manually.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// Turns any unhandled exception  into a clean JSON response instead of an
// empty/raw HTTP 500, so the Angular UI's error handlers can always read
// error.error.message. This does not change behavior for successful
// requests or for exceptions controllers already catch themselves.
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (Exception ex)
    {
        var logger = context.RequestServices
            .GetRequiredService<ILoggerFactory>()
            .CreateLogger("GlobalExceptionHandler");

        // Business-rule violations are expected outcomes: return their
        // message so the user knows what to fix. Anything else stays a
        // generic 500 so internal details never leak.
        var (status, message) = ex switch
        {
            WorkflowException w => (StatusCodes.Status400BadRequest, w.Message),
            AccessDeniedException a => (StatusCodes.Status403Forbidden, a.Message),
            _ => (StatusCodes.Status500InternalServerError,
                  "An unexpected error occurred while processing your request.")
        };

        if (status == StatusCodes.Status500InternalServerError)
            logger.LogError(ex, "Unhandled exception on {Path}", context.Request.Path);
        else
            logger.LogInformation("{Path}: {Message}", context.Request.Path, ex.Message);

        if (!context.Response.HasStarted)
        {
            // Not Response.Clear(): that also wipes the CORS headers already
            // added for this request, and the browser would then hide the
            // error body from the Angular app.
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/json";

            await context.Response.WriteAsJsonAsync(new { message });
        }
    }
});


app.UseHttpsRedirection();
app.UseCors("AngularClient");
app.UseAuthentication();

app.UseAuthorization();

app.MapControllers();
app.Run();