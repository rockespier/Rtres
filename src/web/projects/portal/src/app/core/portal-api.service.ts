import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { PortalUiService } from './portal-ui.service';

export interface DashboardSummary {
  activeProducts: number;
  expiringSoon: number;
  openTickets: number;
  nextPaymentAmount: number | null;
}

export interface ProductDto { id: string; type: string; name: string; billingCycle: string; basePrice: number | null; currency: string; description?:string|null; isActive?:boolean; taxDocumentType?:TaxDocumentType; igvRate?:number; category?:string|null; tags?:string|null; allowsTickets?:boolean; }
/** Repo de GitHub de un proyecto; `label` es el nombre que ve el cliente (ej. "Web", "API"). */
export interface ProjectRepositoryDto { id: string; owner: string; name: string; label?: string | null; isDefault: boolean; }
export interface ProjectDto { id: string; name: string; slug: string; repositories: ProjectRepositoryDto[]; }
export type PaymentMethod = 'PayPal'|'Transferencia';
export type BankAccountType = 'Ahorros'|'Corriente';
/** Cuenta de Rtres para pagos por transferencia. approxAmount: monto aproximado en la moneda de la cuenta si difiere de la del producto. */
export interface BankAccountDto { id:string; bankName:string; holder:string; currency:string; type:BankAccountType; accountNumber:string; cci:string|null; isActive:boolean; sortOrder:number; approxAmount?:number|null; }
export type BankAccountRequest = Omit<BankAccountDto,'id'|'sortOrder'|'approxAmount'>;
export interface BankTransferInfo { instructions:string; amount:number|null; currency:string; includesIgv?:boolean; years?:number; accounts?:BankAccountDto[]; }
export interface PaymentMethodsDto { payPal:boolean; bankTransfer:boolean; }
export type TransferReportStatus = 'Pendiente'|'Aprobado'|'Rechazado';
export interface TransferReportSummary { id:string; status:TransferReportStatus; createdAt:string; rejectionReason:string|null; }
export interface TransferReportDto { id:string; clientId:string; company:string; clientProductId:string; product:string; domainName:string|null; productCurrency:string; amount:number; currency:string; paidAt:string; operationNumber:string|null; years:number; account:string|null; hasReceipt:boolean; receiptContentType:string|null; status:TransferReportStatus; rejectionReason:string|null; createdAt:string; reviewedAt:string|null; }
/** Años que se pueden pagar de una vez en productos anuales (igual que ClientProductPricing.MaxPrepaidYears). */
export const PREPAID_YEARS = [1, 2, 3, 4, 5];
export interface ClientAccessDto { clientName: string; email: string; temporaryPassword: string; emailSent: boolean; }

export interface ClientProductApiDto {
  id: string;
  projectId: string;
  status: string;
  renewsAt: string | null;
  nextChargeAt: string | null;
  lastBackupAt: string | null;
  price: number | null;
  /** Negativo = recargo. */
  discount?: number | null;
  discountEndsAt?: string | null;
  /** IGV que se suma a este producto (0 si no aplica): los precios son sin IGV. */
  appliedIgvRate?: number | null;
  priceLabelOverride: string | null;
  domainName: string | null;
  billingCycle: string;
  isManualBilling: boolean;
  payPalSubscriptionId?: string | null;
  /** Último pago por transferencia reportado (en revisión o rechazado); null si no hay o ya se aprobó. */
  transferReport?: TransferReportSummary | null;
  product: ProductDto;
  project: ProjectDto;
}

export type TicketType = 'Bug' | 'Funcionalidad' | 'Requerimiento';
export type TicketStatus = 'Abierto' | 'EnProgreso' | 'Resuelto' | 'Publicado' | 'Cerrado';

export interface TicketDto {
  id: string;
  code: string;
  projectId: string;
  type: TicketType;
  status: TicketStatus;
  title: string;
  description: string;
  currentBehavior: string | null;
  expectedBehavior: string | null;
  stepsToReproduce: string | null;
  environment: string | null;
  acceptanceCriteria: string | null;
  estimatedImpact: string | null;
  createdAt: string;
  updatedAt: string;
  githubIssueNumber: number | null;
  githubIssueUrl: string | null;
}

export interface TicketAttachmentDto { id: string; fileName: string; contentType: string; sizeBytes: number; }
export interface TicketDetailDto { ticket: TicketDto; projectName: string; componentName: string | null; createdByName: string | null; attachments: TicketAttachmentDto[]; comments: TicketCommentDto[]; }
export interface TicketCommentDto { id: string; body: string; fromGithub: boolean; authorName: string | null; createdAt: string; }
export interface AdminTicketDto { id:string; code:string; clientId:string; projectId:string; type:TicketType; status:TicketStatus; title:string; description:string; createdAt:string; updatedAt:string; githubIssueNumber:number|null; githubIssueUrl:string|null; client:{id:string;name:string}; project:{id:string;name:string}; managedIn:'GitHub'|'Portal'; }
export interface AdminTicketsPage { items:AdminTicketDto[]; page:number; totalPages:number; }

