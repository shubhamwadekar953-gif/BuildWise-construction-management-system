import { NgForOf } from '@angular/common';
import { AfterViewInit, ChangeDetectorRef, Directive, ElementRef, Input, NgZone, OnDestroy, TemplateRef, ViewContainerRef } from '@angular/core';
import { AuthService } from '../../core/services/auth.service';

/** *appCan="'invoices:create'" renders content only for people holding the permission. */
@Directive({ selector: '[appCan]' })
export class CanDirective {
  private shown = false;
  constructor(private tpl: TemplateRef<unknown>, private view: ViewContainerRef, private auth: AuthService) {}
  @Input() set appCan(permission: string | undefined) {
    const allowed = this.auth.can(permission);
    if (allowed && !this.shown) this.view.createEmbeddedView(this.tpl);
    if (!allowed) this.view.clear();
    this.shown = allowed;
  }
}
/**
 * Gives every *ngFor an identity for its rows: the record's id. When a list is loaded again, rows that are still there keep
 * their elements and pictures and only changed text is written. A template that names its own trackBy keeps it.
 */
export const rowIdentity = (_: number, row: any): unknown => row?._id ?? row?.id ?? row;
@Directive({ selector: '[ngFor][ngForOf]' })
export class RowIdentityDirective { constructor(list: NgForOf<unknown>) { list.ngForTrackBy = rowIdentity; } }

/** *appWhenVisible creates its content, and so its requests, when the surrounding box is about to be seen. */
@Directive({ selector: '[appWhenVisible]' })
export class WhenVisibleDirective implements AfterViewInit, OnDestroy {
  private observer?: IntersectionObserver;
  constructor(private tpl: TemplateRef<unknown>, private view: ViewContainerRef, private zone: NgZone, private cdr: ChangeDetectorRef) {}
  ngAfterViewInit(): void {
    const box = (this.view.element.nativeElement as Node).parentElement;
    if (!box || !('IntersectionObserver' in window)) { this.show(); return; }
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { this.observer?.disconnect(); this.zone.run(() => this.show()); } }, { rootMargin: '200px' });
      this.observer.observe(box);
    });
  }
  ngOnDestroy(): void { this.observer?.disconnect(); }
  private show(): void { this.view.createEmbeddedView(this.tpl); this.cdr.markForCheck(); }
}
@Directive({ selector: '[appAutofocus]' })
export class AutofocusDirective implements AfterViewInit {
  constructor(private el: ElementRef<HTMLElement>) {}
  ngAfterViewInit(): void { setTimeout(() => this.el.nativeElement.focus()); }
}
