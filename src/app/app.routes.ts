import { Routes } from '@angular/router';
import { adminGuard, authGuard, seguridadGuard } from './core/guards/auth.guard';

const titulo = (t: string) => t + ' · Ecosistema Digital Jurídico';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./features/login/login').then(m => m.Login), title: titulo('Acceso') },
  { path: 'casos', canActivate: [authGuard], loadComponent: () => import('./features/casos/casos').then(m => m.Casos), title: titulo('Mis casos asignados') },
  { path: 'casos/nuevo', canActivate: [authGuard], loadComponent: () => import('./features/casos/caso-nuevo').then(m => m.CasoNuevo), title: titulo('Nuevo caso jurídico') },
  { path: 'casos/:id/global', canActivate: [authGuard], loadComponent: () => import('./features/casos/consulta-global').then(m => m.ConsultaGlobal), title: titulo('Consulta integral del caso') },
  { path: 'casos/:id', canActivate: [authGuard], loadComponent: () => import('./features/casos/caso-detalle').then(m => m.CasoDetalle), title: titulo('Seguimiento del expediente') },
  { path: 'casos/:id/mapa', canActivate: [authGuard], loadComponent: () => import('./features/casos/caso-mapa').then(m => m.CasoMapa), title: titulo('Mapa Procesal Vivo') },
  { path: 'agenda', canActivate: [authGuard], loadComponent: () => import('./features/agenda/agenda').then(m => m.Agenda), title: titulo('Agenda Jurídica OOAD') },
  { path: 'vencimientos', canActivate: [authGuard], loadComponent: () => import('./features/vencimientos/vencimientos').then(m => m.Vencimientos), title: titulo('Vencimientos y auditoría') },
  { path: 'seguridad', canActivate: [authGuard, seguridadGuard], loadComponent: () => import('./features/seguridad/seguridad').then(m => m.Seguridad), title: titulo('Usuarios, roles y permisos') },
  { path: 'admin', canActivate: [authGuard, adminGuard], loadComponent: () => import('./features/admin/admin').then(m => m.Admin), title: titulo('Administrar modelo') },
  { path: '', pathMatch: 'full', redirectTo: 'casos' },
  { path: '**', redirectTo: 'casos' },
];