export interface TicketsPage { items: TicketDto[]; page: number; totalPages: number; }

export interface CreateTicketRequest {
  projectId: string;
  type: TicketType;
  title: string;
  description: string;
  currentBehavior?: string;
  expectedBehavior?: string;
  stepsToReproduce?: string;
  environment?: string;
  acceptanceCriteria?: string;
  estimatedImpact?: string;
  repositoryId?: string;
  clientProductId?: string;
}
/** Aviso de la campana: `data` trae los mismos valores que el email (code, title, product, amount…). */
export interface PortalNotificationDto { id:string; clientId:string; company:string|null; type:string; forStaff:boolean; createdAt:string; unread:boolean; data:Record<string,string>; }
export interface TeamUserDto { id:string; name:string; email:string; role:'Cliente'|'Admin'; isActive:boolean; area:string|null; jobTitle:string|null; managerId:string|null; }
export interface AdminClientDto { id:string; companyName:string; isActive:boolean; requiresTaxDocument:boolean; activeProducts:number; expiringProducts:number; expiredProducts:number; openTickets:number; }
export interface PaymentTransactionDto { id:string; createdAt:string; product:string; clientName:string; amount:number; currency:string; status:string; internalCode:string|null; }
export interface AdminClientDetailDto { id:string; companyName:string; contactName:string; email:string; phone:string|null; preferredLanguage:string; isActive:boolean; requiresTaxDocument:boolean; }
export interface AdminClientProductDto { id:string; clientId:string; projectId:string; projectName:string|null; productId:string; productName:string|null; productType:string|null; currency:string; billingCycle:string; isManualBilling:boolean; status:string; price:number|null; listPrice:number|null; discount:number|null; discountEndsAt:string|null; currentPrice:number|null; nextChargePrice:number|null; igvRate:number; nextChargeTotal:number|null; domainName:string|null; priceLabelOverride:string|null; renewsAt:string|null; nextChargeAt:string|null; }

export interface TaxSettingsDto { igvRate:number; rentaRate:number; facturaSeries:string; facturaNextNumber:number; reciboSeries:string; reciboNextNumber:number; ruc:string|null; isGoodTaxpayer:boolean; use1662AsCredit?:boolean; }
/** Fila del cronograma SUNAT: periodo (yyyy-MM) y vencimiento por último dígito del RUC; dueDate es el que le toca a Rtres. */
export interface TaxDueDateDto { id:string; period:string; digit0:string; digit1:string; digit2And3:string; digit4And5:string; digit6And7:string; digit8And9:string; goodTaxpayer:string; dueDate:string|null; filedAt:string|null; igvPaid?:number|null; rentaPaid?:number|null; }
export type TaxDueDateRequest = Pick<TaxDueDateDto,'digit0'|'digit1'|'digit2And3'|'digit4And5'|'digit6And7'|'digit8And9'|'goodTaxpayer'>;
export type ContactLeadStatus = 'Nuevo'|'Contactado'|'Cliente'|'Descartado';
export interface ContactLeadDto { id:string; name:string; email:string; phone:string|null; company:string|null; service:string|null; message:string; locale:string; sourcePage:string|null; status:ContactLeadStatus; notes:string|null; createdAt:string; }
export interface AnnualTaxSettingsDto { id:string; year:number; uit:number; thresholdUits:number; lowRate:number; highRate:number; }
export interface MypeIncomeTaxDto { limit:number; lowBase:number; lowTax:number; highBase:number; highTax:number; total:number; }
export interface AnnualRentaMonth { mes:string; ventasPen:number; gastosPen:number; pagoACuentaPen:number; estimado:boolean; }
export interface AnnualRentaDto { year:number; uit:number; tasas:{thresholdUits:number;lowRate:number;highRate:number;pagoACuenta:number}; ventasMypePen:number; gastosDeduciblesPen:number; noDeducibles:{descripcion:string;monto:number}[]; noDeduciblesPen:number; rentaNetaPen:number; impuesto:MypeIncomeTaxDto; pagosACuentaPen:number; pagosEstimados:number; saldoPen:number; meses:AnnualRentaMonth[]; proyeccion:{mesesBase:number;ventasPen:number;gastosDeduciblesPen:number;rentaNetaPen:number;impuesto:MypeIncomeTaxDto;pagosACuentaPen:number;saldoPen:number}|null; personaNatural:{ingresosPen:number;retencionesPen:number}; disclaimer:string; }
export interface Form1662Item { id:string; date:string; description:string; supplier:string|null; country:string|null; amount:number; currency:string; exchangeRate:number; basePen:number; igvPen:number; paidAt:string|null; number:string|null; }
export interface Form1662Dto { periodo:string; tributo:string; igvRate:number; usedAsCredit:boolean; totalIgvPen:number; pendientes:number; items:Form1662Item[]; }
export interface TaxCalendarDto { ruc:string|null; isGoodTaxpayer:boolean; today:string; year:number; years:number[]; rows:TaxDueDateDto[]; next:TaxDueDateDto|null; overdue:string[]; missingNextYear:boolean; }
export interface TaxDocumentItemRequest { clientProductId:string; amount:number; }
export interface TaxDocumentRequest { issueDate:string; currency:string; notes:string|null; retentionAmount?:number|null; items:TaxDocumentItemRequest[]; }
export interface TaxDocumentLineDto { clientProductId:string|null; description:string; amount:number; }
export interface ExchangeRateDto { date:string; currencyCode:string; rateToPen:number; source:string; }
export type TaxDocumentType = 'Factura'|'ReciboPorHonorarios';
export interface TaxDocumentReversalDto { numberReleased:boolean; paymentMethod:string|null; productStatus:string|null; renewsAt:string|null; nextChargeAt:string|null; }
export interface TaxDocumentDto { id:string; paymentTransactionId:string|null; paymentMethod:string|null; clientId:string; lines:TaxDocumentLineDto[]; type:TaxDocumentType; series:string; number:number; issueDate:string; currency:string; baseAmount:number; igvAmount:number; totalAmount:number; notes:string|null;
  /** Tipo de cambio a soles del cobro (1 en PEN) y los importes convertidos con él: los mismos que usan los reportes de impuestos. */
  exchangeRate:number; basePen:number; igvPen:number; totalPen:number; }
