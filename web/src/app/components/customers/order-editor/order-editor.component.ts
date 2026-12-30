import { ChangeDetectorRef, Component, ElementRef, HostListener, OnInit, TemplateRef, ViewChild, inject } from '@angular/core';
import { NgbModal, NgbModalRef } from '@ng-bootstrap/ng-bootstrap';
import { SingleHatCalculatorComponent } from '../single-hat-calculator/single-hat-calculator.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ToastService } from '../../../services/toast.service';
import { OrdersService } from '../../../services/orders.service';
import { UsersService } from '../../../services/users.service';
import { firstValueFrom } from 'rxjs';
import { TranslationKey } from '../../../i18n/translation-keys';
import { PickAllocationDialogComponent } from '../pick-allocation-dialog/pick-allocation-dialog.component';
import { PickTailsDialogComponent } from '../pick-tails-dialog/pick-tails-dialog.component';
import { OrderDetails, PickSegments, OrderMaterialSource, OrderStatusHistoryRecord, Status, STATUS_TRANSITIONS } from '../../../../types';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight, faArrowsRotate, faPencil, faSave, faSitemap, faTriangleExclamation, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { DateStrPipe } from "../../../utils/pipes/date_pipe";
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { SortBabiesPipe } from "../../../utils/pipes/sort-babies-pipe";
import { PrefixPipe } from "../../../utils/pipes/prefix-pipe";
import html2pdf from 'html2pdf.js';
import { PageLoadingComponent } from "../../common/page-loading/page-loading.component";
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { WingDiagramComponent } from '../../wings/wing-diagram/wing-diagram.component';
import { DIAGRAM_PAGE, composeDiagramPages } from './order-diagram-page';
import { FormsModule } from '@angular/forms';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';

@Component({
  selector: 'app-order-editor',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, FormsModule, ModalDialogComponent, WingDiagramComponent, FaIconComponent, DateStrPipe, NgFor, SortBabiesPipe, PrefixPipe, NgIf, PageLoadingComponent, DecimalPipe, SingleHatCalculatorComponent, PickAllocationDialogComponent, PickTailsDialogComponent],
  templateUrl: './order-editor.component.html',
  styleUrl: './order-editor.component.scss'
})
export class OrderEditorComponent implements OnInit {
  orderDetails: OrderDetails = {
    /*✓*/ id: 0,
    /*✓*/ hat_id_with_customer: '',
    /*✓*/ isurgent: false,
    /*✓*/ customer_name: '',
    /*✓*/ wall_material: '',
    /*✓*/ wall_material_color: '',
    /*✓*/ kippa_size: 0,
    /*✓*/ diameter_inches: 0,
    /*✓*/ wing_quantity: 0,
    /*✓*/ crown_material: '',
    /*✓*/ crown_material_color: '',
    /*✓*/ wall_allocation_id: 0,
    /*✓*/ crown_allocation_id: 0,
    /*✓*/ tails_allocation_id_l: 0,
    /*✓*/ tails_allocation_id_r: 0,
    /*✓*/ crown_visible: 0,
    /*-*/ crown_length: 0,
    /*-*/ knife: 0,
    /*-*/ knife_id: null,
    /*✓*/ knife_name: null,
    /*✓*/ knife_width_cm: null,
    /*✓*/ split_l1: 1,
    /*-*/ top_tilt: 0,
    /*-*/ top_opening: 0,
    /*-*/ crown_tilt: 0,
    /*-*/ left_tilt: 0,
    /*-*/ right_tilt: 0,
    /*-*/ white_hair_notes: '',
    /*-*/ white_hair: false,
    /*✓*/ h_material_l: '',
    /*✓*/ h_material_color_l: '',
    /*✓*/ h_materiall_r: '',
    /*✓*/ h_material_color_r: '',
    /*-*/ shorten_top_by: 0,
    /*-*/ shorten_crown_by: 0,
    /*-*/ tails_overdraft_l: 0,
    /*-*/ tails_overdraft_r: 0,
    /*✓*/ mayler_width: 0,
    /*-*/ hl_width: 0,
    /*-*/ hr_width: 0,
    /*-*/ order_notes: '',
    /*✓*/ babies: [],
    /*-*/ wing_name: '',
    /*✓*/ create_date: null,
    /*✓*/ last_update_date: null,
    /*✓*/ last_status: ''
  };
  faArrowsRotate: IconDefinition = faArrowsRotate;
  faSave: IconDefinition = faSave;
  faArrowLeft: IconDefinition = faArrowLeft;
  faPencil: IconDefinition = faPencil;
  faSitemap: IconDefinition = faSitemap;
  faTriangleExclamation: IconDefinition = faTriangleExclamation;
  customer_id: number = 0;
  loading: boolean = false;
  unsaved_changes: boolean = false;
  orders_list_back_to_link: string = "";
  orders_list_back_to_text: string = "";

