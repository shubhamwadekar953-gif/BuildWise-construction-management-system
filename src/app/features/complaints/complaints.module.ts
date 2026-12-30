import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { COMPLAINTS } from './complaints.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(COMPLAINTS)])],
})
export class ComplaintsModule {}
