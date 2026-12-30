import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { AuditLogsPage } from './audit-logs.page';

@NgModule({ declarations: [AuditLogsPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: AuditLogsPage }])] })
export class AuditLogsModule {}