/** Video de la página Recursos del sitio. language null = los tres idiomas. */
export interface LearningVideoDto { id:string; youtubeId:string; title:string; category:string; language:string|null; description:string|null; sortOrder:number; isPublished:boolean; }
export interface LearningVideoRequest { url:string; title:string; category:string; language:string|null; description:string|null; isPublished:boolean; }
/** Categoría administrable (Configuración). isSystem: sembrada por el sistema, no se elimina. */
export interface CategoryDto { id:string; name:string; isSystem:boolean; isIncomeTax:boolean; usageCount:number; isDeductible?:boolean; }
/** Id fijo de la categoría de sistema "Otros" (valor por defecto de un gasto nuevo). */
export const OTHER_EXPENSE_CATEGORY_ID = 'e0000000-0000-0000-0000-000000000005';
export type ExpenseType = 'Fijo'|'Variable';
export interface ExpenseDto { isNonDeductible?:boolean; isNonDomiciledService?:boolean; foreignSupplierName?:string|null; foreignSupplierCountry?:string|null; form1662PaidAt?:string|null; form1662Number?:string|null; id:string; description:string; categoryId:string; categoryName:string; type:ExpenseType; amount:number; currency:string; amountPen:number; date:string; recurring:boolean; recurrenceCycle:string|null; recurrenceEndsAt?:string|null; }
export interface SalesReportDto { baseImponible:number; igv:number; total:number; }
export interface IgvMonthDto { mes:string; debitoFiscal:number; creditoFiscal:number; saldoAFavorAnterior:number; igvAPagar:number; saldoAFavorSiguiente:number; }
/** Cobro de un cliente en Perú sin comprobante: no cuenta como venta hasta que se emita. */
export interface UndocumentedPaymentDto { paymentId:string; clientId:string; clientName:string; fecha:string; amount:number; currency:string; totalPen:number; method:string; internalCode:string|null; }
export interface AdminDashboardTax { period:string; igvPen:number; rentaPen:number; totalPen:number; dueDate:string|null; filedAt:string|null; }
export interface AdminDashboardDto {
  month:string; today:string;
  tickets:{ id:string; code:string; clientId:string; clientName:string; title:string; status:string; createdAt:string }[];
  renewals:{ id:string; clientId:string; clientName:string; productName:string; domainName:string|null; amount:number|null; currency:string; amountPen:number; status:string; dueAt:string; isManualBilling:boolean }[];
  renewalsTotalPen:number;
  expenses:{ id:string; description:string; categoryName:string; amount:number; currency:string; amountPen:number; date:string; paid:boolean }[];
  expensesTotalPen:number; expensesPendingPen:number;
  taxDue:AdminDashboardTax; taxCurrent:AdminDashboardTax; disclaimer:string;
}
export interface TaxSummaryReportDto { ventasGravadasPen:number; ventasNoGravadasPen:number; igvEstimado:number; rentaBasePen:number; rentaEstimada:number; ventasPersonaNaturalPen:number; cobrosSinComprobante:UndocumentedPaymentDto[]; cobrosExterior:UndocumentedPaymentDto[]; tasa:{igvRate:number;rentaRate:number}; disclaimer:string; igv:Omit<IgvMonthDto,'mes'> & { meses:IgvMonthDto[] }; }
export type PurchaseDocumentType = 'Factura'|'NotaCredito'|'NotaDebito'|'Boleta'|'ReciboPorHonorarios'|'Extranjero'|'Otro';
export interface PurchaseDto { id:string; issueDate:string; period:string; documentType:PurchaseDocumentType; series:string; number:string; supplierTaxId:string; supplierName:string; currency:string; taxBase:number; igv:number; nonTaxable:number; total:number; exchangeRate:number; totalPen:number; igvPen:number; givesTaxCredit:boolean; taxCreditPen:number; expenseId:string|null; notes:string|null; igvWarning:boolean; }
export interface PurchasesPageDto { items:PurchaseDto[]; totalPen:number; creditoFiscalPen:number; igvSinCreditoPen:number; }
export interface PurchaseRequest { issueDate:string; period:string|null; documentType:PurchaseDocumentType; series:string; number:string; supplierTaxId:string; supplierName:string; currency:string; taxBase:number; igv:number; nonTaxable:number; usedForTaxedOperations:boolean; createExpense:boolean; expenseCategoryId:string|null; notes:string|null; }
export interface ExpensesReportDto { total:number; porCategoria:{categoria:string;monto:number}[]; }
export interface NetReportDto { ventasPen:number; gastosPen:number; utilidadOperativaPen:number; rentaRate:number; impuestosPen:number; utilidadNetaPen:number; margen:number; serie:{mes:string;ventasPen:number;gastosPen:number;impuestosPen:number;utilidadNetaPen:number}[]; disclaimer:string; }
export interface ClientRankingRowDto { clientId:string; clientName:string; ingresosPen:number; porcentaje:number; porcentajeAcumulado:number; cobros:number; ultimoCobro:string; periodoAnteriorPen:number; variacionPorcentaje:number|null; }
export type IncomeType = 'Factura'|'ReciboPorHonorarios'|'Exterior'|'SinComprobante';
export interface IncomeReportDto { basePen:number; igvPen:number; totalPen:number; tipos:{tipo:IncomeType;cantidad:number;basePen:number;igvPen:number;totalPen:number}[]; items:{fecha:string;clientId:string;clientName:string;tipo:IncomeType;referencia:string|null;basePen:number;igvPen:number;totalPen:number}[]; }
export interface ClientsReportDto { totalPen:number; clientes:ClientRankingRowDto[]; }

