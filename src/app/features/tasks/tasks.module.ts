import { DragDropModule } from '@angular/cdk/drag-drop';
import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ResourceModule, resourceRoutes } from '../resource/resource.module';
import { TaskBoardPage } from './task-board.page';
import { TASKS } from './tasks.config';

@NgModule({
  declarations: [TaskBoardPage],
  imports: [ResourceModule, DragDropModule, RouterModule.forChild([{ path: 'board', component: TaskBoardPage, data: { crumb: 'Board' } }, ...resourceRoutes(TASKS)])],
})
export class TasksModule {}
