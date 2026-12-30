import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { CONTRACTORS } from './contractors.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(CONTRACTORS)])],
})
export class ContractorsModule {}
