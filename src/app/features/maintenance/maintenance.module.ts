import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { MAINTENANCE } from './maintenance.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(MAINTENANCE)])],
})
export class MaintenanceModule {}
