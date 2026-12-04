import { IconName } from '../components/icon/icon.component';

export type PortalRole = 'Cliente' | 'Admin' | 'SuperAdmin';

export interface NavItem { label: string; link: string; icon: IconName; }
export interface NavGroup { label?: string; items: NavItem[]; }

/** Área del cliente: lo que ve el Admin del cliente, y el SuperAdmin cuando está "viendo como" un cliente. */
const CLIENT_AREA: NavItem[] = [
  { label: 'Inicio', link: '/dashboard', icon: 'home' },
  { label: 'Mis tickets', link: '/tickets', icon: 'ticket' },
  { label: 'Mis servicios', link: '/services', icon: 'box' },
  { label: 'Contratar', link: '/catalog', icon: 'plus-square' },
  { label: 'Facturación', link: '/billing', icon: 'receipt' },
];

/**
 * Menú según el rol: cada usuario ve solo lo que puede usar.
 * El backend sigue siendo quien autoriza; esto (y roleGuard) solo evita mostrar o abrir pantallas que darían 403.
 */
export function navFor(role: PortalRole | undefined, viewingClient: string | null): NavGroup[] {
  if (role === 'SuperAdmin') {
    const groups: NavGroup[] = [
      { label: 'Operación', items: [
        { label: 'Inicio', link: '/admin/dashboard', icon: 'home' },
        { label: 'Clientes', link: '/admin/clients', icon: 'building' },
        { label: 'Tickets', link: '/admin/tickets', icon: 'ticket' },
        { label: 'Pagos por confirmar', link: '/admin/transfer-reports', icon: 'wallet' },
        { label: 'Contactos de la web', link: '/admin/leads', icon: 'message' },
        { label: 'Productos', link: '/admin/products', icon: 'layers' },
        { label: 'Videos del sitio', link: '/admin/learning-videos', icon: 'play' },
      ] },
      { label: 'Finanzas', items: [
        { label: 'Reportes', link: '/admin/reports', icon: 'chart' },
        { label: 'Documentos tributarios', link: '/admin/tax-documents', icon: 'file' },
        { label: 'Gastos', link: '/admin/expenses', icon: 'wallet' },
        { label: 'Compras', link: '/admin/purchases', icon: 'receipt' },
        { label: 'Vencimientos SUNAT', link: '/admin/tax-calendar', icon: 'calendar' },
        { label: 'Renta anual', link: '/admin/annual-renta', icon: 'chart' },
        { label: 'Formulario 1662', link: '/admin/form-1662', icon: 'file' },
        { label: 'Configuración', link: '/admin/tax-settings', icon: 'percent' },
      ] },
    ];
    if (viewingClient) groups.push({ label: `Viendo: ${viewingClient}`, items: CLIENT_AREA.filter(i => i.link !== '/catalog') });
    groups.push({ items: [{ label: 'Mi cuenta', link: '/profile', icon: 'user' }] });
    return groups;
  }
  const account: NavItem = { label: 'Mi cuenta', link: '/profile', icon: 'user' };
  // Miembro del equipo (rol Cliente): solo sus tickets y su cuenta; servicios, pagos y equipo son del Admin.
  if (role === 'Cliente') return [{ items: [...CLIENT_AREA.filter(i => i.link === '/tickets'), account] }];
  return [{ items: [...CLIENT_AREA, account, { label: 'Equipo', link: '/team', icon: 'users' }] }];
}

/** Pantalla de entrada según el rol. */
export const homeFor = (role: PortalRole | undefined): string => role === 'SuperAdmin' ? '/admin/dashboard' : role === 'Cliente' ? '/tickets' : '/dashboard';
