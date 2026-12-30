import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, forwardRef, Input, Output } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { ApiError, Rec } from '../../core/models';
import { ApiService } from '../../core/services/api.service';

/** Uploads on selection. As a form control its value is the stored file's id. */
@Component({
  selector: 'app-file-upload', changeDetection: ChangeDetectionStrategy.OnPush, providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => FileUploadComponent), multi: true }],
  template: `<label class="drop" [class.over]="over" [class.busy]="busy" (dragover)="$event.preventDefault(); over = true" (dragleave)="over = false" (drop)="drop($event)">
      <input type="file" class="sr-only" [accept]="accept" (change)="choose($any($event.target))" [disabled]="busy || disabled"><app-icon [name]="file ? 'task' : 'upload_file'"></app-icon>
      <span class="truncate">{{ busy ? 'Uploading…' : file ? file.name : label }}</span><span class="small muted" *ngIf="!file && !busy">PDF, images, Office, DWG/DXF up to 25 MB</span></label><p *ngIf="error" class="small tone-bad" role="alert">{{ error }}</p>`,
  styles: ['.drop{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 14px;border:1px dashed var(--line-strong);border-radius:var(--radius);cursor:pointer;color:var(--ink-2)}.drop:hover,.over{background:var(--hover)}.drop:focus-within{outline:2px solid var(--brand)}.busy{opacity:.6}'],
})
export class FileUploadComponent implements ControlValueAccessor {
  @Input() path = 'files'; @Input() label = 'Choose a file or drop it here'; @Input() keep = true; @Output() uploaded = new EventEmitter<Rec>();
  readonly accept = '.pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.pptx,.dwg,.dxf,.txt,.csv';
  file: Rec | null = null; busy = false; over = false; error = ''; disabled = false;
  private change: (v: unknown) => void = () => undefined;
  constructor(private api: ApiService, private cdr: ChangeDetectorRef) {}
  choose(input: HTMLInputElement): void { const f = input.files?.[0]; input.value = ''; if (f) this.send(f); }
  drop(e: DragEvent): void { e.preventDefault(); this.over = false; const f = e.dataTransfer?.files[0]; if (f && !this.busy) this.send(f); }
  private send(f: File): void {
    this.busy = true; this.error = '';
    this.api.upload(f, this.path).pipe(finalize(() => { this.busy = false; this.cdr.markForCheck(); })).subscribe({
      next: (r) => { this.file = this.keep ? r : null; this.change(r._id); this.uploaded.emit(r); }, error: (e: ApiError) => (this.error = e.message),
    });
  }
  writeValue(v: Rec): void { this.file = v && typeof v === 'object' ? v : v ? this.file : null; this.cdr.markForCheck(); }
  registerOnChange(fn: (v: unknown) => void): void { this.change = fn; }
  registerOnTouched(): void { /* selection is the only interaction */ }
  setDisabledState(d: boolean): void { this.disabled = d; }
}
