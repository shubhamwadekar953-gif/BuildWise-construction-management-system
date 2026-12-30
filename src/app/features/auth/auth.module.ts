import { NgModule } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedModule } from '../../shared/shared.module';
import { AuthShellComponent, ForgotPasswordPage, LoginPage, ResetPasswordPage } from './auth.pages';

@NgModule({
  declarations: [AuthShellComponent, LoginPage, ForgotPasswordPage, ResetPasswordPage],
  imports: [SharedModule, RouterModule.forChild([{ path: '', component: AuthShellComponent, children: [{ path: 'login', component: LoginPage, title: 'Sign in · BuildWise' }, { path: 'forgot-password', component: ForgotPasswordPage, title: 'Reset password · BuildWise' }, { path: 'reset-password', component: ResetPasswordPage, title: 'Choose a password · BuildWise' }, { path: '', pathMatch: 'full', redirectTo: 'login' }] }])],
})
export class AuthModule {}
