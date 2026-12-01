using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace SmartClinicManagement.API.Extensions;

public static class ClaimsPrincipalExtensions
{
    // The JWT "sub" claim is mapped to NameIdentifier by the JWT handler;
    // both are checked so this works with either mapping.
    public static int GetUserId(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue(ClaimTypes.NameIdentifier)
                  ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub);

        return int.TryParse(raw, out var id) ? id : 0;
    }

    public static string? GetRole(this ClaimsPrincipal user) =>
        user.FindFirstValue(ClaimTypes.Role);

    public static bool HasRole(this ClaimsPrincipal user, params string[] roles) =>
        roles.Any(r => string.Equals(user.GetRole(), r, StringComparison.OrdinalIgnoreCase));
}

// Role groups used by [Authorize(Roles = ...)] — matches the Angular route guards.
public static class RoleGroups
{
    public const string Admin = "Admin,SuperAdmin";
    public const string Front = "Admin,SuperAdmin,Receptionist";
    public const string Clinical = "Admin,SuperAdmin,Doctor";
}