@Injectable({ providedIn: 'root' })
export class PortalApiService {
  private readonly ui = inject(PortalUiService);
  constructor(private readonly http: HttpClient) {}

  private get base() { return environment.apiBaseUrl; }
  private scoped(path: string): string {
    const id=this.ui.viewingClientId();
    if (!id) return `${this.base}${path}`;
    const separator = path.includes('?') ? '&' : '?';
    return `${this.base}${path}${separator}clientId=${encodeURIComponent(id)}`;
  }

  getDashboardSummary() { return this.http.get<DashboardSummary>(this.scoped('/dashboard/summary')); }
  getClientProducts() { return this.http.get<ClientProductApiDto[]>(this.scoped('/client-products')); }
  getCatalogProducts() { return this.http.get<ProductDto[]>(`${this.base}/catalog/products`); }
  subscribeProduct(body:{productId:string;projectId:string|null;billingCycle:string;paymentMethod:PaymentMethod;years:number}) { return this.http.post<{clientProductId:string;approvalUrl:string|null;bankTransfer?:BankTransferInfo}>(`${this.base}/subscriptions`, body); }
  getPaymentMethods() { return this.http.get<PaymentMethodsDto>(`${this.base}/payment-methods`); }
  /** Reporte del cliente: multipart con la constancia opcional (campo receipt). */
  reportTransfer(clientProductId:string, body:{bankAccountId:string;amount:number;paidAt:string;operationNumber:string;years:number}, receipt:File|null) {
    const form=new FormData();
    for (const [k,v] of Object.entries(body)) form.append(k,String(v));
    if (receipt) form.append('receipt',receipt,receipt.name);
    return this.http.post<TransferReportSummary>(`${this.base}/client-products/${clientProductId}/transfer-reports`,form);
  }
  getTransferReceipt(id:string) { return this.http.get(`${this.base}/transfer-reports/${id}/receipt`,{responseType:'blob'}); }
  getTransferReports(status?:TransferReportStatus) { return this.http.get<TransferReportDto[]>(`${this.base}/admin/transfer-reports${query({status})}`); }
  approveTransfer(id:string, body:{amount?:number;paidAt?:string;operationNumber?:string}) { return this.http.post<{status:string}>(`${this.base}/admin/transfer-reports/${id}/approve`,body); }
  rejectTransfer(id:string, reason:string) { return this.http.post<{status:string}>(`${this.base}/admin/transfer-reports/${id}/reject`,{reason}); }
  updatePaymentSettings(body:{payPal?:boolean;bankTransfer?:boolean}) { return this.http.patch<PaymentMethodsDto>(`${this.base}/admin/payment-settings`,body); }
  getBankAccounts() { return this.http.get<BankAccountDto[]>(`${this.base}/admin/bank-accounts`); }
  createBankAccount(body:BankAccountRequest) { return this.http.post<BankAccountDto>(`${this.base}/admin/bank-accounts`,body); }
  updateBankAccount(id:string, body:BankAccountRequest) { return this.http.put<BankAccountDto>(`${this.base}/admin/bank-accounts/${id}`,body); }
  deleteBankAccount(id:string) { return this.http.delete<void>(`${this.base}/admin/bank-accounts/${id}`); }
  getBankTransfer(id:string,years=1) { return this.http.get<BankTransferInfo>(this.scoped(`/client-products/${id}/bank-transfer?years=${years}`)); }
  registerTransferPayment(id:string,body:{amount:number|null;paidAt:string|null;reference:string|null;years:number}) { return this.http.post<AdminClientProductDto>(`${this.base}/admin/client-products/${id}/payments`,body); }
  renewProduct(id:string,years=1) { return this.http.post<{approvalUrl:string}>(this.scoped(`/client-products/${id}/renew?years=${years}`), {}); }
  cancelProduct(id:string) { return this.http.post(this.scoped(`/client-products/${id}/cancel`), {}); }
  captureClientProduct(id:string) { return this.http.post<{status:string}>(this.scoped(`/client-products/${id}/capture`), {}); }
  getClientProduct(id:string) { return this.http.get<ClientProductApiDto>(this.scoped(`/client-products/${id}`)); }
  getNotifications() { return this.http.get<{items:PortalNotificationDto[];unread:number}>(this.scoped('/notifications')); }
  markNotificationsSeen() { return this.http.post<void>(`${this.base}/notifications/seen`, {}); }
  getProjects() { return this.http.get<ProjectDto[]>(this.scoped('/projects')); }
  getProjectsForClient(clientId:string) { return this.http.get<ProjectDto[]>(`${this.base}/projects?clientId=${encodeURIComponent(clientId)}`); }
  getTickets(page = 1, filters: { status?: string; type?: string } = {}) {
    const q = [`page=${page}`, filters.status ? `status=${filters.status}` : '', filters.type ? `type=${filters.type}` : ''].filter(Boolean).join('&');
    return this.http.get<TicketsPage>(this.scoped(`/tickets?${q}`));
  }
  /** <c>inbox</c>: bandeja del SuperAdmin, sin acotar al cliente que esté viendo. */
  getTicket(id: string, inbox = false) { const path = `/tickets/${id}`; return this.http.get<TicketDetailDto>(inbox ? `${this.base}${path}` : this.scoped(path)); }
  /** Blob (no URL directa): la descarga necesita el header Authorization. */
  getTicketAttachment(ticketId: string, attachmentId: string, inbox = false) { const path = `/tickets/${ticketId}/attachments/${attachmentId}`; return this.http.get(inbox ? `${this.base}${path}` : this.scoped(path), { responseType: 'blob' }); }
  addTicketComment(id: string, body: string) { return this.http.post<TicketCommentDto>(`${this.base}/tickets/${id}/comments`, { body }); }
  /** Multipart: los adjuntos viajan con el ticket para que el issue de GitHub se cree ya con ellos. */
  createTicket(body: CreateTicketRequest, files: File[] = []) {
    const form = new FormData();
    for (const [key, value] of Object.entries(body)) if (value != null && value !== '') form.append(key, String(value));
    for (const file of files) form.append('files', file, file.name);
    return this.http.post<TicketDto>(`${this.base}/tickets`, form);
  }
  getTransactions() { return this.http.get<PaymentTransactionDto[]>(this.scoped('/billing/transactions')); }
  getProfile() { return this.http.get<{name:string;email:string}>(`${this.base}/profile`); }
  updateProfile(name:string) { return this.http.patch(`${this.base}/profile`, {name}); }
  changePassword(currentPassword:string,newPassword:string) { return this.http.post(`${this.base}/profile/change-password`, {currentPassword,newPassword}); }
  getTeam() { return this.http.get<TeamUserDto[]>(`${this.base}/team/users`); }
  inviteTeam(name:string,email:string) { return this.http.post<{id:string;temporaryPassword:string;emailSent:boolean}>(`${this.base}/team/users`,{name,email}); }
  /** Contraseña temporal nueva para un usuario del equipo; se envía por email y llega aquí una sola vez. */
  resetTeamAccess(id:string) { return this.http.post<{temporaryPassword:string;emailSent:boolean}>(`${this.base}/team/users/${id}/reset-access`,{}); }
  updateTeam(id:string, body:{role?:string;isActive?:boolean;area?:string;jobTitle?:string;managerId?:string}) { return this.http.patch(`${this.base}/team/users/${id}`,body); }
  getAdminClients() { return this.http.get<AdminClientDto[]>(`${this.base}/admin/clients`); }
  getAdminTickets(params:{status?:string;clientId?:string;projectId?:string;page?:number}={}) { return this.http.get<AdminTicketsPage>(`${this.base}/admin/tickets${query(params)}`); }
  updateAdminTicket(id:string,status:TicketStatus) { return this.http.patch<{status:TicketStatus}>(`${this.base}/admin/tickets/${id}`,{status}); }
  addAdminTicketComment(id:string,body:string) { return this.http.post<TicketCommentDto>(`${this.base}/admin/tickets/${id}/comments`,{body}); }
  getAdminClient(id:string) { return this.http.get<{client:AdminClientDetailDto;products:AdminClientProductDto[]}>(`${this.base}/admin/clients/${id}`); }
  createAdminClient(body: Omit<AdminClientDetailDto,'id'>) { return this.http.post<{client:AdminClientDetailDto;access:ClientAccessDto}>(`${this.base}/admin/clients`, body); }
  generateClientAccess(clientId:string) { return this.http.post<ClientAccessDto>(`${this.base}/admin/clients/${clientId}/access`, {}); }
  createProject(clientId:string, body:{name:string;slug?:string;githubRepoOwner?:string;githubRepoName?:string}) { return this.http.post<ProjectDto>(`${this.base}/admin/clients/${clientId}/projects`, body); }
  updateProject(id:string, body:{name?:string}) { return this.http.patch<ProjectDto>(`${this.base}/admin/projects/${id}`, body); }
  addRepository(projectId:string, body:{owner:string;name:string;label?:string;isDefault?:boolean}) { return this.http.post<ProjectDto>(`${this.base}/admin/projects/${projectId}/repositories`, body); }
  updateRepository(id:string, body:{owner?:string;name?:string;label?:string;isDefault?:boolean}) { return this.http.patch<ProjectDto>(`${this.base}/admin/repositories/${id}`, body); }
  deleteProject(id:string) { return this.http.delete<void>(`${this.base}/admin/projects/${id}`); }
  deleteRepository(id:string) { return this.http.delete<ProjectDto>(`${this.base}/admin/repositories/${id}`); }
  updateAdminClient(id:string,body:Partial<Omit<AdminClientDetailDto,'id'>>) { return this.http.patch<AdminClientDetailDto>(`${this.base}/admin/clients/${id}`,body); }
  importAdminClients(file:File) { const data=new FormData();data.append('file',file);return this.http.post<ImportResult>(`${this.base}/admin/clients/import`,data); }
  adminClientTemplate() { return this.http.get(`${this.base}/admin/clients/import/template`,{responseType:'blob'}); }
  getAdminProducts() { return this.http.get<ProductDto[]>(`${this.base}/admin/products`); }
  createAdminProduct(body: Omit<ProductDto,'id'>) { return this.http.post<ProductDto>(`${this.base}/admin/products`,body); }
  updateAdminProduct(id:string,body:Partial<Omit<ProductDto,'id'>>) { return this.http.patch<ProductDto>(`${this.base}/admin/products/${id}`,body); }
  importAdminProducts(file:File) { const data=new FormData();data.append('file',file);return this.http.post<ImportResult>(`${this.base}/admin/products/import`,data); }
  importExpenses(file:File) { const data=new FormData();data.append('file',file);return this.http.post<ImportResult>(`${this.base}/admin/expenses/import`,data); }
  expenseTemplate() { return this.http.get(`${this.base}/admin/expenses/import/template`,{responseType:'blob'}); }
  adminProductTemplate() { return this.http.get(`${this.base}/admin/products/import/template`,{responseType:'blob'}); }
  assignClientProduct(clientId:string,body:unknown) { return this.http.post<{clientProduct:AdminClientProductDto;approvalUrl:string|null}>(`${this.base}/admin/clients/${clientId}/products`,body); }
  updateAdminClientProduct(id:string,body:unknown) { return this.http.patch<AdminClientProductDto>(`${this.base}/admin/client-products/${id}`,body); }
  deleteAdminClientProduct(id:string) { return this.http.delete<void>(`${this.base}/admin/client-products/${id}`); }
  /** Fechas en formato yyyy-MM-dd; null borra la fecha. */
  setClientProductDates(id:string,body:{renewsAt:string|null;nextChargeAt:string|null}) { return this.http.put<AdminClientProductDto>(`${this.base}/admin/client-products/${id}/dates`,body); }

