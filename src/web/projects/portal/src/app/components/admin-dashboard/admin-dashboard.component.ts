import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SORTABLE } from '../../core/sortable';
import { AdminDashboardDto, PortalApiService } from '../../core/portal-api.service';
import { PortalUiService } from '../../core/portal-ui.service';
import { EnumLabelPipe } from '../../core/enum-labels';
import { MoneyPipe } from '../../core/money.pipe';
import { StatusPillComponent } from '../status-pill/status-pill.component';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];

/** Inicio del SuperAdmin: tickets, renovaciones por cobrar, gastos e impuestos del mes. */
@Component({selector:'app-admin-dashboard',standalone:true,imports:[CommonModule,FormsModule,RouterLink,...SORTABLE,EnumLabelPipe,MoneyPipe,StatusPillComponent],template:`
<header class="flex justify-between items-end gap-4 flex-wrap">
  <div>
    <p class="stat-label">Resumen del mes</p>
    <h1 class="font-display text-3xl font-semibold mt-1">{{monthLabel(period)}}</h1>
  </div>
  <input class="field w-auto" type="month" [(ngModel)]="period" (ngModelChange)="load()" aria-label="Mes">
</header>

<p *ngIf="error" class="neg text-sm mt-4">{{error}}</p>
<p *ngIf="!data && !error" class="text-muted text-sm mt-8">Cargando…</p>

<ng-container *ngIf="data as d">
  <div class="grid gap-4 mt-6 sm:grid-cols-2 lg:grid-cols-4">
    <a href="#tickets" class="card p-6"><p class="stat-label">Tickets nuevos</p><p class="stat-value mt-2">{{d.tickets.length}}</p><p class="text-xs text-muted mt-2">{{openTickets()}} sin resolver</p></a>
    <a href="#renovaciones" class="card p-6"><p class="stat-label">Por cobrar si renuevan</p><p class="stat-value mt-2">{{d.renewalsTotalPen|money}}</p><p class="text-xs text-muted mt-2">{{d.renewals.length}} {{d.renewals.length===1?'renovación':'renovaciones'}} · estimado en soles</p></a>
    <a href="#gastos" class="card p-6"><p class="stat-label">Gastos del mes</p><p class="stat-value mt-2">{{d.expensesTotalPen|money}}</p><p class="text-xs mt-2" [class.text-muted]="!d.expensesPendingPen" [class.neg]="d.expensesPendingPen>0">{{d.expensesPendingPen|money}} por pagar</p></a>
    <a href="#impuestos" class="card p-6"><p class="stat-label">Impuestos a pagar</p><p class="stat-value mt-2">{{d.taxDue.totalPen|money}}</p><p class="text-xs text-muted mt-2">Periodo {{monthLabel(d.taxDue.period)}}<ng-container *ngIf="d.taxDue.dueDate"> · vence {{d.taxDue.dueDate|date:'dd/MM'}}</ng-container></p></a>
  </div>

  <section id="tickets" class="card mt-6 overflow-x-auto">
    <div class="px-6 pt-6 flex justify-between items-baseline gap-4"><h2 class="font-display text-lg font-semibold">Tickets registrados</h2><a routerLink="/admin/tickets" class="text-sm underline">Ver todos</a></div>
    <table class="p-table w-full mt-4" appSort="createdAt:desc" #st="appSort" *ngIf="d.tickets.length;else noTickets">
      <thead><tr><th sortKey="createdAt">Fecha</th><th sortKey="clientName">Cliente</th><th sortKey="title">Título</th><th sortKey="status">Estado</th></tr></thead>
      <tbody><tr *ngFor="let t of d.tickets | sortBy:st.key():st.dir()" class="cursor-pointer" (click)="go(['/admin/tickets', t.id])">
        <td class="whitespace-nowrap">{{t.createdAt|date:'dd/MM/yyyy'}}</td><td>{{t.clientName}}</td>
        <td class="font-medium">{{t.title}}<span class="block text-xs text-muted font-normal">{{t.code}}</span></td>
        <td><app-status-pill [status]="t.status"/></td>
      </tr></tbody>
    </table>
    <ng-template #noTickets><p class="px-6 pb-6 pt-4 text-muted text-sm">No se registraron tickets este mes.</p></ng-template>
  </section>

  <section id="renovaciones" class="card mt-6 overflow-x-auto">
    <div class="px-6 pt-6 flex justify-between items-baseline gap-4 flex-wrap">
      <div><h2 class="font-display text-lg font-semibold">Renovaciones del mes</h2><p class="text-muted text-sm mt-1">Próximo cobro o vencimiento dentro del mes, con IGV si corresponde.</p></div>
      <span class="font-display text-lg tabular-nums" title="Total estimado en soles">{{d.renewalsTotalPen|money}}</span>
    </div>
    <table class="p-table w-full mt-4" appSort="dueAt:asc" #sr="appSort" *ngIf="d.renewals.length;else noRenewals">
      <thead><tr><th sortKey="dueAt">Renovación</th><th sortKey="clientName">Cliente</th><th sortKey="productName">Producto</th><th sortKey="status">Estado</th><th class="num" sortKey="amountPen">Importe</th></tr></thead>
      <tbody><tr *ngFor="let r of d.renewals | sortBy:sr.key():sr.dir()" class="cursor-pointer" (click)="go(['/admin/clients', r.clientId])">
        <td class="whitespace-nowrap">{{r.dueAt|date:'dd/MM/yyyy'}}</td><td>{{r.clientName}}</td>
        <td class="font-medium">{{r.productName}}<span *ngIf="r.domainName" class="block text-xs text-muted font-normal">{{r.domainName}}</span></td>
        <td><span class="pill" [ngClass]="renewalTone(r.status)">{{r.status|enumLabel:'clientProductStatus'}}</span><span *ngIf="r.isManualBilling" class="pill pill-neutral ml-1">Manual</span></td>
        <td class="num font-medium">{{r.amount|money:r.currency}}</td>
      </tr></tbody>
    </table>
    <ng-template #noRenewals><p class="px-6 pb-6 pt-4 text-muted text-sm">Ningún servicio renueva este mes.</p></ng-template>
  </section>

  <section id="gastos" class="card mt-6 overflow-x-auto">
    <div class="px-6 pt-6 flex justify-between items-baseline gap-4"><h2 class="font-display text-lg font-semibold">Gastos del mes</h2><a routerLink="/admin/expenses" class="text-sm underline">Ir a Gastos</a></div>
    <table class="p-table w-full mt-4" appSort="date:asc" #se="appSort" *ngIf="d.expenses.length;else noExpenses">
      <thead><tr><th sortKey="date">Fecha</th><th sortKey="description">Descripción</th><th sortKey="categoryName">Categoría</th><th sortKey="paid">Estado</th><th class="num" sortKey="amount">Monto</th><th class="num" sortKey="amountPen">En soles</th></tr></thead>
      <tbody><tr *ngFor="let x of d.expenses | sortBy:se.key():se.dir()">
        <td class="whitespace-nowrap">{{x.date|date:'dd/MM/yyyy'}}</td><td class="font-medium">{{x.description}}</td><td>{{x.categoryName}}</td>
        <td><span class="pill" [ngClass]="x.paid?'pill-success':'pill-warn'">{{x.paid?'Pagado':'Por pagar'}}</span></td>
        <td class="num">{{x.amount|money:x.currency}}</td><td class="num font-medium">{{x.amountPen|money}}</td>
      </tr></tbody>
      <tfoot><tr><td colspan="5">Total</td><td class="num">{{d.expensesTotalPen|money}}</td></tr></tfoot>
    </table>
    <ng-template #noExpenses><p class="px-6 pb-6 pt-4 text-muted text-sm">No hay gastos registrados este mes.</p></ng-template>
  </section>

  <section id="impuestos" class="grid gap-6 mt-6 lg:grid-cols-2">
    <div class="card p-6" *ngFor="let t of [d.taxDue, d.taxCurrent]; let first = first">
      <div class="flex justify-between items-baseline gap-4">
        <div><h2 class="font-display text-lg font-semibold">{{first?'A pagar este mes':'Estimado del mes en curso'}}</h2><p class="text-muted text-sm mt-1">Periodo {{monthLabel(t.period)}}{{first?'':' · se paga el mes siguiente'}}</p></div>
        <span class="font-display text-lg tabular-nums">{{t.totalPen|money}}</span>
      </div>
      <dl class="mt-4 text-sm divide-y divide-[var(--border)]">
        <div class="flex justify-between py-2"><dt>IGV a pagar</dt><dd class="tabular-nums">{{t.igvPen|money}}</dd></div>
        <div class="flex justify-between py-2"><dt>Renta · pago a cuenta</dt><dd class="tabular-nums">{{t.rentaPen|money}}</dd></div>
        <div class="flex justify-between py-2"><dt>Vencimiento SUNAT</dt><dd>
          <span *ngIf="t.filedAt;else notFiled" class="pill pill-success">Presentado</span>
          <ng-template #notFiled><ng-container *ngIf="t.dueDate;else noDue">{{t.dueDate|date:'dd/MM/yyyy'}}</ng-container><ng-template #noDue><a routerLink="/admin/tax-calendar" class="underline text-muted">Sin cronograma</a></ng-template></ng-template>
        </dd></div>
      </dl>
    </div>
  </section>
  <p class="note mt-6">{{d.disclaimer}} <a routerLink="/admin/reports" class="underline">Ver reporte completo</a></p>
</ng-container>`})
export class AdminDashboardComponent implements OnInit {
  private readonly api = inject(PortalApiService);
  private readonly ui = inject(PortalUiService);
  private readonly router = inject(Router);
  /** Mes local (no UTC): de noche en Lima toISOString ya sería el mes siguiente. */
  period = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
  data: AdminDashboardDto | null = null;
  error = '';

  ngOnInit() { this.ui.breadcrumb.set({ current: 'Inicio' }); this.load(); }

  load() {
    const [year, month] = this.period.split('-').map(Number);
    if (!year || !month) return;
    this.error = '';
    this.api.getAdminDashboard(month, year).subscribe({ next: x => this.data = x, error: () => this.error = 'No se pudo cargar el resumen.' });
  }

  openTickets() { return this.data?.tickets.filter(t => t.status === 'Abierto' || t.status === 'EnProgreso').length ?? 0; }
  renewalTone(status: string) { return status === 'Vencido' ? 'pill-danger' : status === 'PorVencer' ? 'pill-warn' : 'pill-success'; }
  monthLabel(period: string) { const [y, m] = period.split('-').map(Number); return m ? `${MONTHS[m - 1]} ${y}` : period; }
  go(commands: unknown[]) { void this.router.navigate(commands); }
}
