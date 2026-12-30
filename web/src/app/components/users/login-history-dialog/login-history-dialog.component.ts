import { Component, ViewChild } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { IconProp } from '@fortawesome/fontawesome-svg-core';
import { faArrowsRotate, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { UsersService } from '../../../services/users.service';
import { LoginLogRecord } from '../../../../types';
import { DateStrPipe } from '../../../utils/pipes/date_pipe';
import { TranslatePipe } from '../../../i18n/translate.pipe';

/** The sign-ins and logouts of a user, newest first (for those who manage users). */
@Component({
  selector: 'app-login-history-dialog',
  standalone: true,
  imports: [TranslatePipe, ModalDialogComponent, NgFor, NgIf, DateStrPipe, FaIconComponent],
  templateUrl: './login-history-dialog.component.html'
})
export class LoginHistoryDialogComponent {
  @ViewChild('dialog') dialog!: ModalDialogComponent;
  records: LoginLogRecord[] = [];
  user_name = '';
  loading = true;
  failed = false;
  faArrowsRotate: IconProp = faArrowsRotate;
  faTriangleExclamation: IconProp = faTriangleExclamation;

  constructor(private usersService: UsersService) {}

  open(user_id: number, user_name: string) {
    this.user_name = user_name;
    this.loading = true;
    this.failed = false;
    this.records = [];
    this.usersService.get_login_log(user_id).subscribe({
      next: records => { this.records = records; this.loading = false; },
      error: () => { this.loading = false; this.failed = true; }
    });
    this.dialog.open();
  }

  place(record: LoginLogRecord): string {
    return [record.city, record.country].filter(p => !!p).join(', ');
  }
}
