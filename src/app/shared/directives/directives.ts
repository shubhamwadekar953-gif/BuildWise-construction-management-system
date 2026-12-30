import { AfterViewInit, Directive, ElementRef, Input, TemplateRef, ViewContainerRef } from '@angular/core';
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
@Directive({ selector: '[appAutofocus]' })
export class AutofocusDirective implements AfterViewInit {
  constructor(private el: ElementRef<HTMLElement>) {}
  ngAfterViewInit(): void { setTimeout(() => this.el.nativeElement.focus()); }
}