  @ViewChild('printSection') printSection!: ElementRef;
  @ViewChild('screenDiagram') screenDiagram?: WingDiagramComponent;
  @ViewChild('status_dialog') status_dialog!: ModalDialogComponent;
  @ViewChild('status_history_dialog') status_history_dialog!: ModalDialogComponent;
  @ViewChild('material_sources_dialog') material_sources_dialog!: ModalDialogComponent;

  /** The dialog that edits the order (the hat calculator). */
  @ViewChild('edit_modal') edit_modal!: TemplateRef<unknown>;
  private modalService = inject(NgbModal);
  private edit_modal_ref: NgbModalRef | null = null;
  /** How many babies each wing position is missing (those the allocations still do not have). */
  missing_by_position: Record<string, number> = {};

  /** Where the material of each segment of the hat comes from (the dialog): allocation, bank, purchase and material. */
  material_sources: OrderMaterialSource[] = [];
  material_sources_loading: boolean = false;
  /** Only users who manage orders (R on orders) see where the material comes from (vendors and purchases). */
  can_see_material_sources: boolean = false;

  /** The status history of the order (the dialog), the latest first. */
  status_history: OrderStatusHistoryRecord[] = [];
  status_history_loading: boolean = false;

  /** Only users who manage orders (C, R or D on orders) change statuses, not those who only see their own customers' orders. */
  can_change_status: boolean = false;

  /** The change of the order's status (the dialog): the statuses it can be changed to from its current one, the choice and the notes. */
  allowed_statuses: Status[] = [];
  new_status: string = '';
  status_list_open: boolean = false;
  status_notes: string = '';

  /** The pages of the wing diagram in real size, as images for printing (none until they are drawn, see drawDiagramPages). */
  diagramPages: string[] = [];
  private diagramPageCanvases: HTMLCanvasElement[] = [];
  private diagramQueue: Promise<void> = Promise.resolve();
  /** Whether the printout and the PDF have the thick outline around the diagram (the user's choice, before printing). */
  thickOutline: boolean = false;
  private thickOutlineOrderId = 0;   // the order whose material set the checkbox
  /** What the Print button prints (the PDF always has everything): everything, the work order page only, or the diagram only (the user's choice). */
  print_scope: 'all' | 'sheet' | 'diagram' = 'all';

  constructor(
    private ordersService: OrdersService,
    private activatedRoute: ActivatedRoute,
    private router: Router, 
    private toastService: ToastService,
    private usersService: UsersService,
    private translation: TranslationService,
    private changeDetector: ChangeDetectorRef){
      // the texts of the diagram page are drawn on it
      this.translation.changed.pipe(takeUntilDestroyed()).subscribe(() => this.refreshDiagramPage());
      let nav = router.getCurrentNavigation();

      if (nav && nav.extras.state && nav.extras.state['info']) {
        if(nav.extras.state['info']['orders_list_back_to_link']){
          this.orders_list_back_to_link = nav.extras.state['info']['orders_list_back_to_link'];
        }
        if(nav.extras.state['info']['orders_list_back_to_text']){
          this.orders_list_back_to_text = nav.extras.state['info']['orders_list_back_to_text'];
        }
      }      
  }

