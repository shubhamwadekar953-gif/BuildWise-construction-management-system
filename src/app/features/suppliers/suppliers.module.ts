import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { SUPPLIERS } from './suppliers.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(SUPPLIERS)])],
})
export class SuppliersModule {}
