import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { ReceiveGoodsComponent } from './receive-goods.component';
import { PURCHASES } from './purchases.config';

@NgModule({
  declarations: [ReceiveGoodsComponent],
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes({ ...PURCHASES, extras: [ReceiveGoodsComponent] })])],
})
export class PurchasesModule {}
