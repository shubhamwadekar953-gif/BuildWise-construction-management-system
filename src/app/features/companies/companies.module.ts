import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { CompaniesPage } from './companies.page';

@NgModule({ declarations: [CompaniesPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: CompaniesPage }])] })
export class CompaniesModule {}
