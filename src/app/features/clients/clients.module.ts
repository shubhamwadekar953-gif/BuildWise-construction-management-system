import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { CLIENTS } from './clients.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(CLIENTS)])],
})
export class ClientsModule {}
