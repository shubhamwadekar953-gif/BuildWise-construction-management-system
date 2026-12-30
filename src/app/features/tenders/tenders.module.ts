import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { BidComparisonComponent } from './bid-comparison.component';
import { TENDERS } from './tenders.config';

@NgModule({
  declarations: [BidComparisonComponent],
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes({ ...TENDERS, extras: [BidComparisonComponent] })])],
})
export class TendersModule {}
