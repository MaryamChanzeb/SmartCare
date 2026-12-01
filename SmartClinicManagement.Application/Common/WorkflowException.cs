namespace SmartClinicManagement.Application.Common;

// Thrown when a request breaks a business/workflow rule (invalid status
// transition, conflicting booking, overpayment, ...). The global exception
// handler in Program.cs turns it into a 400 with the message intact, so the
// UI can show the user exactly what went wrong instead of a generic 500.
// It derives from Exception, so any existing `catch (Exception)` still works.
public class WorkflowException : Exception
{
    public WorkflowException(string message) : base(message) { }
}

// Thrown when the caller is authenticated but not allowed to touch a
// specific record (e.g. a patient reading another patient's history).
// Mapped to 403 by the global exception handler.
public class AccessDeniedException : Exception
{
    public AccessDeniedException(string message = "You do not have access to this record.")
        : base(message) { }
}
