import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { STOCK_MOVEMENTS } from './stock-movements.config';

@NgModule({
  imports: [ResourceModule, RouterModule.forChild([...resourceRoutes(STOCK_MOVEMENTS)])],
})
export class StockMovementsModule {}
