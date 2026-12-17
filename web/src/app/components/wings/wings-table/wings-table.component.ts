import { AfterViewInit, Component, Input, OnChanges, OnInit, SimpleChanges, ViewChild, inject } from '@angular/core';
import { UsersService } from '../../../services/users.service';
import { ListParams, WingsList, WingsListItem } from '../../../../types';
import { PaginatorComponent } from '../../common/paginator/paginator.component';
import { faArrowsRotate, faPen, faSave, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { WingsService } from '../../../services/wings.service';
import { KnivesService } from '../../../services/knives.service';
import { knifeSvgOutline } from '../knife-editor/knife-render';
import { knifeLeftEdge, measureSpan } from '../knife-editor/knife-shape';
import { DateStrPipe } from "../../../utils/pipes/date_pipe";
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FaIconComponent, FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { ToastService } from '../../../services/toast.service';
import { StateService } from '../../../services/state.service';
import { NavigatedMessageComponent } from '../../common/navigated-message/navigated-message.component';
import { SettingsService } from '../../../services/settings.service';
import { PageLoadingComponent } from "../../common/page-loading/page-loading.component";
import { Observable } from 'rxjs';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { loadListSort, saveListSort } from '../../../utils/list-sort-storage';
import { PromptDialogComponent } from '../../common/prompt-dialog/prompt-dialog.component';
import { TranslationService } from '../../../i18n/translation.service';

@Component({
  selector: 'app-wings-table',
  standalone: true,
  imports: [TranslatePipe, DateStrPipe, RouterModule, NgFor, DecimalPipe, FaIconComponent, FontAwesomeModule, 
    PaginatorComponent, PaginatorComponent, PageLoadingComponent, NgIf, PromptDialogComponent],
  templateUrl: './wings-table.component.html',
  styleUrl: './wings-table.component.scss'
})
export class WingsTableComponent extends NavigatedMessageComponent implements OnInit, AfterViewInit, OnChanges {
  private usersService = inject(UsersService);
  /** The "new wing" button and the rename pencil are for users who may change wings (also through the orders of customers). */
  get can_create(): boolean { return this.usersService.can('U', 'wings', 'wings_through_orders'); }

  current_page = 1;
  rowsPerPage:number = 5;
  wingsList: WingsListItem[] = [];
  @ViewChild("paginator") paginator!: PaginatorComponent;
  faArrowsRotate: IconDefinition = faArrowsRotate;
  faPen: IconDefinition = faPen;
  faSave: IconDefinition = faSave;
  @ViewChild('rename_prompt') rename_prompt!: PromptDialogComponent;
  private renamedWing: WingsListItem | null = null;
  loading: boolean = true;
  totalRecords: number = 0;
  totalbabies: number = 0;
  @Input() customerId: number | null = null;
  @Input() full_width: boolean = false;
  @Input() show_title: boolean = true;
  @Input() showOnlyCustomerWings: boolean = false;
  

  constructor(
    private wingsService: WingsService, 
    private knivesService: KnivesService,
    private settingsService: SettingsService,
    private translation: TranslationService,
    router: Router, 
    stateService: StateService,
    toastService: ToastService,
    activatedRoute: ActivatedRoute  
  ) {
      super(toastService, stateService, router, activatedRoute);
  }

  async ngAfterViewInit() {
    this.rowsPerPage = await this.settingsService.getNumOfItemsPerPage();
    this.getWings(1);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['customerId'] || changes['showOnlyCustomerWings']) {
      this.loading = true;
      this.getWings(1);
    }
  }

  // sorting and filtering (by the server, before paging)
  // the sort the list was left with is kept, so that it opens the same way next time
  private static readonly SORT_KEY = 'wings';
  private static readonly SORT_COLUMNS = ['name', 'customer_code', 'knife', 'Left', 'Right', 'Top', 'Crown'];
  sortColumn?: string = loadListSort(WingsTableComponent.SORT_KEY, WingsTableComponent.SORT_COLUMNS)?.column;
  sortDirection: 'asc' | 'desc' = loadListSort(WingsTableComponent.SORT_KEY, WingsTableComponent.SORT_COLUMNS)?.direction ?? 'asc';
  filterColumn: string = '';        // '' : all columns
  filterText: string = '';
  assignedOnly: boolean = false;    // only the wings assigned to a customer
  private filterTimer: ReturnType<typeof setTimeout> | undefined;

  get filterActive(): boolean {
    return this.filterText.trim() !== '';
  }

  thumbnails: Record<number, { d: string; viewBox: string } | null> = {};
  /** By knife id: how far L1 starts from the knife's leftmost edge, in cm. The net height of the wing is shorter by it. */
  l1_offsets: Record<number, number> = {};

  /** The net height: the longest crown + the knife's width + L1, minus how far L1 starts from the knife's left edge, to the nearest 0.5 cm. */
  net_height(wing: WingsListItem): number {
    return Math.round((wing.net_height - (this.l1_offsets[wing.knife_id ?? 0] ?? 0)) * 2) / 2;
  }

  getWings (page: number){
    console.log(`Getting wings for page ${page} with customerId=${this.customerId} and showOnlyCustomerWings=${this.showOnlyCustomerWings}`);
    const list: ListParams = { page: page, perPage: this.rowsPerPage };
    if (this.sortColumn) {
      list.sort_column = this.sortColumn;
      list.sort_direction = this.sortDirection;
    }
    if (this.filterActive) {
      list.filter_expression = this.filterText.trim();
      if (this.filterColumn) {
        list.filter_column = this.filterColumn;
      }
    }
    const wlist: Observable<WingsList> = (this.customerId === null) ?
      this.wingsService.getWingsFiltered(list, this.assignedOnly):
      this.wingsService.getWings_for_customer(this.customerId, this.showOnlyCustomerWings || this.assignedOnly, list);

    wlist.subscribe(
      {
        next: (wings: WingsList) => {
          this.loading = false;
          this.current_page = page;
          this.wingsList = wings.data;
          this.paginator.pages = wings.meta.total_pages;
          this.paginator.current_page = wings.meta.page;
          this.totalRecords = wings.meta.total_records;
        },
        error: (error) => {
          console.log(error);
        }
      })
  }

  async ngOnInit() {
    // the pictures of the knives' shapes (by knife id), for the knife column
    this.knivesService.getKnives({ page: 0, perPage: 0 }, true).subscribe({
      next: knives => {
        this.thumbnails = Object.fromEntries(knives.data.map(k => [k.id, knifeSvgOutline(k)]));
        this.l1_offsets = Object.fromEntries(knives.data.map(k => {
          const nodes = (k.data?.nodes ?? []) as any[];
          const span = nodes.length >= 3 && k.data?.regions ? measureSpan(nodes, k.data.regions as any, p => p) : null;
          return [k.id, span ? Math.max(0, span.left - knifeLeftEdge(nodes, p => p)) : 0];
        }));
      },
      error: () => { }
    });
  }

  /** A column header was clicked: sort by it, ascending; again: descending. */
  sortBy(column: string) {
    if (this.sortColumn === column) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    }
    else {
      this.sortColumn = column;
      this.sortDirection = 'asc';
    }
    saveListSort(WingsTableComponent.SORT_KEY, { column: this.sortColumn, direction: this.sortDirection });
    this.getWings(1);
  }

  sortIndicator(column: string): string {
    return this.sortColumn === column ? (this.sortDirection === 'asc' ? '▲' : '▼') : '';
  }

  ariaSort(column: string): 'ascending' | 'descending' | 'none' {
    return this.sortColumn === column ? (this.sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
  }

  /** The filter text was typed: the list is asked for after a short pause in typing. */
  filterTextChanged(text: string) {
    this.filterText = text;
    clearTimeout(this.filterTimer);
    this.filterTimer = setTimeout(() => this.getWings(1), 300);
  }

  filterColumnChanged(column: string) {
    this.filterColumn = column;
    if (this.filterActive) {
      this.getWings(1);
    }
  }

  assignedOnlyChanged(checked: boolean) {
    this.assignedOnly = checked;
    this.getWings(1);
  }

  /** The pencil next to a wing's name: asks for the new name, which is saved right away. */
  rename(event: Event, wing: WingsListItem) {
    event.stopPropagation();    // not a click on the row (which opens the wing)
    this.renamedWing = wing;
    this.rename_prompt.modalValue = wing.name;
    this.rename_prompt.open();
  }

  rename_confirmed(new_name: string) {
    const listed = this.renamedWing;
    const name = (new_name ?? '').trim();
    this.renamedWing = null;
    if (!listed || !name || name === listed.name) {
      return;
    }
    this.wingsService.getWing(listed.id).subscribe({
      next: (wing) => {
        wing.name = name;
        this.wingsService.saveWing(wing).subscribe({
          next: (response) => {
            this.toastService.showSuccess(response?.message ?? this.translation.t('wings:list.renamed'));
            this.getWings(this.current_page);
          },
          error: (error) => this.toastService.showError(error.error?.message ?? this.translation.t('wings:list.rename_failed'))
        });
      },
      error: (error) => this.toastService.showError(error.error?.message ?? this.translation.t('wings:list.rename_failed'))
    });
  }

  clearFilter() {
    clearTimeout(this.filterTimer);
    this.filterText = '';
    this.getWings(1);
  }

  pageChange (page: number) {
    this.getWings(page);
  }

  showSuccess(text: string) {
		this.toastService.showError (text);
	}
}