  ngOnInit(): void {
      const id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));
      this.customer_id = Number(this.activatedRoute.snapshot.queryParamMap.get('customer_id'));
      this.can_change_status = this.usersService.does_user_have_access_to_area(this.usersService.currentUserValue,
        ['C', 'R', 'D'].map(permission => ({ area: 'orders', permission })));
      this.can_see_material_sources = this.usersService.does_user_have_access_to_area(this.usersService.currentUserValue,
        [{ area: 'orders', permission: 'R' }]);
      this.getOrder(id);
  }

  async getOrder(id: number){
    this.loading = true;
    this.orderDetails = await firstValueFrom(this.ordersService.getOrder(id));
    // the thick outline is on when the wall or crown material says so (once per order: not again when the order reloads after a change)
    if(this.thickOutlineOrderId !== this.orderDetails.id) {
      this.thickOutlineOrderId = this.orderDetails.id;
      this.thickOutline = !!this.orderDetails.thick_outline_in_print;
    }
    //console.dir(this.orderDetails);
    this.missing_by_position = this.positions_missing();
    this.loading = false;
    this.refreshDiagramPage();   // in the background, so that printing is ready
  }

  /** The babies missing of each length, shared out between the positions of that length (the changed ones first). */
  private positions_missing(): Record<string, number> {
    const result: Record<string, number> = {};
    const per_position = this.orderDetails.wing_quantity * (this.orderDetails.num_of_hats || 1);
    for (const missing of this.orderDetails.missing_babies ?? []) {
      let left = missing.still_missing ?? missing.count;
      for (const position of missing.positions) {
        const count = Math.min(per_position, left);
        if (count > 0) {
          result[position] = count;
          left -= count;
        }
      }
    }
    return result;
  }

  get has_missing_babies(): boolean {
    return (this.orderDetails.missing_babies ?? []).some(m => (m.still_missing ?? m.count) > 0);
  }

  get can_edit(): boolean {
    return !!this.orderDetails.can_edit && (this.orderDetails.last_status == Status.new || this.orderDetails.last_status == Status.tentative);
  }

  @ViewChild('pick_allocation_dialog') pick_allocation_dialog!: PickAllocationDialogComponent;
  @ViewChild('pick_tails_dialog') pick_tails_dialog!: PickTailsDialogComponent;

  readonly pick_keys: Record<PickSegments, TranslationKey> = {
    wall: 'customers:order_editor.tentative.pick_wall',
    crown: 'customers:order_editor.tentative.pick_crown',
    both: 'customers:order_editor.tentative.pick_both'
  };

  /** The allocations still to pick: one for both parts when they are of the same material, otherwise one for each. */
  get pick_links(): PickSegments[] {
    const pending = this.orderDetails.pending_segments ?? [];
    return pending.length == 2 && this.orderDetails.hat_material_id == this.orderDetails.crown_material_id ? ['both'] : pending;
  }

  /** The hair extension (cm) of an L baby, 0 when it has none. */
  hair_extension_for(position: string): number {
    const extensions = this.orderDetails.hair_extensions;
    return extensions?.positions.includes(position.toUpperCase()) ? extensions.length : 0;
  }

  get has_tails_overdraft(): boolean {
    return Number(this.orderDetails.tails_overdraft_l) > 0 || Number(this.orderDetails.tails_overdraft_r) > 0;
  }

  /** A side (HL, HR) has a tails overdraft and no tails allocation: one can be picked for it. */
  get can_pick_tails(): boolean {
    const d = this.orderDetails;
    return (Number(d.tails_overdraft_l) > 0 && !(Number(d.tails_allocation_id_l) > 0)) ||
      (Number(d.tails_overdraft_r) > 0 && !(Number(d.tails_allocation_id_r) > 0));
  }

  open_pick_tails() {
    this.pick_tails_dialog.open(this.orderDetails.id);
  }

  open_pick(segments: PickSegments) {
    const crown = segments == 'crown';
    this.pick_allocation_dialog.open(this.orderDetails.id, segments,
      crown ? this.orderDetails.crown_material : this.orderDetails.wall_material,
      crown ? this.orderDetails.crown_material_color : this.orderDetails.wall_material_color);
  }

  open_edit() {
    this.edit_modal_ref = this.modalService.open(this.edit_modal, { fullscreen: true, backdrop: 'static', keyboard: false, scrollable: true });
  }

  close_edit_dialog() {
    this.edit_modal_ref?.close();
    this.edit_modal_ref = null;
  }

  order_was_updated() {
    this.close_edit_dialog();
    this.getOrder(this.orderDetails.id);
  }

  goToCustomersList(){
    this.router.navigate(['inventory/customer/orders'], { 
      queryParams: {
        customer_id: this.customer_id
      },
      state: {
        info: {
          customer_name: this.orderDetails.customer_name,
          back_to_link: this.orders_list_back_to_link,
          back_to_text: this.orders_list_back_to_text
        }
      }
    });
  }

  /** The statuses the order can be changed to (none when it is in a final status, or the user may not change statuses). */
  get next_statuses(): Status[] {
    const statuses = this.can_change_status ? (STATUS_TRANSITIONS[this.orderDetails.last_status as Status] ?? []) : [];
    // while babies are missing, the order can only be cancelled
    return this.has_missing_babies ? statuses.filter(status => status == Status.cancelled) : statuses;
  }

  openUpdateStatus(){
    this.allowed_statuses = this.next_statuses;
    if (this.orderDetails.id <= 0 || this.allowed_statuses.length == 0) {
      return;
    }
    this.new_status = this.allowed_statuses.length == 1 ? this.allowed_statuses[0] : '';
    this.status_notes = '';
    this.status_list_open = false;
    this.status_dialog.open();
  }

  choose_status(status: string){
    this.new_status = status;
    this.status_list_open = false;
  }

  /** The dialog is only closed by "Change status" when a status was chosen. */
  canConfirmStatus = (): boolean => this.new_status !== '';

  statusConfirmed(){
    const order_id = this.orderDetails.id;
    const status = this.new_status;
    this.ordersService.changeOrderStatus(order_id, status, this.status_notes).subscribe({
      next: (result) => {
        this.orderDetails.last_status = result.order_status;
        this.orderDetails.last_update_date = new Date(result.date);
        this.toastService.showSuccess(this.translation.t('customers:order_editor.status_updated', { status: this.translation.enumLabel('customers:order_status.', result.order_status) }));
        if (this.orderDetails.missing_babies?.length) {
          this.getOrder(order_id);   // the missing babies were taken, or the order was cancelled
        }
      },
      error: (error) => {
        console.log(error);
        this.toastService.showError(error?.error?.message || this.translation.t('customers:order_editor.status_update_failed'));
      }
    });
  }

  /** The statuses the order has had, the latest first. */
  openHistoryDialog(){
    if (this.orderDetails.id <= 0) {
      return;
    }
    this.status_history = [];
    this.status_history_loading = true;
    this.ordersService.getOrderStatusHistory(this.orderDetails.id).subscribe({
      next: (records) => {
        this.status_history = records;
        this.status_history_loading = false;
      },
      error: (error) => {
        console.log(error);
        this.status_history_loading = false;
        this.toastService.showError(error?.error?.message || this.translation.t('customers:order_editor.status_history_failed'));
      }
    });
    this.status_history_dialog.open();
  }

  /** Where the material of the wall, the crown, HL and HR comes from: allocation - bank - purchase - material. */
  openMaterialSourcesDialog(){
    if (this.orderDetails.id <= 0) {
      return;
    }
    this.material_sources = [];
    this.material_sources_loading = true;
    this.ordersService.getOrderMaterialSources(this.orderDetails.id).subscribe({
      next: (sources) => {
        this.material_sources = sources;
        this.material_sources_loading = false;
      },
      error: (error) => {
        console.log(error);
        this.material_sources_loading = false;
        this.toastService.showError(error?.error?.message || this.translation.t('customers:order_editor.material_sources_failed'));
      }
    });
    this.material_sources_dialog.open();
  }

  /** The print styles apply to the sheet only while printing (also for Ctrl+P, not just the Print button). */
  @HostListener('window:beforeprint')
  beforePrint() {
    document.body.classList.add('printing-order');
  }

  @HostListener('window:afterprint')
  afterPrint() {
    document.body.classList.remove('printing-order');
  }

  /** Draws the diagram page again (one at a time). */
  refreshDiagramPage(): Promise<void> {
    this.diagramQueue = this.diagramQueue.then(() => this.drawDiagramPages()).catch(error => console.error(error));
    return this.diagramQueue;
  }

  /**
   * The pages of the wing diagram in real size (1 cm of the knife is 1 cm on paper): the diagram is drawn for paper by the wing
   * diagram component (turned and with its bottom cut off, as far as the babies allow, when that lets it fit one page, see
   * print-fit.ts) and cut into pages that overlap when it is bigger than one page, each with a small title
   * (order-diagram-page.ts). The images are shown by the print styles, and added to the PDF.
   */
  private async drawDiagramPages() {
    await new Promise(resolve => setTimeout(resolve));   // after the page has the order, so that the diagram has its knife and babies
    const diagram = this.screenDiagram;
    this.diagramPageCanvases = [];
    this.diagramPages = [];
    if (!diagram || this.orderDetails.id <= 0 || !(await diagram.whenReady())) {
      return;
    }
    const printed = diagram.renderForPrint({ widthMm: DIAGRAM_PAGE.widthMm, heightMm: DIAGRAM_PAGE.heightMm - DIAGRAM_PAGE.captionMm }, this.thickOutline);
    if (!printed) {
      return;
    }
    const t = this.translation;
    const pages = composeDiagramPages(printed, {
      title: `${t.t('customers:order_editor.job_order', { number: '#' + this.orderDetails.id })} - ${t.t('customers:order_editor.diagram_title')}: ${this.orderDetails.wing_name}`,
      rtl: t.dir === 'rtl'
    });
    this.diagramPageCanvases = pages;
    this.diagramPages = pages.map(page => page.toDataURL('image/png'));
  }

  async print() {
    // the diagram pages are needed unless only the work order page is printed (the styles hide what is not in the scope)
    if (this.print_scope != 'sheet') {
      await this.refreshDiagramPage();
      if (!this.diagramPages.length) {
        this.toastService.showError(this.translation.t('customers:order_editor.diagram_failed'));
        if (this.print_scope == 'diagram') {
          return;
        }
      }
      this.changeDetector.detectChanges();   // the images of the diagram pages are in the sheet
      const images = Array.from(this.printSection.nativeElement.querySelectorAll('.diagram-sheet img')) as HTMLImageElement[];
      await Promise.all(images.map(image => image.decode().catch(() => { })));
    }
    window.print();
  }

  async exportPdf(): Promise<void> {
    await this.refreshDiagramPage();
    const diagram_pages = this.diagramPageCanvases;
    if (!diagram_pages.length) {
      this.toastService.showError(this.translation.t('customers:order_editor.diagram_failed'));
    }
    const options = {
      margin:       10,
      filename:     `order_${this.orderDetails.id}-${this.orderDetails.hat_id_with_customer}.pdf`,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2 },
      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    // the sheet (without the diagram on the screen, which is data-html2canvas-ignore)...
    const worker = html2pdf().from(this.printSection.nativeElement).set(options);
    if (!diagram_pages.length) {
      worker.save();
      return;
    }
    // ...and the pages of the diagram after it, in the printable area (the same as when printing), so it is 1:1
    const pdf = await worker.toPdf().get('pdf');
    for (const page of diagram_pages) {
      pdf.addPage('a4', 'portrait');
      pdf.addImage(page.toDataURL('image/png'), 'PNG', options.margin, options.margin, DIAGRAM_PAGE.widthMm, DIAGRAM_PAGE.heightMm);
    }
    pdf.save(options.filename);
  }

}
