namespace SmartClinicManagement.Application.Common;

// Single source of truth for the state machines described in the proposal.
//
// Appointment:  (Available slot) → Booked → Confirmed → Checked-In → Completed
//               Booked/Confirmed/Checked-In → Cancelled
// "Booked" is stored as "Scheduled" — the value the existing database rows
// and UI already use — so nothing that reads that status breaks.
public static class AppointmentStatus
{
    public const string Booked = "Scheduled";
    public const string Confirmed = "Confirmed";
    public const string CheckedIn = "CheckedIn";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";

    private static readonly Dictionary<string, string[]> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        [Booked] = new[] { Confirmed, Cancelled },
        [Confirmed] = new[] { CheckedIn, Cancelled },
        [CheckedIn] = new[] { Completed, Cancelled },
        [Completed] = Array.Empty<string>(),
        [Cancelled] = Array.Empty<string>()
    };

    // Statuses that still hold a slot in the doctor's calendar.
    public static readonly string[] Active = { Booked, Confirmed, CheckedIn };

    public static bool IsKnown(string status) => Allowed.ContainsKey(status);

    public static bool CanTransition(string from, string to)
    {
        if (string.Equals(from, to, StringComparison.OrdinalIgnoreCase))
            return true;

        // Legacy/unknown statuses in old rows may move into the workflow
        // rather than being stuck forever.
        if (!Allowed.TryGetValue(from, out var next))
            return IsKnown(to);

        return next.Contains(to, StringComparer.OrdinalIgnoreCase);
    }

    public static void EnsureTransition(string from, string to)
    {
        if (!IsKnown(to))
            throw new WorkflowException($"'{to}' is not a valid appointment status.");

        if (!CanTransition(from, to))
            throw new WorkflowException(
                $"An appointment cannot move from '{Display(from)}' to '{Display(to)}'.");
    }

    public static bool IsFinal(string status) =>
        string.Equals(status, Completed, StringComparison.OrdinalIgnoreCase) ||
        string.Equals(status, Cancelled, StringComparison.OrdinalIgnoreCase);

    public static string Display(string status) => status switch
    {
        Booked => "Booked",
        CheckedIn => "Checked-In",
        _ => status
    };
}

// Billing: Generated → Pending → Paid, or Generated/Pending → Partially Paid → Paid.
public static class BillStatus
{
    public const string Generated = "Generated";
    public const string Pending = "Pending";
    public const string PartiallyPaid = "PartiallyPaid";
    public const string Paid = "Paid";

    public static readonly string[] Unpaid = { Generated, Pending, PartiallyPaid };

    // Derives the bill status from how much has actually been paid.
    public static string FromAmounts(string current, decimal total, decimal paid)
    {
        if (total > 0 && paid >= total) return Paid;
        if (paid > 0) return PartiallyPaid;
        return current == Generated ? Generated : Pending;
    }
}

// Clinic configuration (opening hours and slot length), bound from the
// "Clinic" section of appsettings.json.
public class ClinicSettings
{
    public string Name { get; set; } = "SmartCare Clinic";
    public string OpeningTime { get; set; } = "09:00";
    public string ClosingTime { get; set; } = "17:00";
    public int SlotMinutes { get; set; } = 30;
}
