# SmartCare API — container image for Render / Railway / Azure / any Docker host.
# Build from the repository root:  docker build -t smartcare-api .
#
# Configure with environment variables (never bake secrets into the image):
#   ConnectionStrings__DefaultConnection = Server=...;Port=...;Database=...;User=...;Password=...;SslMode=Required;
#   Jwt__Key                             = a long random secret (32+ chars)
#   Cors__AllowedOrigins__0              = https://your-app.vercel.app
#   EmailSettings__SenderEmail / __Username / __Password / __LoginUrl  (optional)

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Restore first (cached layer) — only the backend projects are needed.
COPY SmartClinicManagement.Domain/SmartClinicManagement.Domain.csproj SmartClinicManagement.Domain/
COPY SmartClinicManagement.Application/SmartClinicManagement.Application.csproj SmartClinicManagement.Application/
COPY SmartClinicManagement.Persistence/SmartClinicManagement.Persistence.csproj SmartClinicManagement.Persistence/
COPY SmartClinicManagement.Infrastructure/SmartClinicManagement.Infrastructure.csproj SmartClinicManagement.Infrastructure/
COPY SmartClinicManagement.API/SmartClinicManagement.API.csproj SmartClinicManagement.API/
RUN dotnet restore SmartClinicManagement.API/SmartClinicManagement.API.csproj

COPY SmartClinicManagement.Domain/ SmartClinicManagement.Domain/
COPY SmartClinicManagement.Application/ SmartClinicManagement.Application/
COPY SmartClinicManagement.Persistence/ SmartClinicManagement.Persistence/
COPY SmartClinicManagement.Infrastructure/ SmartClinicManagement.Infrastructure/
COPY SmartClinicManagement.API/ SmartClinicManagement.API/
RUN dotnet publish SmartClinicManagement.API/SmartClinicManagement.API.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
COPY --from=build /app/publish .

# Plain HTTP inside the container; the host (Render etc.) terminates HTTPS.
ENV ASPNETCORE_ENVIRONMENT=Production \
    ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "SmartClinicManagement.API.dll"]
