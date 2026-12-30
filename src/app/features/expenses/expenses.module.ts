import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { EXPENSES } from './expenses.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(EXPENSES)])],
})
export class ExpensesModule {}
