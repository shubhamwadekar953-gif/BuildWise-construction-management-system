import { NgModule } from '@angular/core';
import { Routes } from '@angular/router';
import { AuthGuard, UnsavedChangesGuard } from '../../core/guards/guards';
import { ResourceConfig } from '../../shared/resource-config';
import { SharedModule } from '../../shared/shared.module';
import { ResourceDetailPage } from './resource-detail.page';
import { ResourceFormPage } from './resource-form.page';
import { ResourceListPage } from './resource-list.page';

/** Generic record engine. Feature modules import it and describe their screens with a ResourceConfig. */
@NgModule({ imports: [SharedModule], declarations: [ResourceListPage, ResourceFormPage, ResourceDetailPage], exports: [SharedModule] })
export class ResourceModule {}

export function resourceRoutes(config: ResourceConfig, listPath = ''): Routes {
  const subject = config.permission ?? config.key;
  const data = (action: string, crumb?: string) => ({ config, permission: `${subject}:${action}`, crumb });
  return [
    { path: listPath, pathMatch: 'full', component: ResourceListPage, data: data('read') },
    ...(config.noCreate ? [{ path: 'new', redirectTo: listPath, pathMatch: 'full' as const }] : [{ path: 'new', component: ResourceFormPage, canActivate: [AuthGuard], canDeactivate: [UnsavedChangesGuard], data: data('create', `New ${config.singular.toLowerCase()}`) }]),
    ...(config.noEdit ? [{ path: ':id/edit', redirectTo: ':id', pathMatch: 'full' as const }] : [{ path: ':id/edit', component: ResourceFormPage, canActivate: [AuthGuard], canDeactivate: [UnsavedChangesGuard], data: data('update', 'Edit') }]),
    { path: ':id', component: ResourceDetailPage, data: data('read', config.singular) },
  ];
}