  getLeads(status?:ContactLeadStatus) { return this.http.get<ContactLeadDto[]>(`${this.base}/admin/leads${query({status})}`); }
  updateLead(id:string, body:{status?:ContactLeadStatus;notes?:string}) { return this.http.patch<ContactLeadDto>(`${this.base}/admin/leads/${id}`,body); }
  getAnnualRenta(year:number) { return this.http.get<AnnualRentaDto>(`${this.base}/admin/reports/annual-renta?year=${year}`); }
  getAnnualTaxSettings() { return this.http.get<AnnualTaxSettingsDto[]>(`${this.base}/admin/annual-tax-settings`); }
  saveAnnualTaxSettings(year:number, body:Omit<AnnualTaxSettingsDto,'id'|'year'>) { return this.http.put<AnnualTaxSettingsDto>(`${this.base}/admin/annual-tax-settings/${year}`,body); }
  getForm1662(year:number, month:number) { return this.http.get<Form1662Dto>(`${this.base}/admin/form-1662?year=${year}&month=${month}`); }
  markForm1662Paid(expenseId:string, body:{paidAt:string;number:string|null}) { return this.http.post<void>(`${this.base}/admin/expenses/${expenseId}/form-1662`,body); }
  unmarkForm1662Paid(expenseId:string) { return this.http.delete<void>(`${this.base}/admin/expenses/${expenseId}/form-1662`); }
  getTaxSettings() { return this.http.get<TaxSettingsDto>(`${this.base}/admin/tax-settings`); }
  updateTaxSettings(body:Partial<TaxSettingsDto>) { return this.http.patch<TaxSettingsDto>(`${this.base}/admin/tax-settings`,body); }
  getTaxCalendar(year?:number) { return this.http.get<TaxCalendarDto>(`${this.base}/admin/tax-calendar${query({year})}`); }
  saveTaxDueDate(period:string, body:TaxDueDateRequest) { return this.http.put<TaxDueDateDto>(`${this.base}/admin/tax-calendar/${period}`,body); }
  markTaxPeriodFiled(id:string, paid:{igvPaid:number|null;rentaPaid:number|null}) { return this.http.post<TaxDueDateDto>(`${this.base}/admin/tax-calendar/${id}/filed`,paid); }
  unmarkTaxPeriodFiled(id:string) { return this.http.delete<TaxDueDateDto>(`${this.base}/admin/tax-calendar/${id}/filed`); }
  markOverdueTaxPeriodsFiled() { return this.http.post<{marked:number}>(`${this.base}/admin/tax-calendar/filed-overdue`,{}); }
  syncExchangeRates() { return this.http.post<ExchangeRateDto[]>(`${this.base}/admin/exchange-rates/sync`,{}); }
  getExchangeRates() { return this.http.get<ExchangeRateDto[]>(`${this.base}/admin/exchange-rates`); }
  getTaxDocuments(params:{clientId?:string;month?:number;year?:number}={}) { return this.http.get<TaxDocumentDto[]>(`${this.base}/admin/tax-documents${query(params)}`); }
  reverseTaxDocument(id:string,body:{reason:string;notIssued:boolean}) { return this.http.post<TaxDocumentReversalDto>(`${this.base}/admin/tax-documents/${id}/reverse`,body); }
  createTaxDocument(body:TaxDocumentRequest) { return this.http.post<TaxDocumentDto>(`${this.base}/admin/tax-documents`,body); }
  getLearningVideos() { return this.http.get<LearningVideoDto[]>(`${this.base}/admin/learning-videos`); }
  saveLearningVideo(id:string|null, body:LearningVideoRequest) { return id ? this.http.put<LearningVideoDto>(`${this.base}/admin/learning-videos/${id}`,body) : this.http.post<LearningVideoDto>(`${this.base}/admin/learning-videos`,body); }
  deleteLearningVideo(id:string) { return this.http.delete<void>(`${this.base}/admin/learning-videos/${id}`); }
  reorderLearningVideos(ids:string[]) { return this.http.post<void>(`${this.base}/admin/learning-videos/reorder`,ids); }
  getCategories(kind:'expense'|'product') { return this.http.get<CategoryDto[]>(`${this.base}/admin/${kind}-categories`); }
  setCategoryDeductible(id:string,isDeductible:boolean) { return this.http.patch<void>(`${this.base}/admin/expense-categories/${id}/deductible`,{isDeductible}); }
  createCategory(kind:'expense'|'product',name:string) { return this.http.post<CategoryDto>(`${this.base}/admin/${kind}-categories`,{name}); }
  renameCategory(kind:'expense'|'product',id:string,name:string) { return this.http.patch<void>(`${this.base}/admin/${kind}-categories/${id}`,{name}); }
  deleteCategory(kind:'expense'|'product',id:string) { return this.http.delete<void>(`${this.base}/admin/${kind}-categories/${id}`); }
  getExpenses(params:{month?:number;year?:number;categoryId?:string}={}) { return this.http.get<ExpenseDto[]>(`${this.base}/admin/expenses${query(params)}`); }
  createExpense(body:Omit<ExpenseDto,'id'|'amountPen'|'categoryName'>) { return this.http.post<ExpenseDto>(`${this.base}/admin/expenses`,body); }
  deleteExpense(id:string) { return this.http.delete<void>(`${this.base}/admin/expenses/${id}`); }
  /** dryRun: solo cuenta los pagos que se borrarían, para confirmarlo antes. */
  endExpenseRecurrence(id:string,endsAt:string,dryRun:boolean) { return this.http.post<{removed:number;kept:number;removedTotalPen:number}>(`${this.base}/admin/expenses/${id}/end-recurrence?dryRun=${dryRun}`,{endsAt}); }
  resumeExpenseRecurrence(id:string) { return this.http.delete<void>(`${this.base}/admin/expenses/${id}/end-recurrence`); }
  updateExpense(id:string,body:Partial<Omit<ExpenseDto,'id'|'amountPen'|'categoryName'>>) { return this.http.patch<ExpenseDto>(`${this.base}/admin/expenses/${id}`,body); }
  getSalesReport(month:number|undefined,year:number,currency:string) { return this.http.get<SalesReportDto>(`${this.base}/admin/reports/sales${query({month,year,currency})}`); }
  getPurchases(year:number,month?:number) { return this.http.get<PurchasesPageDto>(`${this.base}/admin/purchases${query({year,month})}`); }
  savePurchase(id:string|null,body:PurchaseRequest) { return id ? this.http.put<PurchaseDto>(`${this.base}/admin/purchases/${id}`,body) : this.http.post<PurchaseDto>(`${this.base}/admin/purchases`,body); }
  deletePurchase(id:string,deleteExpense:boolean) { return this.http.delete<void>(`${this.base}/admin/purchases/${id}?deleteExpense=${deleteExpense}`); }
  importPurchases(file:File) { const data=new FormData();data.append('file',file);return this.http.post<ImportResult>(`${this.base}/admin/purchases/import`,data); }
  purchaseTemplate() { return this.http.get(`${this.base}/admin/purchases/import/template`,{responseType:'blob'}); }
  getAdminDashboard(month:number,year:number) { return this.http.get<AdminDashboardDto>(`${this.base}/admin/dashboard${query({month,year})}`); }
  getTaxSummaryReport(month:number|undefined,year:number) { return this.http.get<TaxSummaryReportDto>(`${this.base}/admin/reports/tax-summary${query({month,year})}`); }
  getExpensesReport(month:number|undefined,year:number) { return this.http.get<ExpensesReportDto>(`${this.base}/admin/reports/expenses${query({month,year})}`); }
  getNetReport(month:number|undefined,year:number) { return this.http.get<NetReportDto>(`${this.base}/admin/reports/net${query({month,year})}`); }
  getIncomeReport(month:number|undefined,year:number) { return this.http.get<IncomeReportDto>(`${this.base}/admin/reports/income${query({month,year})}`); }
  getClientsReport(month:number|undefined,year:number) { return this.http.get<ClientsReportDto>(`${this.base}/admin/reports/clients${query({month,year})}`); }
  exportReport(month:number|undefined,year:number) { return this.http.get(`${this.base}/admin/reports/export${query({month,year})}`,{responseType:'blob'}); }
}
function query(params:Record<string,string|number|undefined>) { const q=Object.entries(params).filter(([,v])=>v!=null&&v!=='').map(([k,v])=>`${k}=${encodeURIComponent(v!)}`).join('&'); return q?`?${q}`:''; }
export interface ImportResult { created:number; skipped:number; errors:{row:number;reason:string}[]; accesses?:ClientAccessDto[]; }
