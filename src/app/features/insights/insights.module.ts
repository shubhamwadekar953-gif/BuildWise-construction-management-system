import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { InsightsPage } from './insights.page';

@NgModule({ declarations: [InsightsPage], imports: [SharedModule, RouterModule.forChild([{ path: '', component: InsightsPage }])] })
export class InsightsModule {}
