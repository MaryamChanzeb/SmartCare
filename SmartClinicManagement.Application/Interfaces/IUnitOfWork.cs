using SmartClinicManagement.Application.Interfaces;

namespace SmartClinicManagement.Application.Interfaces;

public interface IUnitOfWork
{
    IGenericRepository<T> Repository<T>() where T : class;

    Task<int> SaveChangesAsync();

    // Groups several SaveChangesAsync calls into one all-or-nothing unit
    // (used by the consultation workflow). Disposing without Commit rolls back.
    Task<IUnitOfWorkTransaction> BeginTransactionAsync();
}

public interface IUnitOfWorkTransaction : IAsyncDisposable
{
    Task CommitAsync();
}