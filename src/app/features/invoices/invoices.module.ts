import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { RecordPaymentComponent } from './record-payment.component';
import { INVOICES } from './invoices.config';

@NgModule({
  declarations: [RecordPaymentComponent],
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes({ ...INVOICES, extras: [RecordPaymentComponent] })])],
})
export class InvoicesModule {}
