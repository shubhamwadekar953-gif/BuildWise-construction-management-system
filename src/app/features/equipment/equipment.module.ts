import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { EQUIPMENT } from './equipment.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(EQUIPMENT)])],
})
export class EquipmentModule {}
