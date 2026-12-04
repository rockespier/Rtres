using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Rtres.Api.Controllers;
using Rtres.Domain;
using Rtres.Infrastructure.Persistence;

namespace Rtres.Api.Tests;

public class AdminDashboardTests
{
    static readonly DateOnly November = new(2026, 11, 1);
    static readonly DateOnly Today = new(2026, 11, 15);

    [Fact]
    public async Task Month_lists_tickets_renewals_expenses_and_taxes()
    {
        using var db = TestData.Db(out var seed);
        seed.Ticket.CreatedAt = new DateTime(2026, 11, 3, 15, 0, 0, DateTimeKind.Utc);
        // Creado el 31/10 a las 23:00 de Lima (04:00 UTC del 1/11): es de octubre.
        db.Tickets.Add(new Ticket { Code = "RT-1", ClientId = seed.Client.Id, ProjectId = seed.Project.Id, Title = "Viejo", CreatedAt = new DateTime(2026, 11, 1, 4, 0, 0, DateTimeKind.Utc) });

        var product = new Product { Name = "Hosting", Type = ProductType.Hosting, BillingCycle = BillingCycle.Anual, BasePrice = 100m, Currency = "PEN" };
        db.Add(product);
        db.ClientProducts.AddRange(
            new ClientProduct { ClientId = seed.Client.Id, ProjectId = seed.Project.Id, ProductId = product.Id, Status = ClientProductStatus.PorVencer, BillingCycle = BillingCycle.Anual, RenewsAt = new DateTime(2026, 11, 20, 5, 0, 0, DateTimeKind.Utc) },
            new ClientProduct { ClientId = seed.Client.Id, ProjectId = seed.Project.Id, ProductId = product.Id, Status = ClientProductStatus.Activo, BillingCycle = BillingCycle.Anual, RenewsAt = new DateTime(2026, 12, 20, 5, 0, 0, DateTimeKind.Utc) },
            new ClientProduct { ClientId = seed.Client.Id, ProjectId = seed.Project.Id, ProductId = product.Id, Status = ClientProductStatus.Cancelado, BillingCycle = BillingCycle.Anual, RenewsAt = new DateTime(2026, 11, 10, 5, 0, 0, DateTimeKind.Utc) });

        db.Expenses.AddRange(
            new Expense { Description = "VPS", CategoryId = ExpenseCategoryIds.Hosting, Amount = 40m, AmountPen = 40m, Date = new DateOnly(2026, 11, 5) },
            new Expense { Description = "Contador", CategoryId = ExpenseCategoryIds.Hosting, Amount = 60m, AmountPen = 60m, Date = new DateOnly(2026, 11, 28) },
            new Expense { Description = "Octubre", CategoryId = ExpenseCategoryIds.Hosting, Amount = 99m, AmountPen = 99m, Date = new DateOnly(2026, 10, 28) });

        // Factura de octubre (S/ 1000 + IGV): se paga en noviembre.
        var payment = db.PaymentTransactions.Add(new PaymentTransaction { ClientId = seed.Client.Id, PayPalOrderIdOrSubscriptionId = "x", Amount = 1180m, Currency = "PEN", AmountPen = 1180m, Status = "COMPLETED", Method = PaymentMethods.Transferencia, CreatedAt = new DateTime(2026, 10, 10, 17, 0, 0, DateTimeKind.Utc) }).Entity;
        db.TaxDocuments.Add(new TaxDocument { ClientId = seed.Client.Id, PaymentTransactionId = payment.Id, Type = TaxDocumentType.Factura, Series = "E001", Number = 1, IssueDate = new DateOnly(2026, 10, 10), Currency = "PEN", BaseAmount = 1000m, IgvAmount = 180m, TotalAmount = 1180m });
        db.SaveChanges();

        var dto = await Admin(db).DashboardAsync(November, Today, CancellationToken.None);

        Assert.Equal("RT-108", Assert.Single(dto.Tickets).Code);
        var renewal = Assert.Single(dto.Renewals);
        Assert.Equal((100m, "PEN", "PorVencer"), (renewal.Amount, renewal.Currency, renewal.Status));
        Assert.Equal((100m, 60m), (dto.ExpensesTotalPen, dto.ExpensesPendingPen));
        Assert.Equal(("2026-10", 180m, 100m), (dto.TaxDue.Period, dto.TaxDue.IgvPen, dto.TaxDue.RentaPen));
        Assert.Equal(0m, dto.TaxCurrent.TotalPen);
    }

    [Fact]
    public async Task Invalid_month_is_rejected()
    {
        using var db = TestData.Db(out _);
        Assert.IsType<BadRequestObjectResult>(await Admin(db).Dashboard(13, 2026, CancellationToken.None));
    }

    private static AdminController Admin(RtresDbContext db) =>
        new(db, null!, null!, ClientOnboardingTests.AccessEmail(db, new FakeEmail()), PayPalPaymentTests.TaxDocuments(db), null!, new FakeNotifications()) { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() } };
}
