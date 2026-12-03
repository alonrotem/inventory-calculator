import { Component, EventEmitter, Input, Output, ViewChild, inject } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faArrowsRotate, faCloudDownload, faTrashAlt, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { BackupService } from '../../../services/backup.service';
import { ToastService } from '../../../services/toast.service';
import { UsersService } from '../../../services/users.service';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { ConfirmationDialogComponent } from '../../common/confirmation-dialog/confirmation-dialog.component';

/**
 * The dialog of the backups saved on the server (the newest first): each one can be downloaded, and deleted (with D on backup).
 * With `selectable`, a click on a row chooses that backup (and closes the dialog).
 */
@Component({
  selector: 'app-saved-backups-dialog',
  standalone: true,
  imports: [TranslatePipe, FaIconComponent, ModalDialogComponent, ConfirmationDialogComponent],
  templateUrl: './saved-backups-dialog.component.html'
})
export class SavedBackupsDialogComponent {
  @Input() selectable: boolean = false;
  /** The file name of the chosen backup (only when selectable). */
  @Output() backupChosen = new EventEmitter<string>();
  /** The file name of a backup that was deleted. */
  @Output() backupDeleted = new EventEmitter<string>();
  /** How many backups are saved, after each loading; null when they cannot be listed (e.g. no permission). */
  @Output() countChanged = new EventEmitter<number | null>();

  @ViewChild('dialog') dialog!: ModalDialogComponent;
  @ViewChild('delete_confirmation') delete_confirmation!: ConfirmationDialogComponent;

  faArrowsRotate: IconDefinition = faArrowsRotate;
  faCloudDownload: IconDefinition = faCloudDownload;
  faTrashAlt: IconDefinition = faTrashAlt;

  backups: { filename: string, date: string }[] = [];
  loading: boolean = false;

  private backupService = inject(BackupService);
  private toastService = inject(ToastService);
  private usersService = inject(UsersService);
  private translation = inject(TranslationService);

  get can_delete(): boolean { return this.usersService.can('D', 'backup'); }

  open() {
    this.load();
    this.dialog.open();
  }

  load() {
    this.loading = true;
    this.backupService.getSavedBackups().subscribe({
      next: (backups) => {
        this.backups = backups;
        this.loading = false;
        this.countChanged.emit(backups.length);
      },
      error: () => {
        this.backups = [];
        this.loading = false;
        this.countChanged.emit(null);
      }
    });
  }

  choose(filename: string) {
    if (!this.selectable) {
      return;
    }
    this.backupChosen.emit(filename);
    this.dialog.onCancel();
  }

  download(filename: string) {
    this.backupService.downloadSavedBackup(filename).subscribe({
      next: (response) => {
        const url = window.URL.createObjectURL(new Blob([response.body!], { type: response.body!.type }));
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        window.URL.revokeObjectURL(url);
      },
      error: (err) => this.toastService.showError(err?.message || this.translation.t('backup:saved_failed'))
    });
  }

  async delete(filename: string) {
    const confirmed = await this.delete_confirmation.open_with_message({
      modalTitle: this.translation.t('backup:saved_delete_title'),
      modalText: this.translation.t('backup:saved_delete_text', { filename }),
      btnYesIcon: faTrashAlt,
      btnYesText: this.translation.t('common:actions.delete'),
      btnYesClass: 'btn-danger'
    });
    if (!confirmed) {
      return;
    }
    this.backupService.deleteSavedBackup(filename).subscribe({
      next: (response) => {
        this.toastService.showSuccess(response.message);
        this.backupDeleted.emit(filename);
        this.load();
      },
      error: (err) => {
        this.toastService.showError(err?.error?.message || this.translation.t('backup:saved_failed'));
        this.load();
      }
    });
  }
}
