import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { ApprovalsPage } from './approvals.page';

@NgModule({ declarations: [ApprovalsPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: ApprovalsPage }])] })
export class ApprovalsModule {}
