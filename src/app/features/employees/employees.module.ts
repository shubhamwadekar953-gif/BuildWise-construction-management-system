import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { EMPLOYEES } from './employees.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(EMPLOYEES)])],
})
export class EmployeesModule {}
