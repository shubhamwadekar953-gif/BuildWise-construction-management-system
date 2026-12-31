import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterModule } from '@angular/router';
import { AvatarComponent, EmptyComponent, ErrorStateComponent, IconComponent, PageHeaderComponent, PaginatorComponent, PanelComponent, ProgressComponent, SkeletonComponent, StatComponent, StatStripComponent, StatusComponent } from './components/basic.components';
import { ChartComponent } from './components/chart.component';
import { ConfirmDialogComponent } from './components/dialogs';
import { FileUploadComponent } from './components/file-upload.component';
import { DynamicFormComponent, FormFieldComponent, LineItemsComponent } from './components/form.components';
import { CompareComponent, GalleryComponent, LightboxComponent, PhotoUploadDialog } from './components/gallery.components';
import { ListInsightComponent, RecordCardsComponent } from './components/list.components';
import { CoverComponent, PhotoComponent, ProjectCardComponent } from './components/photo.components';
import { AttachmentsComponent, CommentsComponent, HistoryComponent, TrailComponent, VersionsComponent } from './components/record.components';
import { RefSelectComponent } from './components/ref-select.component';
import { CellPipe, TableComponent } from './components/table.component';
import { AutofocusDirective, CanDirective, RowIdentityDirective, WhenVisibleDirective } from './directives/directives';
import { AgoPipe, DayPipe, FileSizePipe, HumanizePipe, MoneyPipe, RefLabelPipe } from './pipes/pipes';

const DECLARATIONS = [
  AvatarComponent, EmptyComponent, ErrorStateComponent, IconComponent, PageHeaderComponent, PaginatorComponent, PanelComponent, ProgressComponent, SkeletonComponent, StatComponent, StatStripComponent, StatusComponent,
  ChartComponent, ConfirmDialogComponent, FileUploadComponent, DynamicFormComponent, FormFieldComponent, LineItemsComponent, AttachmentsComponent, CommentsComponent, HistoryComponent, VersionsComponent, RefSelectComponent, TableComponent,
  CompareComponent, CoverComponent, GalleryComponent, LightboxComponent, ListInsightComponent, PhotoComponent, PhotoUploadDialog, ProjectCardComponent, RecordCardsComponent, TrailComponent,
  AutofocusDirective, CanDirective, RowIdentityDirective, WhenVisibleDirective, AgoPipe, CellPipe, DayPipe, FileSizePipe, HumanizePipe, MoneyPipe, RefLabelPipe,
];
const MODULES = [CommonModule, FormsModule, ReactiveFormsModule, RouterModule, MatAutocompleteModule, MatDialogModule, MatMenuModule, MatProgressBarModule, MatTooltipModule];

@NgModule({ imports: MODULES, declarations: DECLARATIONS, exports: [...MODULES, ...DECLARATIONS] })
export class SharedModule {}
