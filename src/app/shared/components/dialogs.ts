import { Component, Inject, Injectable } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ConfirmData { title: string; message?: string; confirm: string; danger?: boolean; note?: 'optional' | 'required'; }

@Component({
  template: `<form (ngSubmit)="done()"><div class="dialog-head"><h2>{{ data.title }}</h2></div>
    <div class="dialog-body stack"><p *ngIf="data.message" class="muted">{{ data.message }}</p>
      <div class="field" *ngIf="data.note"><label for="note">{{ data.note === 'required' ? 'Reason' : 'Note (optional)' }}</label><textarea id="note" name="note" class="control" [(ngModel)]="note" maxlength="1000" appAutofocus></textarea></div></div>
    <div class="dialog-foot"><button type="button" class="btn" mat-dialog-close>Go back</button><button class="btn" [class.primary]="!data.danger" [class.danger]="data.danger" [disabled]="data.note === 'required' && !note.trim()">{{ data.confirm }}</button></div></form>`,
})
export class ConfirmDialogComponent {
  note = '';
  constructor(@Inject(MAT_DIALOG_DATA) public data: ConfirmData, private ref: MatDialogRef<ConfirmDialogComponent>) {}
  done(): void { this.ref.close({ note: this.note.trim() }); }
}

@Injectable({ providedIn: 'root' })
export class DialogService {
  constructor(private dialog: MatDialog) {}
  /** Emits the note when confirmed, null when dismissed. */
  ask(data: ConfirmData): Observable<{ note: string } | null> { return this.dialog.open(ConfirmDialogComponent, { data, width: '440px', maxWidth: '94vw' }).afterClosed().pipe(map((r) => r ?? null)); }
  confirm(title: string, message: string, confirm: string, danger = false): Observable<boolean> { return this.ask({ title, message, confirm, danger }).pipe(map(Boolean)); }
}
