import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, Input, NgZone, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import type { Chart } from 'chart.js';
import { Subject } from 'rxjs';
import { skip, takeUntil } from 'rxjs/operators';
import { AuthService } from '../../core/services/auth.service';
import { ThemeService } from '../../core/services/ui.services';
import { formatMoney } from '../pipes/pipes';

export interface ChartSeries { label: string; data: number[]; }

/** Leaves about two thirds of the width to the bars. */
export const shorten = (label: string, width: number): string => { const max = Math.max(12, Math.floor(width / 3 / 6.5)); return label.length > max ? `${label.slice(0, max - 1).trimEnd()}…` : label; };

/** Bar or line chart that follows the theme, with a legend, hover values and an equivalent table. */
@Component({
  selector: 'app-chart', changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top"><ul *ngIf="series.length > 1"><li *ngFor="let s of series; let i = index"><i [style.background]="'var(--s' + (i + 1) + ')'"></i>{{ s.label }}</li></ul><button class="btn quiet sm" (click)="table = !table">{{ table ? 'Show chart' : 'Show values' }}</button></div>
    <div class="plot" [style.height.px]="height" [hidden]="table"><canvas #canvas role="img" [attr.aria-label]="title"></canvas></div>
    <div *ngIf="table" class="table-wrap" [style.max-height.px]="height"><table class="table"><thead><tr><th>{{ axis }}</th><th *ngFor="let s of series" class="right">{{ s.label }}</th></tr></thead><tbody><tr *ngFor="let l of labels; let i = index"><td>{{ l }}</td><td *ngFor="let s of series" class="right">{{ format(s.data[i], false) }}</td></tr></tbody></table></div>`,
  styles: ['.top{display:flex;align-items:center;gap:12px;margin-bottom:8px}ul{display:flex;gap:16px;flex-wrap:wrap}li{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink-2)}i{width:10px;height:10px;border-radius:2px}button{margin-left:auto}.plot{position:relative}[hidden]{display:none}.table-wrap{overflow:auto}'],
})
export class ChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() type: 'bar' | 'line' = 'bar'; @Input() labels: string[] = []; @Input() series: ChartSeries[] = []; @Input() title = 'Chart'; @Input() axis = 'Period';
  @Input() height = 240; @Input() horizontal = false; @Input() unit: 'money' | 'number' | 'percent' = 'number';
  @ViewChild('canvas') canvas!: ElementRef<HTMLCanvasElement>;
  table = false;
  private chart?: Chart; private Engine?: typeof Chart; private gone = false;
  private readonly destroy$ = new Subject<void>();
  constructor(private theme: ThemeService, private zone: NgZone, private auth: AuthService) {}

  /** The chart library is a separate file, fetched when the first chart is needed. */
  ngAfterViewInit(): void { void import('./chart-engine').then((m) => { if (this.gone) return; this.Engine = m.Chart; this.draw(); }); this.theme.theme$.pipe(skip(1), takeUntil(this.destroy$)).subscribe(() => this.draw()); }
  ngOnChanges(): void { if (this.canvas) this.draw(); }
  ngOnDestroy(): void { this.gone = true; this.destroy$.next(); this.destroy$.complete(); this.chart?.destroy(); }
  format = (v: number, compact = true): string => this.unit === 'money' ? formatMoney(v, this.auth.currency, compact) : this.unit === 'percent' ? `${v}%` : Number(v ?? 0).toLocaleString('en-IN');

  private draw(): void {
    const Engine = this.Engine; if (!Engine) return;
    const css = getComputedStyle(document.documentElement);
    const token = (n: string) => css.getPropertyValue(n).trim();
    const font = { family: "Inter, sans-serif", size: 11.5 };
    const value = { grid: { color: token('--line'), drawBorder: false }, ticks: { color: token('--ink-2'), font, maxTicksLimit: 5, callback: (v: string | number) => this.format(Number(v)) }, beginAtZero: true };
    const category = { grid: { display: false, drawBorder: false }, ticks: { color: token('--ink-2'), font, maxRotation: 0, autoSkipPadding: 12 } };
    this.zone.runOutsideAngular(() => {
      this.chart?.destroy();
      this.chart = new Engine(this.canvas.nativeElement, {
        type: this.type,
        data: { labels: this.labels, datasets: this.series.map((s, i) => { const c = token(`--s${i + 1}`); return { label: s.label, data: s.data, backgroundColor: c, borderColor: this.type === 'line' ? c : token('--surface'), borderWidth: this.type === 'line' ? 2 : { top: 0, bottom: 0, left: 1, right: 1 }, borderRadius: 4, maxBarThickness: 22, pointRadius: 0, pointHoverRadius: 5, pointHitRadius: 16, tension: 0 } as any; }) },
        options: {
          responsive: true, maintainAspectRatio: false, animation: false, indexAxis: this.horizontal ? 'y' : 'x', interaction: { mode: 'index', intersect: false, axis: this.horizontal ? 'y' : 'x' },
          // Long names lose their end, not their beginning; the tooltip and the value table show them in full.
          scales: this.horizontal ? { x: value as any, y: { ...category, ticks: { ...category.ticks, callback: (_: unknown, i: number) => shorten(this.labels[i] ?? '', this.canvas.nativeElement.clientWidth) } } as any } : { x: category as any, y: value as any },
          plugins: { tooltip: { backgroundColor: token('--nav-bg'), titleFont: font, bodyFont: font, padding: 10, boxPadding: 4, callbacks: { label: (c) => ` ${c.dataset.label}: ${this.format(Number(c.raw), false)}` } } },
        },
      });
    });
  }
}
