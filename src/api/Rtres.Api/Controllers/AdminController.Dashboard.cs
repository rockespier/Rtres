using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rtres.Api.Services;
using Rtres.Domain;
using Rtres.Infrastructure.Persistence;

namespace Rtres.Api.Controllers;

/// <summary>Inicio del SuperAdmin: lo que pasa en un mes (tickets, renovaciones por cobrar, gastos e impuestos a pagar).</summary>
public sealed partial class AdminController
{
    public sealed record DashboardTicket(Guid Id, string Code, Guid ClientId, string ClientName, string Title, string Status, DateTime CreatedAt);
    public sealed record DashboardRenewal(Guid Id, Guid ClientId, string ClientName, string ProductName, string? DomainName, decimal? Amount, string Currency, decimal AmountPen, string Status, DateTime DueAt, bool IsManualBilling);
    public sealed record DashboardExpense(Guid Id, string Description, string CategoryName, decimal Amount, string Currency, decimal AmountPen, DateOnly Date, bool Paid);
    /// <summary>IGV y pago a cuenta de la Renta de un periodo tributario; <see cref="DueDate"/> sale del cronograma SUNAT.</summary>
    public sealed record DashboardTax(string Period, decimal IgvPen, decimal RentaPen, decimal TotalPen, DateOnly? DueDate, DateTime? FiledAt);
    public sealed record DashboardDto(string Month, DateOnly Today, List<DashboardTicket> Tickets, List<DashboardRenewal> Renewals, decimal RenewalsTotalPen, List<DashboardExpense> Expenses, decimal ExpensesTotalPen, decimal ExpensesPendingPen, DashboardTax TaxDue, DashboardTax TaxCurrent, string Disclaimer);

    [HttpGet("dashboard")]
    public async Task<ActionResult> Dashboard(int? month, int? year, CancellationToken ct)
    {
        var today = TaxDocumentService.LimaToday(DateTime.UtcNow);
        var m = month ?? today.Month; var y = year ?? today.Year;
        if (m is < 1 or > 12 || y is < 2000 or > 2100) return BadRequest(new { message = "Mes inválido." });
        return Ok(await DashboardAsync(new DateOnly(y, m, 1), today, ct));
    }

    internal async Task<DashboardDto> DashboardAsync(DateOnly from, DateOnly today, CancellationToken ct)
    {
        var to = from.AddMonths(1).AddDays(-1);
        // Mes de Lima: empieza y termina a las 00:00 de Lima (05:00 UTC).
        var startUtc = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(5); var endUtc = to.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddHours(5);

        var tickets = await (from t in db.Tickets
                             join c in db.Clients on t.ClientId equals c.Id
                             where t.CreatedAt >= startUtc && t.CreatedAt < endUtc
                             orderby t.CreatedAt descending
                             select new DashboardTicket(t.Id, t.Code, c.Id, c.CompanyName, t.Title, t.Status.ToString(), t.CreatedAt)).ToListAsync(ct);

        // Lo que entraría si todos renuevan: el próximo cobro (suscripción) o el vencimiento (pago por periodo) que cae en el mes.
        var items = await db.ClientProducts.Include(x => x.Product)
            .Where(x => x.Status != ClientProductStatus.Cancelado && x.Status != ClientProductStatus.Pendiente)
            .Where(x => (x.NextChargeAt ?? x.RenewsAt) >= startUtc && (x.NextChargeAt ?? x.RenewsAt) < endUtc).ToListAsync(ct);
        var clientIds = items.Select(x => x.ClientId).Distinct().ToList();
        var clients = await db.Clients.Where(x => clientIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, ct);
        var igvRate = (await TaxSettingsRow(ct)).IgvRate;
        var renewals = new List<DashboardRenewal>(items.Count);
        foreach (var x in items.OrderBy(x => x.NextChargeAt ?? x.RenewsAt))
        {
            var client = clients.GetValueOrDefault(x.ClientId);
            var currency = x.Product?.Currency ?? "USD";
            var amount = client is null || x.Product is null ? x.NextChargePrice() : x.NextChargeTotal(ClientProductPricing.IgvRateFor(client, x.Product, igvRate));
            var dueAt = (x.NextChargeAt ?? x.RenewsAt)!.Value;
            var amountPen = amount is decimal a ? Math.Round(a * await db.RateToPenAsync(currency, TaxDocumentService.LimaToday(dueAt), ct), 2) : 0m;
            renewals.Add(new DashboardRenewal(x.Id, x.ClientId, client?.CompanyName ?? "(cliente eliminado)", x.Product?.Name ?? "(producto eliminado)", x.DomainName, amount, currency, amountPen, x.Status.ToString(), dueAt, x.IsManualBilling));
        }

        // Gastos del mes, incluidos los recurrentes ya programados: "por pagar" = fecha posterior a hoy (igual que en Gastos).
        var expenses = await db.Expenses.Include(x => x.Category).Where(x => x.Date >= from && x.Date <= to).OrderBy(x => x.Date)
            .Select(x => new DashboardExpense(x.Id, x.Description, x.Category != null ? x.Category.Name : "Sin categoría", x.Amount, x.Currency, x.AmountPen, x.Date, x.Date <= today)).ToListAsync(ct);

        return new DashboardDto(from.ToString("yyyy-MM"), today, tickets, renewals, Math.Round(renewals.Sum(x => x.AmountPen), 2),
            expenses, Math.Round(expenses.Sum(x => x.AmountPen), 2), Math.Round(expenses.Where(x => !x.Paid).Sum(x => x.AmountPen), 2),
            // Lo que se paga en el mes es el periodo anterior (vence según el cronograma); el del mes en curso es una estimación parcial.
            await DashboardTaxAsync(from.AddMonths(-1), ct), await DashboardTaxAsync(from, ct), TaxDisclaimer);
    }

    /// <summary>Mismo cálculo que el reporte de impuestos: IGV con crédito fiscal y saldo a favor; Renta sobre las facturas emitidas.</summary>
    private async Task<DashboardTax> DashboardTaxAsync(DateOnly period, CancellationToken ct)
    {
        var settings = await TaxSettingsRow(ct);
        var end = period.AddMonths(1).AddDays(-1);
        var sales = await SalesAsync(period, end, ct);
        var igv = (await IgvMonthsAsync(end, ct)).Where(x => x.Month == period).Sum(x => x.APagar);
        var renta = sales.Where(x => x.PagoACuenta).Sum(x => x.BasePen) * settings.RentaRate;
        var row = await db.TaxDueDates.FirstOrDefaultAsync(x => x.Period == period, ct);
        return new DashboardTax(period.ToString("yyyy-MM"), Math.Round(igv, 2), Math.Round(renta, 2), Math.Round(igv, 2) + Math.Round(renta, 2), row?.DueFor(settings.Ruc, settings.IsGoodTaxpayer), row?.FiledAt);
    }
}
