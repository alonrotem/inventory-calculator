import { AfterViewInit, ChangeDetectorRef, Component, HostListener, Input, OnInit, viewChild, ViewChild, inject, Output, EventEmitter } from '@angular/core';
import { concat, toArray } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { NgSelectComponent, NgSelectModule } from '@ng-select/ng-select';
import { WingsService } from '../../../services/wings.service';
import { Bank_Allocation_Type, Customer, Customer_Bank_Baby_Allocation, CustomerHat, HairExtensions, KnifeListItem, OrderDetails, OrderUpdate, RawMaterialBasicDetails, Status, Wing, WingBaby, WingsListItem } from '../../../../types';
import { DecimalPipe, formatDate, JsonPipe, NgClass, NgFor, NgIf, NgTemplateOutlet } from '@angular/common';
import { WingDiagramComponent } from '../../wings/wing-diagram/wing-diagram.component';
import { WingBabyEdit, applyBabyEdit, followTop } from '../../wings/wing-diagram/wing-baby-edit';
import { PrefixPipe } from '../../../utils/pipes/prefix-pipe';
import { FilterPipe } from '../../../utils/pipes/filter-pipe';
import { Lightbox, LightboxModule } from 'ngx-lightbox';
import { GlobalsService } from '../../../services/globals.service';
import { faArrowDown, faArrowDown19, faArrowLeft, faArrowsRotate, faBasketShopping, faChartPie, faCopy, faLightbulb, faRecordVinyl, faRuler, faSave, faScissors, faTriangleExclamation, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { AllocationPickerComponent } from '../allocation-picker/allocation-picker.component';
import { StartsWithPipe } from '../../../utils/pipes/starts-with-pipe';
import { RawMaterialsService } from '../../../services/raw-materials.service';
import { AutocompleteLibModule } from 'angular-ng-autocomplete';
import { ConfirmationDialogComponent } from '../../common/confirmation-dialog/confirmation-dialog.component';
import { BabyLengthModalComponent } from '../../wings/baby-length-modal/baby-length-modal.component';
import { HatAllocationEditorPickerComponent } from '../hat-allocation-editor-picker/hat-allocation-editor-picker.component';
import { aggregated_babies, hats_calculated, HatsCalculatorService } from '../../../services/hats-calculator.service';
import { CustomersService } from '../../../services/customers.service';
import { KnivesService } from '../../../services/knives.service';
import { ActivatedRoute, NavigationExtras, Router, RouterLink } from '@angular/router';
import { OrdersService } from '../../../services/orders.service';
import { ToastService } from '../../../services/toast.service';
import { OrderAdvisorComponent } from "../order-advisor/order-advisor.component";
import { StateService } from '../../../services/state.service';
import { NavigatedMessageComponent } from '../../common/navigated-message/navigated-message.component';
import { OrderAssistantDialogComponent } from '../order-assistant-dialog/order-assistant-dialog.component';
import { ModalDialogComponent } from '../../common/modal-dialog/modal-dialog.component';
import { MiscUtils } from '../../../utils/misc-utils';
import { SortBabiesPipe } from '../../../utils/pipes/sort-babies-pipe';
import { CrownEditorComponent } from "../../wings/crown-editor/crown-editor.component";
import { WingsEditorComponent } from "../../wings/wings-editor/wings-editor.component";
import { PageLoadingComponent } from "../../common/page-loading/page-loading.component";

/*
sohortening top/crown with slider:
- shortens accordingly
- if the user manually updates a baby, 
    - it remains as the user wanted
    - the wing is in custom mode
    - updates the "unchanged wing" - just the baby
    - will be saved for the user
- if the user manually updates the top, the wing resores to its initial state, top slider is reset, and the wing is custom

save the wing
always use the loaded wing id.
if the wing was customized (not loaded for a custoemr, and changed), set its id to 0, and assign the customer to it

loading wing:
apply the sliders after the load
*/
import { TranslatePipe, TranslateEnumPipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { TranslationKey } from '../../../i18n/translation-keys';

@Component({
  selector: 'app-single-hat-calculator',
  standalone: true,
  imports: [TranslatePipe, TranslateEnumPipe, 
    NgSelectModule, FormsModule, NgFor, NgIf, DecimalPipe, NgClass,
    WingDiagramComponent, PrefixPipe, FilterPipe, StartsWithPipe, LightboxModule,
    AllocationPickerComponent, FaIconComponent, AutocompleteLibModule, BabyLengthModalComponent,
    FaIconComponent, ConfirmationDialogComponent, HatAllocationEditorPickerComponent, RouterLink,
    OrderAdvisorComponent, ModalDialogComponent, JsonPipe, SortBabiesPipe,
    CrownEditorComponent,
    WingsEditorComponent,
    PageLoadingComponent,
    NgTemplateOutlet,
    OrderAssistantDialogComponent
],
  templateUrl: './single-hat-calculator.component.html',
  styleUrl: './single-hat-calculator.component.scss'
})
export class SingleHatCalculatorComponent extends NavigatedMessageComponent implements OnInit, AfterViewInit {
  private translation = inject(TranslationService);


  wings: WingsListItem[] = []; //populating the list of wings to select
  raw_material_names: RawMaterialBasicDetails[] = []; //populating the raw material selectors
  raw_material_names_babies: RawMaterialBasicDetails[] = []; //populating the raw material selectors
  raw_material_names_tails: RawMaterialBasicDetails[] = []; //populating the raw material selectors

  /** Set to edit an existing order (new or tentative) instead of placing one: the materials and allocations are locked. */
  @Input() edit_order: OrderDetails | null = null;
  @Output() order_updated = new EventEmitter<void>();
  @Output() edit_closed = new EventEmitter<void>();
  saving_order = false;
  private order_wing: Wing | null = null;   // the wing as the order has it
  private edit_snapshot = '';               // empty until the order is loaded

  //the current customer object
  @Input() customer: Customer = {
    id: 0, name: '', business_name: '', email: '', phone: '', tax_id: '',
    created_at: new Date(), updated_at: new Date(), created_by: 0, updated_by: 0,
    banks: [], banks_baby_allocations: [], babies: [],
    customer_code: '', order_seq_number: 0, is_demo_customer: false,
    knives: [],
    default_mayler_width: null,
    default_num_of_wings_per_hat: null,
    is_disabled: false
  };

  //wing representations:
  //the original wing loaded from the DB
  customerHat: CustomerHat = {
    id: 0,
    hat_material_id: null,
    crown_material_id: null,
    wing_quantity: 44,
    customer_id: this.customer.id,
    shorten_top_by: 0,
    shorten_crown_by: 0,
    wing: {
      id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
      crown_width: null, split_l1: 1, babies: [], customers: []
    },
    wall_allocation_id: 0,
    crown_allocation_id: 0,
    tails_material_id_r: null,
    tails_material_id_l: null,
    tails_allocation_id_r: null,
    tails_allocation_id_l: null,
    mayler_width: 0.17,
    hl_width: 3.5,
    hr_width: 3.5,
    white_hair: false,
    white_hair_notes: '',
    hair_extensions: null,
    order_date: null,
    isurgent: false,
    order_notes: '',
    original_wing_name: '',
    crown_visible: 0,
    crown_length: 0,
    single_hat_orders: [],
    save_wing_for_customer: false,
    save_wing_name_for_customer: ''
  };
  //the wing without customizations (shorten top or crown)
  wing_unchanged: Wing = {
    id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
    crown_width: null, split_l1: 1, babies: [], customers: []
  };
  //the original wing loaded (uncustomized at all, in order to revert all changes)
  wing_original: Wing = {
    id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
    crown_width: null, split_l1: 1, babies: [], customers: []
  }; //to track changes in the wing
  
  @ViewChild("wing_selector") wing_selector!: NgSelectComponent;
  @ViewChild("length_editor") length_editor!: BabyLengthModalComponent;
  @ViewChild("confirm_action") confirm_action!: ConfirmationDialogComponent;
  //@ViewChild("reset_confirmation") reset_confirmation!: ConfirmationDialogComponent;
  //@ViewChild("order_confirmation") order_confirmation!: ConfirmationDialogComponent;
  @ViewChild("allocation_picker") allocation_picker!: HatAllocationEditorPickerComponent;
  @ViewChild("order_wing_adjustment") order_wing_adjustment!: ModalDialogComponent;
  @ViewChild("advisor") advisor!: OrderAdvisorComponent;
  @ViewChild("order_assistant") order_assistant!: OrderAssistantDialogComponent;
  @ViewChild("crown_editor_dialog") crown_editor_dialog! :ModalDialogComponent;
  @ViewChild("knife_selector") knife_selector! :NgSelectComponent;
  @ViewChild("advanced_wing_editor_dialog") advanced_wing_editor_dialog! :ModalDialogComponent;
  @ViewChild("advanced_wing_editor") advanced_wing_editor! :WingsEditorComponent;
  is_wing_customized: boolean = false;
  faArrowsRotate: IconDefinition = faArrowsRotate;
  faArrowLeft: IconDefinition = faArrowLeft;
  faBasketShopping:IconDefinition = faBasketShopping;
  faScissors:IconDefinition = faScissors;
  faRecordVinyl:IconDefinition = faRecordVinyl;
  faRuler:IconDefinition = faRuler;
  faTriangleExclamation:IconDefinition = faTriangleExclamation;
  faCopy: IconDefinition = faCopy;
  faArrowDown: IconDefinition = faArrowDown;
  faSave: IconDefinition = faSave;
  faLightbulb: IconDefinition = faLightbulb;

  private summary_table_instructions_key: TranslationKey | null = null;
  /** the instruction in the language in use: it follows a language change */
  get summary_table_instructions(): string { return this.summary_table_instructions_key ? this.translation.t(this.summary_table_instructions_key) : ""; }
  hat_babies: aggregated_babies[] = []; //containing aggregated babies with length, quantity and num of hats
  crown_babies: aggregated_babies[] = []; //crown_babies are used only if the allocations are split between hat and crown

  // when editing, the number of hats of the order is fixed
  private _order_amount: number = -1;
  get order_amount(): number { return this.edit_order ? this.order_hats : this._order_amount; }
  set order_amount(value: number) { this._order_amount = value; }
  total_babies_per_hat: number = 0;

  /** The number of hats to start with: what the allocations cover (up to 10), or one when they cover none (it will be tentative). */
  default_order_amount(): number {
    return this.total_num_of_possible_hats > 0 ? Math.min(this.total_num_of_possible_hats, 10) : 1;
  }

  /** The materials of the wall and the crown are picked (an order can be placed with them, tentative or not). */
  get materials_picked(): boolean {
    return (this.customerHat.hat_material_id ?? 0) > 0 && (this.customerHat.crown_material_id ?? 0) > 0;
  }

  /** The materials have banks for the customer, but the allocation of the wall or of the crown is not picked: the order is tentative. */
  get allocations_not_picked(): boolean {
    return !this.is_hat_tentative && this.materials_picked &&
      !((this.customerHat.wall_allocation_id ?? 0) > 0 && (this.customerHat.crown_allocation_id ?? 0) > 0);
  }

  /** The materials are picked, but the H material allocation of the left (HL) and/or the right (HR) is not picked: the order is tentative (the babies of the wall and the crown are still taken, when their allocations cover it). */
  get tails_missing_l(): boolean { return !this.tails_allocation_l; }
  get tails_missing_r(): boolean { return !this.tails_allocation_r; }
  get tails_allocations_missing(): boolean {
    return this.materials_picked && (this.tails_missing_l || this.tails_missing_r);
  }

  /** How many wings the picked H allocations (HL and HR) have tails for: half of the wings of a hat on each side (one allocation for both sides serves both). */
  get tails_capacity_wings(): number {
    const l = this.tails_allocation_l;
    const r = this.tails_allocation_r;
    if(!l || !r) {
      return 0;
    }
    if(l.id == r.id) {
      return Math.max(0, Math.floor(l.remaining_quantity));
    }
    return Math.max(0, Math.floor(Math.min(l.remaining_quantity, r.remaining_quantity) * 2));
  }

  /** An order can be placed: with covering allocations, or as tentative (materials without banks, allocations not picked, or without enough babies). */
  get can_place_order(): boolean {
    return !this.customer.is_demo_customer &&
      (this.is_hat_tentative || this.materials_picked || (this.total_num_of_possible_hats > 0 && this.customerHat.crown_allocation_id > 0 && this.customerHat.wall_allocation_id > 0));
  }

  private get wings_per_hat_for_tails(): number { return this.customerHat.wing_quantity > 0 ? this.customerHat.wing_quantity : 1; }

  /** How many of the hats the wall and crown allocations cover: the first ones take their babies, the others take none (and are tentative). */
  get covered_hats(): number {
    if(this.is_hat_tentative || this.allocations_not_picked || !(this.order_amount > 0)) {
      return 0;
    }
    return Math.max(0, Math.min(this.order_amount, this.total_num_of_possible_hats));
  }

  /** How many of the hats the picked H allocations (HL and HR) have the tails for. */
  get tails_covered_hats(): number {
    if(this.tails_allocations_missing || !(this.order_amount > 0)) {
      return 0;
    }
    return Math.max(0, Math.min(this.order_amount, Math.floor(this.tails_capacity_wings / this.wings_per_hat_for_tails)));
  }

  /** The hats which are not tentative: covered both by the babies of the wall and the crown, and by the tails of HL and HR. */
  get fully_covered_hats(): number {
    return Math.min(this.covered_hats, this.tails_covered_hats);
  }

  /** Why some hats of the order take no babies (nothing when all of them do) */
  private get babies_note(): string {
    if(!(this.order_amount > 0) || this.covered_hats >= this.order_amount) {
      return '';
    }
    if(this.is_hat_tentative) {
      return this.translation.t('customers:calc.adjust.tentative');
    }
    if(this.allocations_not_picked) {
      return this.translation.t('customers:calc.place.tentative_not_picked');
    }
    if(this.covered_hats <= 0) {
      return this.translation.t('customers:calc.place.tentative_insufficient');
    }
    const tentative = this.order_amount - this.covered_hats;
    return this.translation.t('customers:calc.place.tentative_partial', { count: tentative, covered: this.covered_hats, tentative });
  }

  /** Why some hats of the order are tentative because of the H material (HL / HR): nothing when the tails cover all of them */
  private get tails_note(): string {
    if(!(this.order_amount > 0) || this.tails_covered_hats >= this.order_amount) {
      return '';
    }
    if(this.tails_allocations_missing) {
      return this.translation.t(this.tails_missing_l && this.tails_missing_r ? 'customers:calc.place.tentative_tails_missing_both' :
        (this.tails_missing_l ? 'customers:calc.place.tentative_tails_missing_l' : 'customers:calc.place.tentative_tails_missing_r'));
    }
    if(this.tails_covered_hats <= 0) {
      return this.translation.t('customers:calc.place.tentative_tails_insufficient');
    }
    return this.translation.t('customers:calc.place.tentative_tails_partial', { covered: this.tails_covered_hats, total: this.order_amount });
  }

  /** Why some hats of the order are tentative (nothing when none is): the babies and/or the tails. */
  get tentative_note(): string {
    if(this.tentative_hats <= 0) {
      return '';
    }
    return [this.babies_note, this.tails_note].filter(note => !!note).join(' ');
  }

  get tentative_hats(): number {
    return this.order_amount > 0 ? this.order_amount - this.fully_covered_hats : 0;
  }

  /**
   * Sets which hats of the order take babies from the wall and crown allocations (the first ones, as long as they fit: babies_covered),
   * and which are tentative: those which are not covered by the babies, or by the tails of HL and HR (the first ones, as long as they fit).
   */
  private apply_tentative_split() {
    let babies_capacity = (this.is_hat_tentative || this.allocations_not_picked) ? 0 : this.max_number_of_wings_in_all_allocations;
    let tails_capacity = this.tails_allocations_missing ? 0 : this.tails_capacity_wings;
    let babies_covering = true;
    let tails_covering = true;
    this.customerHat.single_hat_orders.forEach(order => {
      const wings = order.wing_quantity * (order.num_of_hats || 1);
      babies_covering = babies_covering && wings > 0 && wings <= babies_capacity;
      if(babies_covering) {
        babies_capacity -= wings;
      }
      tails_covering = tails_covering && wings > 0 && wings <= tails_capacity;
      if(tails_covering) {
        tails_capacity -= wings;
      }
      order.babies_covered = babies_covering;
      order.is_tentative = !(babies_covering && tails_covering);
      order.status.order_status = order.is_tentative ? Status.tentative : Status.new;
    });
  }
  
  selected_wing_name:string = "";

  inch_to_cm: number = 2.54;
  cm_to_inch: number = 0.393701;

  // the id of the dummy wing a demo customer plays with: it exists only on the page (it is never saved), and is positive so that the page treats it as a selected wing
  static readonly DEMO_WING_ID = 2147483647;
  demo_wing_knife: number = 8;
  min_knife:number = 4;
  max_knife:number = 12.5;
  knife_steps: number = 0.5;

  // the knife widths the user can pick from
  arr_knives: {cm: number, inches: number, name?: string}[] = [];
  /*
  arr_knives: number[] = Array(
    (this.max_knife - this.min_knife)*2+1)
    .fill(this.min_knife)
    .map((_,i) => _ + i * this.knife_steps);
  */

  wing_knife: number = 0;

  // the knives the wing can have: the customer's knives (a demo customer: the knives allowed for demo customers)
  knife_options: {id: number, name: string, width_cm: number, crown_cm: number | null, calculate_wings_by_crown: boolean}[] = [];

  /** The number of wings per hat is calculated (from the diameter and the crown width) only with the knives which are set so. Otherwise it is the default, or what the user enters. */
  get wings_by_crown(): boolean {
    return !!this.knife_options.find(k => k.id == this.customerHat.wing?.knife_id)?.calculate_wings_by_crown;
  }
  selected_knife_id: number | null = null;
  
  min_wing_total_height:number = 15;
  max_wing_total_height:number = 30;
  wing_height_steps: number = 0.5;
  arr_wing_total_height = Array((this.max_wing_total_height - this.min_wing_total_height) * ( 1/this.wing_height_steps) + 1)
    .fill(this.min_wing_total_height).map((_,i) => { 
      return { 
        cm: ((_ + i * this.wing_height_steps) ),
        inches: ((_ + i * this.wing_height_steps) * this.cm_to_inch),
        disabled: false
      }
    }
  );
  wing_total_height: number = 0;

  min_height_for_wing:number = 0;
  max_height_for_wing:number = 0;

  min_kippa:number = 51;
  max_kippa:number = 61;
  kippa_steps: number = 0.5;
  /*
  arr_kippa: number[] = Array(
    (this.max_kippa - this.min_kippa)*2+1)
    .fill(this.min_kippa)
    .map((_,i) => _ + i * this.kippa_steps);
  */
  arr_kippa = Array((this.max_kippa - this.min_kippa) * ( 1/this.kippa_steps) + 1)
    .fill(this.min_kippa).map((_,i) => { 
      return { 
        cm: ((_ + i * this.kippa_steps) ),
        inches: ((_ + i * this.kippa_steps) * this.cm_to_inch),
        disabled: false
      }
    }
  );

  min_diameter:number = 11.5;
  max_diameter:number = 16.5;
  diameter_steps: number= 0.25;
  min_box:number = 4;
  box_steps:number = 0.5;

  arr_diameter = Array((this.max_diameter - this.min_diameter) * ( 1/this.diameter_steps) + 1)
    .fill(this.min_diameter).map((_,i) => { 
      return { 
        inches: (_ + i * this.diameter_steps), 
        cm: ((_ + i * this.diameter_steps) * this.inch_to_cm), 
        box: this.min_box + i * this.box_steps
      }
    }
  );

  kippa_size: number = 56;//this.min_kippa;
  diameter_inches: number = this.min_diameter;
  
  arr_mayler: number[] = [0.15, 0.17, 0.2];
  //hat_mayler = 0.17;

  arr_hr_hl: number[] = [3.5, 4, 4.5];
  hat_hr: number = 3.5;
  hat_hl: number = 3.5;

  //hat_crown_visible: number = 0;
  //hat_white_hair: boolean = false;
  //hat_white_hair_notes: string = '';

  //order_date: Date | null = null;
  //order_urgent: boolean = false;
  //order_notes: string = '';
  minDate = formatDate(Date.now(),'yyyy-MM-dd','en-US');

  wings_per_hat_in_order_previous_values: number[] = [];
  //wings_per_hat_in_order: number[] = [];
  max_number_of_wings_in_all_allocations: number = 0;
  allWingsInOrder: number = 0;
  calculated_hats_info: hats_calculated = {
    total_num_of_possible_hats: 0,
    hat_babies: [],
    tails_used_l: 0,
    tails_remaining_l: 0,
    tails_overdraft_l: 0,
    tails_used_r: 0,
    tails_remaining_r: 0,
    tails_overdraft_r: 0,
    max_num_of_hats_with_tails: 0,
    crown_babies: []
  };

  allow_shortening_material_babies_in_pairs: boolean = false;
  placing_order: boolean = false;

  //==================== old stuff below====================

  //server_url: string = environment.serverUrl;
  //album: any[] = [];
  //previewUrl:string = "";
  no_hat_img = "/assets/images/no-hat-picture-dark.png";
  no_hat_message = "No photo for this hat";
  previeImgTitle = this.no_hat_message;
  @ViewChild("diagram") diagram!: WingDiagramComponent;
  
  wall_alocation: Customer_Bank_Baby_Allocation | null = null;
  crown_allocation: Customer_Bank_Baby_Allocation | null = null;
  tails_allocation_l: Customer_Bank_Baby_Allocation | null = null;
  tails_allocation_r: Customer_Bank_Baby_Allocation | null = null;
  wall_allocation_units : string = "";
  crown_allocation_units : string = "";
  tails_allocation_units : string = "";
  use_the_same_allocation_for_wall_and_crown: Boolean = true;
  use_the_same_allocation_for_l_and_r_h_material: Boolean = true;
  /*
  num_of_allocations_with_wall_material = 0;
  num_of_allocations_with_crown_material = 0;
  num_of_allocations_with_tails_material = 0;
  */

  //allow_top_max_margin = 0;
  //allow_crown_max_margin = 0;
  baby_margin_min = 0;
  baby_margin_max = 1;
  baby_margin_step = 0.5;
  baby_margins_list: number[] = [];
  pending_allocation_area_selection = ""; // wall/crown
  faChartPie: IconDefinition = faChartPie;
  console=console;
  selected_wing_id: number | null = null;

  total_num_of_possible_hats: number = 0;
  highlight_lowest_number_in_table: boolean =  false;

  is_wall_materiail_tentative: boolean = false;
  is_crown_materiail_tentative: boolean = false;
  is_hat_tentative: boolean = false;

  is_hr_tentative: boolean = false;
  is_hl_tentative: boolean = false;

  loading: boolean = true;

  constructor(
    private customersService: CustomersService,
    private knivesService: KnivesService,
    private wingsService:WingsService,
    private lightbox: Lightbox,
    private globalsService: GlobalsService,
    private rawMaterialsService: RawMaterialsService,
    private hatsCalculatorService: HatsCalculatorService,
    activatedRoute: ActivatedRoute,
    private ordersService: OrdersService,
    router: Router, 
    stateService: StateService,
    toastService: ToastService     
  ) {
    super(toastService, stateService, router, activatedRoute);

    this.globalsService.themeChanged.subscribe((theme: string) => {
      this.no_hat_img = `/assets/images/no-hat-picture-${theme}.png`;
      this.previeImgTitle = this.no_hat_message;
    });
    this.baby_margins_list = Array.from({ length: (((this.baby_margin_max - this.baby_margin_min)*(1/this.baby_margin_step))+1) }, (v, k) => (this.baby_margin_min + this.baby_margin_step + ((k-1)*this.baby_margin_step)));
  }

  ngOnInit(): void {
 
  }

  ngAfterViewInit(): void {
    const customer_id = Number(this.activatedRoute.snapshot.queryParamMap.get('id'));

    this.length_editor.crown_babies_quantity_changed.subscribe((new_length: number) => this.crown_babies_quantity_changed(new_length));
    if(this.edit_order) {
      this.load_order_wing();
    }
    else this.wingsService.getWings_for_customer(customer_id).subscribe(wingsListInfo => {
      console.log("wingsListInfo: ", wingsListInfo);
      this.wings = wingsListInfo.data.sort((w1:WingsListItem, w2:WingsListItem) => {
        //this.console.log(w1.name);
        const w1_len = w1.name.match(/[^\d]*(\d*)[^\d]*/);
        const w2_len = w2.name.match(/[^\d]*(\d*)[^\d]*/);
        if(w1_len && w2_len && w1_len.length > 1 && w2_len.length > 1){
          return Number(w2_len[1]) - Number(w1_len[1]);
        }
        else {
          return 0;
        }
      });
      let selected_wing_id = Number(this.activatedRoute.snapshot.queryParamMap.get('wing_id'));
      if(selected_wing_id > 0) {
        this.selected_wing_id = selected_wing_id;
        this.wing_selected(selected_wing_id);
      }
      else {
        this.selected_wing_id = null;
      }
      this.getCustomer(customer_id);
    });

    this.no_hat_img = `/assets/images/no-hat-picture-${this.globalsService.currentTheme()}.png`;
    this.previeImgTitle = this.no_hat_message;

    this.allocation_picker.allocation_selected.subscribe({
      next: (selectedAllocation: Customer_Bank_Baby_Allocation) => {
        this.allocation_selected(selectedAllocation.id);
      }
    });

    this.order_wing_adjustment.confirm.subscribe({
      next: () => {
        /*
        this.customerHat.adjusted_wings_per_hat = this.wings_per_hat_in_order.join(",");

        //see if all hats have the same number of wings
        //(check the first hat, then see if any hat has a different number of wings).
        //if all hats have the same number of wings, set the order to reflect it.
        if(this.wings_per_hat_in_order.length > 0){
          let first_hat_wings = this.wings_per_hat_in_order[0];
          let hats_contain_vadied_num_of_wings = this.wings_per_hat_in_order.find(w => w != first_hat_wings);
          if(!hats_contain_vadied_num_of_wings){
            this.customerHat.wing_quantity = first_hat_wings;
          }
        }
          */
        this.placeOrderConfirmed();
      }
    });
    this.update_table_instructions();
  }

  getCustomer(id: number){
    //this.console.log("Getting customer with id " + id);
    if(id == 0)
      return;
    
    this.customersService.getCustomer(id).subscribe(
    {
      next: (customer: Customer) => {

        // the widths to pick from: the full range, for every customer (independent of the customer's knives)
        this.arr_knives = Array((this.max_knife - this.min_knife) * ( 1/this.knife_steps) + 1)
            .fill(this.min_knife).map((_,i) => {
              return {
                cm: ((_ + i * this.knife_steps) ),
                inches: ((_ + i * this.knife_steps) * this.cm_to_inch),
              }
            }
        );

        if(customer.is_demo_customer) {
          // the knives the demo customers may pick
          this.knivesService.getKnives({ page: 0, perPage: 0 }).subscribe({
            next: (knives) => {
              this.knife_options = knives.data
                .filter(k => !!k.allow_for_demo_customers)
                .map(k => ({ id: k.id, name: k.name, width_cm: k.width_cm, crown_cm: k.crown_cm ?? null, calculate_wings_by_crown: !!k.calculate_wings_by_crown }));
              this.sync_knife_selector();
            },
            error: () => { this.knife_options = []; }
          });
        }
        else {
          // the customer holds only the id and name of its knives, the width comes from the knives list
          this.knivesService.getKnives({ page: 0, perPage: 0 }).subscribe({
            next: (knives) => {
              this.knife_options = customer.knives
                .map(customer_knife => knives.data.find(k => k.id == customer_knife.id))
                .filter((k): k is KnifeListItem => !!k)
                .map(k => ({ id: k.id, name: k.name, width_cm: k.width_cm, crown_cm: k.crown_cm ?? null, calculate_wings_by_crown: !!k.calculate_wings_by_crown }));
              this.sync_knife_selector();
            },
            error: () => { this.knife_options = []; }
          });
        }

        //failed to fetch material with ID, returned an empty object
        if(Object.keys(customer).length == 0) {
          this.gotoCustomersList(this.translation.t('customers:editor.errors.not_found', { id }), true);
          return;
        }

        this.customer = customer;
        this.customerHat.customer_id = this.customer.id;
        if(this.customer.default_mayler_width)
          this.customerHat.mayler_width = this.customer.default_mayler_width;

        if(this.customer.default_num_of_wings_per_hat)
          this.customerHat.wing_quantity = this.customer.default_num_of_wings_per_hat;

        // a demo customer has no knife or wings of their own: an empty wing to play with
        if(this.customer.is_demo_customer && this.customerHat.wing.id <= 0){
          this.load_demo_wing();
        }

        this.rawMaterialsService.getRawMaterialBasicDetails(id).subscribe({
          next: (names)=> {
            this.raw_material_names = names;

            //--- find materials with baby allocations:
            //Find the ids of customer banks which have allocations of type babies
            let bank_ids_with_babies_allocations = this.customer.banks_baby_allocations
              .filter(alloc =>  alloc.allocation_type  == Bank_Allocation_Type.babies)
              .map(alloc => alloc.customer_bank_id);
            
            //Find the raw material IDs of those banks
            let raw_material_ids_with_baby_allocations = this.customer.banks
              .filter(bank => bank_ids_with_babies_allocations
              .find(id => id == bank.id))
              .map(a => a.raw_material_id);
            
            //filter the raw materials lists to only ones with baby allocations
            this.raw_material_names_babies = names;
              //.filter(material => raw_material_ids_with_baby_allocations.find(id => id == material.id));
            
            
            //--- find materials with tails allocations:
            //Find the ids of customer banks which have allocations of type babies
            let bank_ids_with_tails_allocations = this.customer.banks_baby_allocations
              .filter(alloc => alloc.allocation_type == Bank_Allocation_Type.tails)//Bank_Allocation_Type[Bank_Allocation_Type.tails])
              .map(alloc => alloc.customer_bank_id);
            
            //Find the raw material IDs of those banks
            let raw_material_ids_with_tails_allocations = this.customer.banks
              .filter(bank => bank_ids_with_tails_allocations
              .find(id => id == bank.id))
              .map(a => a.raw_material_id);
            
            //filter the raw materials lists to only ones with baby allocations
            this.raw_material_names_tails = names.filter(n=> n.is_usable_for_h_material);
              //.filter(material => raw_material_ids_with_tails_allocations.find(id => id == material.id));


          if(this.edit_order) {
            this.apply_edit_order();
            this.loading = false;
            return;
          }

          let hat_material = this.activatedRoute.snapshot.queryParamMap.get('w_mat');
          if(hat_material) {
            this.customerHat.hat_material_id = Number(hat_material);
            let material_rec = this.raw_material_names.find(m => m.id == this.customerHat.hat_material_id);
            if(material_rec) {
              this.wall_material_changed(material_rec);
            }
          }
          let crown_material = this.activatedRoute.snapshot.queryParamMap.get('c_mat');
          if(crown_material) {
            this.customerHat.crown_material_id = Number(crown_material);
            let material_rec = this.raw_material_names.find(m => m.id == this.customerHat.hat_material_id);
            if(material_rec) {
              this.crown_material_changed(material_rec);
            }
          }
          let hat_allocation = Number(this.activatedRoute.snapshot.queryParamMap.get('w_aloc'));
          if(hat_allocation) {
            this.pending_allocation_area_selection = "wall";
            this.allocation_selected(hat_allocation);
          }
          let crown_allocation = Number(this.activatedRoute.snapshot.queryParamMap.get('c_aloc'));
          if(crown_allocation && crown_allocation > 0) {
            this.pending_allocation_area_selection = "crown";
            this.allocation_selected(crown_allocation);

            if(hat_allocation > 0){
              this.use_the_same_allocation_for_wall_and_crown = (crown_allocation == hat_allocation);
            }
          }

          let tails_material = this.activatedRoute.snapshot.queryParamMap.get('t_mat');
          if(tails_material && Number(tails_material) != 0) {
            this.customerHat.tails_material_id_l = Number(tails_material);
            this.customerHat.tails_material_id_r = Number(tails_material);
            let material_rec_l = this.raw_material_names.find(m => m.id == this.customerHat.tails_material_id_l);
            let material_rec_r = this.raw_material_names.find(m => m.id == this.customerHat.tails_material_id_r);
            if(material_rec_l && material_rec_r) {
              this.tails_material_changed(material_rec_l, material_rec_r);
            }
          }
          let tails_allocation = Number(this.activatedRoute.snapshot.queryParamMap.get('t_aloc'));
          if(tails_allocation  && Number(tails_allocation) != 0) {
            this.pending_allocation_area_selection = "tails_l";
            this.use_the_same_allocation_for_l_and_r_h_material = true;
            this.allocation_selected(tails_allocation);
          }

          let shorten_top = Number(this.activatedRoute.snapshot.queryParamMap.get('s_t'));
          if(shorten_top) {
            this.customerHat.shorten_top_by = shorten_top;
          }
          let shorten_crown = Number(this.activatedRoute.snapshot.queryParamMap.get('s_c'));
          if(shorten_crown) {
            this.customerHat.shorten_crown_by = shorten_crown;
          }
          if(shorten_top || shorten_crown) {
            this.margins_changed();
          }
          //this.recauculate_overdraft_tails();
          this.calculateVisibleCrown();
          this.loading = false;
      }})},
      error: (error) => {
        console.log(error);
        this.loading = false;
      }
    })
  }

  update_customer(customer: Customer){
    this.customer = { ...customer };
    this.update_table_instructions();
    this.calculateVisibleCrown();
    //this.babies = [... data["customer"]["babies"]];
  }

  calculateVisibleCrown(){
    this.customerHat.crown_visible = 0;
    this.customerHat.crown_length = 0;
    if(this.customerHat && this.customerHat.wing && this.customerHat.wing.babies && this.customerHat.wing.babies.length > 0) {
      //const C1 = this.customerHat.wing.babies.find(b => b.position.toUpperCase() == "C1");
      const longest_crown_baby = this.customerHat.wing.babies
        .filter(c => c.position.toUpperCase().startsWith("C"))
        .reduce<WingBaby | undefined>((a, b) => (a && a.length >= b.length ? a : b), undefined);
      this.customerHat.crown_visible = (longest_crown_baby) ? longest_crown_baby.length : 0;
      this.customerHat.crown_length = (longest_crown_baby)? longest_crown_baby.length : 0;
    }
    if(this.customerHat.tails_material_id_r && this.customerHat.crown_visible > 0){
      this.customerHat.crown_visible -= this.customerHat.hr_width; //assuming hr (H material on the right) is on the side of the crown (R)
    }
  }

  gotoCustomersList(textInfo: string = '', isError: Boolean = false) {
    this.router.navigate(['inventory/customers'], {
      state: {
        info: { 
          textInfo: textInfo, 
          isError: isError 
        }
      },
    });
  }

  //this function analyzes the hat and its wings, aggregates the wing's positions babies by length, 
  //and sees how many matched babies the customer has in the allocation, and how many hats can be made.
  aggregateHatBabiesAndMatchingAllocations() {

    this.highlight_lowest_number_in_table = false;
    let babies_in_wall_allocation = (this.wall_alocation)? (this.customer.babies.filter(b => b.allocation_id == this.wall_alocation?.id)) : [];
    let babies_in_crown_allocation = (this.crown_allocation)? (this.customer.babies.filter(b => b.allocation_id == this.crown_allocation?.id)) : [];

    //console.log("-- before calculations, order amount ", this.order_amount);
    this.calculated_hats_info = this.hatsCalculatorService.aggregateHatBabiesAndMatchingAllocations(
      this.customerHat.wing,
      this.wall_alocation,
      this.crown_allocation,
      this.tails_allocation_l,
      this.tails_allocation_r,
      babies_in_wall_allocation,
      babies_in_crown_allocation,
      this.customerHat.wing_quantity,
      this.order_amount,
      this.is_hat_tentative,
      (this.customerHat.hat_material_id != this.customerHat.crown_material_id)
    );
    //console.log("-- after calculations, order amount ", this.order_amount);
    /*
    this.console.log("=-=-=-=-=-=-=-=-=-=-=-=-=-=-");
    this.console.log("CALVULATED HATS:");
    this.console.dir(this.calculated_hats_info);
    this.console.log("=-=-=-=-=-=-=-=-=-=-=-=-=-=-");
    */
    this.hat_babies = (JSON.parse(JSON.stringify(this.calculated_hats_info.hat_babies)));
    this.crown_babies = (JSON.parse(JSON.stringify(this.calculated_hats_info.crown_babies)));
    this.total_num_of_possible_hats = this.calculated_hats_info.total_num_of_possible_hats;

    if(this.total_num_of_possible_hats < Infinity || this.total_num_of_possible_hats == 0) {
      this.highlight_lowest_number_in_table = true;
    }
    this.total_babies_per_hat = (this.customerHat.wing? this.customerHat.wing.babies.length : 0) * this.customerHat.wing_quantity;
    /*
    if(this.order_amount != this.total_num_of_possible_hats){
      this.order_amount = this.total_num_of_possible_hats;
    }
    */
    if(!this.tails_allocation_l) {      
      this.calculated_hats_info.tails_used_l = 0;
      this.calculated_hats_info.tails_remaining_l = 0;
      this.calculated_hats_info.tails_overdraft_l = this.customerHat.wing_quantity * this.order_amount;
    }
    if(!this.tails_allocation_r) {
      this.calculated_hats_info.tails_used_r = 0;
      this.calculated_hats_info.tails_remaining_r = 0;
      this.calculated_hats_info.tails_overdraft_r = this.customerHat.wing_quantity * this.order_amount;
    }

    //console.log("-- after calculations, order amount ", this.order_amount);
    this.advisor?.runCalculations();   // there is no advisor when editing an order
  }
 
  //invoked when the selection dialog is closed
  allocation_selected(alloc_id: number){
    // set the allocation(s)
    let alloc = this.customer.banks_baby_allocations.find(a => a.id == alloc_id);
    if(this.pending_allocation_area_selection && alloc){
      let bank = this.customer.banks.find(b => b.id == alloc?.customer_bank_id);
      if(this.pending_allocation_area_selection == "wall") {
        this.wall_alocation = alloc;
        this.wall_allocation_units = bank? bank.raw_material_quantity_units : "";
        if(this.customerHat.crown_material_id == this.customerHat.hat_material_id || this.use_the_same_allocation_for_wall_and_crown/* && !this.crown_allocation*/){
          this.crown_allocation = alloc;
          this.crown_allocation_units = bank? bank.raw_material_quantity_units : "";
          this.customerHat.crown_allocation_id = alloc_id;
        }
        this.customerHat.wall_allocation_id = alloc_id;
      }
      else if(this.pending_allocation_area_selection == "crown") {
        this.crown_allocation = alloc;
        this.crown_allocation_units = bank? bank.raw_material_quantity_units : "";
        this.customerHat.crown_allocation_id = alloc_id;
      }
      else if(this.pending_allocation_area_selection == "tails_l") {
        this.tails_allocation_l = alloc;
        this.crown_allocation_units = bank? bank.raw_material_quantity_units : "";
        this.customerHat.tails_allocation_id_l = alloc_id;
        if(this.use_the_same_allocation_for_l_and_r_h_material){
          this.tails_allocation_r = alloc;
          this.crown_allocation_units = bank? bank.raw_material_quantity_units : "";
          this.customerHat.tails_allocation_id_r = alloc_id;
        }
      }
      else if(this.pending_allocation_area_selection == "tails_r") {
        this.tails_allocation_r = alloc;
        this.crown_allocation_units = bank? bank.raw_material_quantity_units : "";
        this.customerHat.tails_allocation_id_r = alloc_id;
      } 
    }
    this.aggregateHatBabiesAndMatchingAllocations();
    this.update_table_instructions();
    this.order_amount = this.default_order_amount();
    //this.recauculate_overdraft_tails();
    this.calculateVisibleCrown();
  }

  chkHMaterial_L_is_R_changed(){
    if(this.use_the_same_allocation_for_l_and_r_h_material){      
        this.crown_allocation = this.wall_alocation;
        this.crown_allocation_units = this.wall_allocation_units;
        this.customerHat.crown_allocation_id = this.customerHat.crown_allocation_id;
    }
  }

  chkCrown_allocation_is_wall_allocation_changed(){
    if(this.use_the_same_allocation_for_wall_and_crown){
      this.customerHat.crown_material_id = this.customerHat.hat_material_id;
      this.customerHat.crown_allocation_id = this.customerHat.wall_allocation_id;      
      this.crown_allocation = this.wall_alocation;
      this.is_hat_tentative = this.is_wall_materiail_tentative;
    }
    else {
      
    }
    this.update_customer(this.customer);
    //this.margins_changed();
    this.update_table_instructions();
    this.calculateVisibleCrown();      
    this.recalculate_order_amount();
  }

  use_the_same_allocation_for_l_and_r_h_material_changed(){
    if(this.use_the_same_allocation_for_l_and_r_h_material){
      this.customerHat.tails_material_id_r = this.customerHat.tails_material_id_l;
      this.customerHat.tails_allocation_id_r = this.customerHat.tails_allocation_id_l;
      this.tails_allocation_r = this.tails_allocation_l;
    }
    this.update_table_instructions();
    this.calculateVisibleCrown();  
  }

  /** The number of hats to order follows the materials: an order which became tentative is not limited by allocations. */
  private recalculate_order_amount(){
    if(this.customerHat.wing){
      this.aggregateHatBabiesAndMatchingAllocations();
      this.order_amount = this.default_order_amount();
    }
  }

  num_of_wings_changed(){
    this.aggregateHatBabiesAndMatchingAllocations();
    //this.recauculate_overdraft_tails();
    this.order_amount = this.default_order_amount();
  }

  /** The name of the wing of an order: the name of the wing it was made from + the time. (base: that name, when the wing already carries a time) */
  generate_unique_hat_name(base: string | null = null){
    let timestamp = new Date();
    if(this.customerHat && this.customerHat.wing) {
      return (base ?? this.customerHat.wing.name) + 
        timestamp.getFullYear() + 
        timestamp.getMonth().toString().padStart(2, "0") +  
        timestamp.getDate().toString().padStart(2, "0") +
        timestamp.getHours().toString().padStart(2, "0") +
        timestamp.getMinutes().toString().padStart(2, "0") +
        timestamp.getSeconds().toString().padStart(2, "0");
    }
    else {
      return "";
    }
  }

  /** a wing picked in the order assistant: select it as if it was chosen in the selector */
  assistant_wing_picked(wing_id: number) {
    this.selected_wing_id = wing_id;
    this.wing_selected(wing_id);
  }

  wing_selected(selectedWingId:number | null) {
    this.hat_babies = [];
    if(selectedWingId) {
      this.wingsService.getWing(selectedWingId).subscribe((w:Wing) => {
        this.advisor!.wing = w;
        //once the customer selects a wing, it gets copied into a new wing which can be customized
        //also given a new name, and will be saved under the hat of the customer.
        //the order won't be affected if the parent wing itself changes.
        this.selected_wing_name = w.name;
        this.customerHat.wing = w;
        this.customerHat.wing.id = w.id;
        this.customerHat.wing.name = this.generate_unique_hat_name();
        this.wing_original = (JSON.parse(JSON.stringify(w)));
        this.wing_unchanged = (JSON.parse(JSON.stringify(w)));
        this.is_wing_customized = false;
        this.customerHat.original_wing_name = this.selected_wing_name;
        this.sync_knife_selector();

        this.diagram.setColors(this.globalsService.currentTheme());

        /*
        this.customerHat.hat_material_id = null;
        this.customerHat.crown_material_id = null;
        this.customerHat.tails_material_id_l = null;
        this.customerHat.tails_material_id_r = null;

        this.wall_alocation = null;
        this.crown_allocation = null;
        this.tails_allocation_l = null;
        this.tails_allocation_r = null;
        this.customerHat.wall_allocation_id = 0;
        this.customerHat.crown_allocation_id = 0;
        this.customerHat.tails_allocation_id_l = 0;
        this.customerHat.tails_allocation_id_r = 0;
        */
        /*
        this.num_of_allocations_with_wall_material = 0;
        this.num_of_allocations_with_crown_material = 0;
        this.num_of_allocations_with_tails_material = 0;
        /**/

        this.aggregateHatBabiesAndMatchingAllocations();
        this.update_table_instructions();
        this.order_amount = this.default_order_amount();
        this.recalculate_hat_size();
        this.calculateVisibleCrown();
        this.calculate_wings_per_hat();
        //this.recauculate_overdraft_tails();
      });
    }
  }

  /** Without a wing there is nothing to show, so a customer who has to choose one is told to choose it first (a demo customer has the dummy wing). */
  get choose_wing_first(): boolean {
    return !this.customer.is_demo_customer && (!this.customerHat.wing || this.customerHat.wing.id <= 0);
  }

  /** An empty dummy wing (with a knife width), so that a demo customer can add babies and play with all the page's calculations. */
  private load_demo_wing() {
    const wing: Wing = {
      id: SingleHatCalculatorComponent.DEMO_WING_ID,
      name: '',
      knife: this.demo_wing_knife,
      allow_shortening_babies_in_pairs: false,
      crown_width: null,
      split_l1: 1,
      babies: [],
      customers: []
    };
    this.hat_babies = [];
    this.selected_wing_name = this.translation.t('customers:calc.demo_wing');
    this.customerHat.wing = wing;
    this.customerHat.wing.name = this.generate_unique_hat_name();
    this.wing_original = JSON.parse(JSON.stringify(wing));
    this.wing_unchanged = JSON.parse(JSON.stringify(wing));
    this.is_wing_customized = false;
    this.customerHat.original_wing_name = this.selected_wing_name;
    this.sync_knife_selector();
    if(this.advisor){
      this.advisor.wing = wing;
    }
    this.diagram?.setColors(this.globalsService.currentTheme());

    this.aggregateHatBabiesAndMatchingAllocations();
    this.update_table_instructions();
    this.order_amount = this.default_order_amount();
    this.recalculate_hat_size();
    this.calculateVisibleCrown();
    this.calculate_wings_per_hat();
  }

  /** A baby was added, removed or resized on the diagram (with the mouse wheel): the same as when its length is edited in the dialog. */
  diagram_baby_edited(edit: WingBabyEdit){
    const wing = this.customerHat.wing;
    if(!wing){
      return;
    }
    wing.babies = applyBabyEdit(wing.babies, edit, wing.id);
    // the wing without the shortening of the top and crown follows, as when a length is edited
    this.wing_unchanged.babies = applyBabyEdit(this.wing_unchanged.babies, edit, this.wing_unchanged.id);
    if(edit.position.toUpperCase() == "TOP"){
      this.customerHat.shorten_top_by = 0;
      if(edit.action != 'remove'){
        // the lefts and rights follow the top
        wing.babies = followTop(wing.babies, edit.length);
        this.wing_unchanged.babies = followTop(this.wing_unchanged.babies, edit.length);
      }
    }
    this.check_for_wing_changes();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.order_amount = this.default_order_amount();
    this.update_table_instructions();
    this.recalculate_hat_size();
    this.calculateVisibleCrown();
  }

  wing_cleared(){
    this.customerHat.wing = {
      id: 0, name: '', knife: 0, allow_shortening_babies_in_pairs: false,
      crown_width: null, split_l1: 1, babies: [], customers: []
    };
    this.selected_knife_id = null;
    this.update_table_instructions();
  }

  /** The knife selector shows the wing's knife (the width is the wing's own, separate value). Called when a wing loads and when the knives load. */
  private sync_knife_selector() {
    const wing = this.customerHat.wing;
    this.selected_knife_id = wing?.knife_id ?? null;
    // a demo customer starts with the first knife, and its width
    if(wing && this.customer.is_demo_customer && wing.id == SingleHatCalculatorComponent.DEMO_WING_ID && !wing.knife_id && this.knife_options.length > 0){
      this.knife_picked(this.knife_options[0].id);
    }
  }

  /** A knife was picked: the wing gets its id and, as a starting point, the knife's width (which can then be changed in the width selector). */
  knife_picked(knife_id: number | null) {
    const option = this.knife_options.find(k => k.id == knife_id);
    if(!option || !this.customerHat.wing){
      return;
    }
    this.selected_knife_id = option.id;
    this.customerHat.wing.knife_id = option.id;
    this.customerHat.wing.knife = option.width_cm;
    this.customerHat.wing.crown_width = option.crown_cm;      // the crown region of the knife
    this.calculate_wings_per_hat();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.recalculate_hat_size();
  }

  wall_material_changed(material: RawMaterialBasicDetails){
    if(!material)
      return;
    this.customerHat.hat_material_id = material.id;
    this.wall_alocation = null;
    this.customerHat.wall_allocation_id = 0;
    this.allow_shortening_material_babies_in_pairs = material.allow_shortening_babies_in_pairs;
    this.customerHat.shorten_top_by = 0;
    if(this.use_the_same_allocation_for_wall_and_crown){
      this.customerHat.crown_material_id = material.id;
      this.crown_allocation = null;
      this.customerHat.crown_allocation_id = 0;
      this.customerHat.shorten_crown_by = 0;
    }
    this.is_wall_materiail_tentative = !material.has_banks_for_current_customer
    this.is_hat_tentative = (this.is_wall_materiail_tentative || this.is_crown_materiail_tentative);
    //this.margins_changed();
    this.update_table_instructions();
    this.calculateVisibleCrown();  
    this.recalculate_order_amount();
  }

  wall_material_cleared(){
    this.customerHat.hat_material_id = null;
    this.wall_alocation = null;
    this.customerHat.wall_allocation_id = 0;
    this.customerHat.shorten_top_by = 0;
    if(this.use_the_same_allocation_for_wall_and_crown){
      this.customerHat.crown_material_id = null;
      this.crown_allocation = null;
      this.customerHat.crown_allocation_id = 0;
      this.customerHat.shorten_crown_by = 0;
    }
    this.is_hat_tentative = (this.is_wall_materiail_tentative || this.is_crown_materiail_tentative);
    //this.margins_changed();
    this.update_table_instructions();
    this.calculateVisibleCrown();  
    this.recalculate_order_amount();
  }

  crown_material_changed(material: RawMaterialBasicDetails){
    if(!material)
      return;
    this.customerHat.crown_material_id = material.id;
    this.customerHat.crown_allocation_id = 0;
    this.crown_allocation = null;
    this.customerHat.shorten_top_by = 0;
    this.customerHat.shorten_crown_by = 0;
    this.is_crown_materiail_tentative = !material.has_banks_for_current_customer;
    this.is_hat_tentative = (this.is_wall_materiail_tentative || this.is_crown_materiail_tentative);
    //this.margins_changed();
    this.update_table_instructions();
    this.calculateVisibleCrown();
    this.recalculate_order_amount();
  }

  tails_material_changed(material_l: RawMaterialBasicDetails | null, material_r: RawMaterialBasicDetails | null){
    if(!material_l && !material_r)
      return;
    if(material_l){
      this.customerHat.tails_material_id_l = material_l.id;
      this.customerHat.tails_allocation_id_l = 0;
      this.tails_allocation_l = null;

      this.calculated_hats_info.tails_used_l = 0;
      this.calculated_hats_info.tails_remaining_l = 0;
      this.calculated_hats_info.tails_overdraft_l = this.customerHat.wing_quantity * this.order_amount;

      if(this.use_the_same_allocation_for_l_and_r_h_material){
        this.customerHat.tails_material_id_r = material_l.id;
        this.customerHat.tails_allocation_id_r = 0;
        this.tails_allocation_r = null;

        this.calculated_hats_info.tails_used_r = 0;
        this.calculated_hats_info.tails_remaining_r = 0;
        this.calculated_hats_info.tails_overdraft_r = this.customerHat.wing_quantity * this.order_amount;
        this.is_hr_tentative = !material_l.has_banks_for_current_customer;
      }
      this.is_hl_tentative = !material_l.has_banks_for_current_customer;
    }
    
    if(material_r && !this.use_the_same_allocation_for_l_and_r_h_material){
      this.customerHat.tails_material_id_r = material_r.id;
      this.customerHat.tails_allocation_id_r = 0;
      this.tails_allocation_r = null;

      this.calculated_hats_info.tails_used_r = 0;
      this.calculated_hats_info.tails_remaining_r = 0;
      this.calculated_hats_info.tails_overdraft_r = this.customerHat.wing_quantity * this.order_amount;
      this.is_hr_tentative = !material_r.has_banks_for_current_customer;
    }

    this.update_table_instructions();
    this.calculateVisibleCrown();  
  }

  /*
  recauculate_overdraft_tails(){
    this.customerHat.tails_Overdraft = 0;

    if(!this.tails_allocation) {
      this.customerHat.tails_Overdraft = this.order_amount * this.customerHat.wing_quantity;
    }
  }
  */
  crown_material_cleared(){
    this.customerHat.crown_material_id = null;
    this.customerHat.crown_allocation_id = 0;
    this.crown_allocation = null;
    this.customerHat.shorten_top_by = 0;
    this.customerHat.shorten_crown_by = 0;
    this.is_hat_tentative = (this.is_wall_materiail_tentative || this.is_crown_materiail_tentative);
    //this.margins_changed();
    this.update_table_instructions();
    this.calculateVisibleCrown();
    this.recalculate_order_amount();
  }

  tails_material_cleared(l_or_r: string) {
    if(l_or_r === 'l') {
      this.customerHat.tails_material_id_l = null;
      this.customerHat.tails_allocation_id_l = 0;
      this.tails_allocation_l = null;
      this.is_hl_tentative = false;
    } 
    if(l_or_r === 'r' || this.use_the_same_allocation_for_l_and_r_h_material) {
      this.customerHat.tails_material_id_r = null;
      this.customerHat.tails_allocation_id_r = 0;
      this.tails_allocation_r = null;
      this.is_hr_tentative = false;
    }
    this.update_table_instructions();
    this.calculateVisibleCrown();
    //this.recauculate_overdraft_tails();
  }

  open_material_allocation_picker(materialFilter: number | null, area: string){
    if(materialFilter) {
      this.allocation_picker.dialogWrapper.modalTitle = this.translation.t('customers:calc.dialogs.pick_allocation');
      this.allocation_picker.banks = this.customer.banks.filter(bank => (materialFilter)? bank.raw_material_id == materialFilter : true);
      //this.allocation_picker.banks_baby_allocations = this.customer.banks_baby_allocations.filter(a => a.allocation_type == ((area!="tails")? Object.keys(Bank_Allocation_Type)[Object.values(Bank_Allocation_Type).indexOf(Bank_Allocation_Type.babies)] : Object.keys(Bank_Allocation_Type)[Object.values(Bank_Allocation_Type).indexOf(Bank_Allocation_Type.tails)]));
      this.allocation_picker.banks_baby_allocations = this.customer.banks_baby_allocations;
      this.allocation_picker.banks_baby_allocation_type_filter = (area=="tails_l" || area=="tails_r")? Bank_Allocation_Type.tails : Bank_Allocation_Type.babies;
      this.allocation_picker.babies = this.customer.babies;
      this.allocation_picker.customer = this.customer;
      this.allocation_picker.wing_id = (this.selected_wing_id)?? 0;
      this.pending_allocation_area_selection = area;
      switch(area){
        case "wall":
            this.allocation_picker.selected_allocation_id = this.customerHat.wall_allocation_id;
            break;
        case "crown":
            this.allocation_picker.selected_allocation_id = this.customerHat.crown_allocation_id;
            break;
        case "tails_l":
            this.allocation_picker.selected_allocation_id = this.customerHat.tails_allocation_id_l;
            break;
        case "tails_r":
            this.allocation_picker.selected_allocation_id = this.customerHat.tails_allocation_id_r;
            break;
        default:
            this.allocation_picker.selected_allocation_id = null;
            break;
      }
      this.allocation_picker.dialogWrapper.open();
    }
  }

  onCrownBabiesChanged(newBabies: WingBaby[]) {
    if(this.customerHat && this.customerHat.wing){
      // Update the parent's array with the new value from the child
      let no_crown = this.customerHat.wing.babies.filter(b => !b.position.startsWith("C"));
      this.customerHat.wing.babies = [...no_crown, ...newBabies];
      this.check_for_wing_changes();
      this.aggregateHatBabiesAndMatchingAllocations();
      this.order_amount = this.default_order_amount();
      this.update_table_instructions();
    }
  }

  diagram_baby_clicked(baby_position:string){
    let baby = this.customerHat.wing?.babies.find(b => b.position.toUpperCase() == baby_position.toUpperCase());
    if(baby){
      if(!baby_position.startsWith("C")){
        if(this.customerHat.wing && baby){
          let crown_units = this.customerHat.wing.babies.filter((b) => b.position.startsWith("C")).length;
          this.length_editor.editedObject = baby;
          this.length_editor.dialogWrapper!.modalTitle = this.translation.t('customers:calc.dialogs.edit_position', { position: (baby.position.toUpperCase().startsWith("C")) ? this.translation.t('knives:region_names.crown') : baby.position });
          this.length_editor.crown_units = crown_units;
          //this.length_editor.crown_babies_options = [];
          this.length_editor.dialogWrapper!.open();
        }
      }
      else {
        this.crown_editor_dialog.open();
      }      
    }
  }

  crown_babies_quantity_changed(new_crown_quantity:number){
    if(this.customerHat.wing) {
      let crown_units = this.customerHat.wing.babies.filter((b) => b.position.startsWith("C"));
      if(crown_units.length > 0){
        //remove the crown
        this.customerHat.wing.babies = this.customerHat.wing.babies.filter((b) => !b.position.startsWith("C"));
        //this.console.log("new crown quantity " + new_crown_quantity + ", previously " + crown_units.length);
      }
      this.customerHat.wing.babies = [ 
        ...this.customerHat.wing.babies, 
        ...Array(new_crown_quantity).fill(0).map((_, i)=> ({ 
                                              id: 0,
                                              wing_id: this.customerHat.wing!.id,
                                              length: this.customerHat.crown_length,
                                              position: 'C' + (i+1) }))
      ];
    }
    this.recalculate_hat_size();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.update_table_instructions();
    this.calculateVisibleCrown();
  }

  modal_length_Changed(updated_wing_baby: WingBaby){
      //for crown, don't close immediately, but update the crown length
    if(this.customerHat.wing){
      if(updated_wing_baby.position.toUpperCase().startsWith("C")) {
        this.customerHat.crown_length = updated_wing_baby.length;
        this.customerHat.wing.babies.forEach(b => {
          if(b.position.toUpperCase().startsWith("C")){
            b.length = updated_wing_baby.length;
          }
        });
      }
      else {
        let wing_baby = this.customerHat.wing.babies.find(b => b.position == updated_wing_baby.position);
        if(wing_baby){
          wing_baby.length = updated_wing_baby.length;
          if(wing_baby.position.toUpperCase() == "TOP" && wing_baby.length > 0){
            // the lefts and rights follow the top
            this.customerHat.wing.babies = followTop(this.customerHat.wing.babies, wing_baby.length);
          }
        }
      }
    }
    this.recalculate_hat_size();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.update_table_instructions();
    this.calculateVisibleCrown();
  }
  /*
  wing loaded -> the knife is set -> calculate total height: knife + L1 + C1
    Limit the total height:
      total height - (L1 + C1) >= 4
      total height >= 4 + L1 + C1

      total height - (L1 + C1) <= 12.5
      total height <= 12.5 +  + L1 + C1

  Knife changed -> calculate total height: knife + L1 + C1

  Total height changed -> calculate knife: total height - (L1 + C1)
  */

  knife_changed(){
    //console.dir();
    if(this.customerHat.wing && this.knife_selector.selectedValues.length > 0){
     this.customerHat.wing.knife = this.knife_selector.selectedValues[0];
     this.recalculate_hat_size();
    }
  }

  recalculate_hat_size(){
    this.wing_total_height = (this.customerHat.wing)?this.customerHat.wing.knife : 0;
    if(this.customerHat && this.customerHat.wing){
      if(this.customerHat.wing.babies){
        const L1 = this.customerHat.wing.babies.find(b => b.position.toUpperCase() == "L1");
        const longest_crown_baby = this.customerHat.wing.babies
          .filter(c => c.position.toUpperCase().startsWith("C"))
          .reduce<WingBaby | undefined>((a, b) => (a && a.length >= b.length ? a : b), undefined);
        const L1_len = (L1) ? L1.length : 0;
        const longest_crown_baby_length = (longest_crown_baby) ? longest_crown_baby.length : 0;
        this.wing_total_height += (L1_len + longest_crown_baby_length);
        this.min_height_for_wing = (this.min_knife + L1_len + longest_crown_baby_length);
        this.max_height_for_wing = (this.max_knife + L1_len + longest_crown_baby_length);

        //this.console.log("min: " + this.min_height_for_wing + "cm");
        //this.console.log("max: " + this.max_height_for_wing + "cm");
        this.arr_wing_total_height.forEach(h => {
          h.disabled = (h.cm < this.min_height_for_wing || h.cm > this.max_height_for_wing);
        });
        this.arr_wing_total_height =
          this.arr_wing_total_height.map(item => ({
            ...item
          }));
      }
    }
  }  

  height_changed(new_height: string){
    if(this.customerHat && this.customerHat.wing){
      //this.customerHat.wing.knife = Number(new_height);
      this.wing_knife = Number(new_height);

      if(this.customerHat.wing.babies){
        const L1 = this.customerHat.wing.babies.find(b => b.position.toUpperCase() == "L1");
        const longest_crown_baby = this.customerHat.wing.babies
          .filter(c => c.position.toUpperCase().startsWith("C"))
          .reduce<WingBaby | undefined>((a, b) => (a && a.length >= b.length ? a : b), undefined);
        const L1_len = (L1) ? L1.length : 0;
        const longest_crown_baby_length = (longest_crown_baby) ? longest_crown_baby.length : 0;
        this.wing_knife -= (L1_len + longest_crown_baby_length);
        this.customerHat.wing.knife = this.wing_knife;
      }
    }
  }



  check_for_wing_changes(): boolean{
    let changed = false;
    if(this.wing_original && this.customerHat.wing){
      this.wing_original.babies.forEach(original_baby => {
        let updated_baby = this.customerHat.wing?.babies.find(b => b.position.toUpperCase() == original_baby.position.toUpperCase());
        if(updated_baby && updated_baby.length != original_baby.length){
          changed = true;
        }
        else if (!updated_baby){
          changed = true;
        }
      });
      this.customerHat.wing.babies.forEach(current_baby => {
        let updated_baby = this.wing_original?.babies.find(b => b.position.toUpperCase() == current_baby.position.toUpperCase());
        if(updated_baby && updated_baby.length != current_baby.length){
          changed = true;
        }
        else if (!updated_baby){
          changed = true;
        }
      });      
    }
    this.is_wing_customized = changed;
    return changed;
  }

  length_editor_closed(wingbaby: WingBaby){
    let unchanged_wing_baby = this.wing_unchanged?.babies.find(b => b.position.toUpperCase() == wingbaby.position.toUpperCase());
    if(unchanged_wing_baby) {
      unchanged_wing_baby.length = wingbaby.length;
    }
    if(wingbaby.position.toUpperCase() == "TOP"){
      this.customerHat.shorten_top_by = 0;
      if(wingbaby.length > 0 && this.wing_unchanged){
        this.wing_unchanged.babies = followTop(this.wing_unchanged.babies, wingbaby.length);
      }
    }
    this.check_for_wing_changes();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.order_amount = this.default_order_amount();
    this.recalculate_hat_size();
    this.calculateVisibleCrown();
  }

  margins_changed() {
    //whenever the user plays with the top, reset manual changes in the wing
    this.customerHat.wing = (JSON.parse(JSON.stringify(this.wing_original)));
    this.wing_unchanged = (JSON.parse(JSON.stringify(this.wing_original)));
    
    const allow_shortening_in_pairs = (
      this.customerHat.wing != null &&
      this.customerHat.wing.allow_shortening_babies_in_pairs &&
      this.allow_shortening_material_babies_in_pairs
    );

    let adjustedWing = this.hatsCalculatorService.adjustWingToShortenedTCrownOrTop(
      this.wing_unchanged, 
      this.customerHat.shorten_top_by,
      this.customerHat.shorten_crown_by,
      allow_shortening_in_pairs);
    this.customerHat.wing = (JSON.parse(JSON.stringify(adjustedWing)));

    this.check_for_wing_changes();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.console.log("***here " , this.total_babies_per_hat);
    this.order_amount = this.default_order_amount();
    this.recalculate_hat_size();
    this.calculateVisibleCrown();
  }

  async confirm_reset(){
    const confirmed = await this.confirm_action.open_with_message({
      modalTitle: this.translation.t('customers:calc.dialogs.reset_title'),
      modalText: this.translation.t('customers:calc.dialogs.reset_text'),
      btnYesIcon: faArrowsRotate,
      btnYesText: this.translation.t('customers:calc.dialogs.reset_yes'),
      btnYesClass: "btn-danger"
    });
    if(confirmed){
      this.customerHat.wing = (JSON.parse(JSON.stringify(this.wing_original)));
      this.wing_unchanged = (JSON.parse(JSON.stringify(this.wing_original)));
      this.customerHat.shorten_top_by = 0;
      this.customerHat.shorten_crown_by = 0;
      this.margins_changed();
      this.check_for_wing_changes();
      this.calculateVisibleCrown();
    }
  }

  update_table_instructions(){
    this.summary_table_instructions_key = null;
    if(this.customerHat.wing == null || this.customerHat.wing.id <= 0) {
      this.summary_table_instructions_key = 'customers:calc.instructions.select_wing';
    }
    else {
      if(this.customerHat.wing.id > 0 && this.customerHat.wing.babies.length == 0) {
        this.summary_table_instructions_key = 'customers:calc.instructions.no_babies';
      }
      else {
      if(this.customerHat.hat_material_id == 0) {
        this.summary_table_instructions_key = 'customers:calc.instructions.select_wall_material';
      }/*
      else {
        if(this.customerHat.tails_material_id == 0){
          this.summary_table_instructions_key = 'customers:calc.instructions.select_h_material';
        }*/
        else
        {
          if(this.customerHat.crown_material_id == 0) {
            this.summary_table_instructions_key = 'customers:calc.instructions.select_crown_material';
          }
          else {
            if(!this.is_hat_tentative){
              if(!this.wall_alocation) {
                this.summary_table_instructions_key = 'customers:calc.instructions.select_wall_allocation';
              }
              else {
                if(!this.crown_allocation) {
                  this.summary_table_instructions_key = 'customers:calc.instructions.select_crown_allocation';
                }
            }
/*
              else {
                if(!this.tails_allocation) {
                  this.summary_table_instructions_key = 'customers:calc.instructions.select_h_allocation';
                }
              }*/
            }
          }
        }
      }
      //}
    }
  }

  order_amount_changed() {
    this.aggregateHatBabiesAndMatchingAllocations();
    //this.recauculate_overdraft_tails();
  }

  duplicate_customer_name(){
    if (this.customerHat.single_hat_orders.length > 1){
      for(let i=0; i < this.customerHat.single_hat_orders.length; i++){
        this.customerHat.single_hat_orders[i].ordering_customer_name = this.customerHat.single_hat_orders[0].ordering_customer_name;
      }
    }
  }

  calculate_wings_per_hat(){
    if(this.customerHat && this.customerHat.wing && this.wings_by_crown){
      let circomference_cm = (this.diameter_inches * this.inch_to_cm * Math.PI) - 1;
      // the wings which fit around the hat: by the crown width, which is the size of the crown region of the knife (none while it is not known)
      const crown_width = this.customerHat.wing.crown_width ?? 0;
      this.customerHat.wing_quantity = crown_width > 0 ? Math.floor(circomference_cm / crown_width) : 0;
    }
  }

  diameter_changed(){
    this.calculate_wings_per_hat();
    this.aggregateHatBabiesAndMatchingAllocations();
  }

  async placeOrder(){
    if(this.order_amount > 10){
      const confirmed = await this.confirm_action.open_with_message({
        modalTitle: this.translation.t('customers:calc.dialogs.large_order_title'),
        modalText: this.translation.t('customers:calc.dialogs.large_order_text', { count: this.order_amount }),
        dialogIcon: faTriangleExclamation,
        btnYesIcon: faBasketShopping,
        btnYesText: this.translation.t('customers:calc.dialogs.large_order_yes'),
        btnYesClass: "btn-success",
        btnNoText: this.translation.t('common:actions.cancel')
      });
      if(!confirmed){
        return;
      }
    }

    let babies_in_wall_allocation = (this.wall_alocation)? (this.customer.babies.filter(b => b.allocation_id == this.wall_alocation?.id)) : [];
    let babies_in_crown_allocation = (this.crown_allocation)? (this.customer.babies.filter(b => b.allocation_id == this.crown_allocation?.id)) : [];

    this.customerHat.single_hat_orders = Array(this.order_amount).fill(0)
      .map((_, index) => ({
        id: index, // or generate a unique ID
        customer_order_seq_number: 0,
        wing_quantity: this.customerHat.wing_quantity,
        kippa_size: this.kippa_size,
        diameter_inches: this.diameter_inches,
        ordering_customer_name: "",
        num_of_hats: 1,
        is_tentative: true,   // set below, by what the allocations cover
        status: {
          id: 0,
          date: new Date(),
          notes: '',
          order_status: Status.tentative
        }
      }));
    /*
    this.wings_per_hat_in_order = Array(this.order_amount).fill(this.customerHat.wing_quantity);
    this.wings_per_hat_in_order_previous_values = Array(this.order_amount).fill(this.customerHat.wing_quantity);
    this.allWingsInOrder = this.wings_per_hat_in_order.reduce((partialSum, a) => partialSum + a, 0);
    */
   this.allWingsInOrder = this.customerHat.single_hat_orders.reduce((partialSum, a) => partialSum + a.wing_quantity, 0);
    
    this.max_number_of_wings_in_all_allocations = this.hatsCalculatorService.getMaxNumberOfWingsInAllocations(this.customerHat.wing,
      babies_in_wall_allocation,
      babies_in_crown_allocation,
      null,//this.tails_allocation, //ommit the tails, because they don't affect the wings per order (go to overdraft if needed)
      (this.wall_alocation?.id != this.crown_allocation?.id));
    this.apply_tentative_split();
    //this.console.log("You can produce " + this.max_number_of_wings_in_all_allocations + " wings with your allocations, and you are producing " + this.allWingsInOrder);
    this.order_wing_adjustment.open();
    //this.order_confirmation.open();
  }

  //prevent the focus from jumping between boxes
  trackByIndex(index: number, item: number): number {
    return index;
  }

  trackByOrder(index: number, order: any): number {
    return index;
  }

  dont_exceed_max_wings(event:any, index: number): void {
    if(this.tentative_hats > 0 || this.is_hat_tentative || this.allocations_not_picked || this.tails_allocations_missing) {
      // some hats are tentative anyway: what the allocations cover is decided when the order is placed
      this.wings_per_hat_in_order_previous_values[index] = this.customerHat.single_hat_orders[index].wing_quantity;
      this.allWingsInOrder = this.customerHat.single_hat_orders.reduce((partialSum, a) => partialSum + a.wing_quantity, 0);
      return;
    }
    let max_gap = this.max_number_of_wings_in_all_allocations - this.allWingsInOrder;
    let increased_value = this.customerHat.single_hat_orders[index].wing_quantity - this.wings_per_hat_in_order_previous_values[index];
    if(increased_value > max_gap) {
      let limited_new_value = this.wings_per_hat_in_order_previous_values[index] + max_gap;
      this.customerHat.single_hat_orders[index].wing_quantity = limited_new_value;
      event.target.value = limited_new_value;
      this.wings_per_hat_in_order_previous_values[index] = limited_new_value;
    }
    else {
      this.wings_per_hat_in_order_previous_values[index] = this.customerHat.single_hat_orders[index].wing_quantity;
      event.target.value = this.customerHat.single_hat_orders[index].wing_quantity;
    }
    //this.allWingsInOrder = this.wings_per_hat_in_order.reduce((partialSum, a) => partialSum + a, 0);
    this.allWingsInOrder = this.customerHat.single_hat_orders.reduce((partialSum, a) => partialSum + a.wing_quantity, 0);
  }

  placeOrderConfirmed() {
    this.placing_order = true;
    this.apply_tentative_split();   // the wings of the hats may have changed in the dialog
    const covered_wings = this.customerHat.single_hat_orders
      .filter(order => order.babies_covered)
      .reduce((sum, order) => sum + order.wing_quantity * (order.num_of_hats || 1), 0);
    
    this.hair_extensions_changed();
    // The hats which take babies and the ones which do not are saved as separate orders (each has its own hat: what is reserved is per hat);
    // the first ones are saved first. Each hat of them is tentative or not: by the babies and by the tails.
    const orders = this.customerHat.single_hat_orders;
    const groups = [orders.filter(o => o.babies_covered), orders.filter(o => !o.babies_covered)].filter(g => g.length > 0);
    const requests = groups.map((group, index) => this.ordersService.createOrder(
      { ...this.customerHat, single_hat_orders: group, save_wing_for_customer: index == 0 && this.customerHat.save_wing_for_customer,
        // every order saves its own copy of the wing, and the names of the wings are unique
        wing: (index == 0 || !this.customerHat.wing) ? this.customerHat.wing : { ...this.customerHat.wing, name: `${this.customerHat.wing.name}-${index + 1}` } }));
    concat(...requests).pipe(toArray()).subscribe(
      {
        next:(results) => { 
          const data = results[results.length - 1];
          //this.console.dir(data);
          this.toastService.showSuccess(data["message"]);
          //refresh the wings, if they were changed by the order
          this.wingsService.getWings_for_customer(this.customer.id).subscribe(wingsListInfo => {
            this.wings = wingsListInfo.data.sort((w1:WingsListItem, w2:WingsListItem) => {
              //this.console.log(w1.name);
              const w1_len = w1.name.match(/[^\d]*(\d*)[^\d]*/);
              const w2_len = w2.name.match(/[^\d]*(\d*)[^\d]*/);
              if(w1_len && w2_len && w1_len.length > 1 && w2_len.length > 1){
                return Number(w2_len[1]) - Number(w1_len[1]);
              }
              else {
                return 0;
              }
            });
            if(this.customerHat.save_wing_for_customer && this.customerHat.save_wing_name_for_customer){
              const new_wing_created = this.wings.find(w => w.name == this.customerHat.save_wing_name_for_customer);
              if(new_wing_created){
                this.selected_wing_id = new_wing_created.id;
              }
              this.customerHat.save_wing_for_customer = false;
              this.customerHat.save_wing_name_for_customer = "";
            }
          });

          // the hats which are not tentative take their babies from the allocations
          if(covered_wings > 0){
            this.customerHat.wing?.babies.forEach((hatBaby: WingBaby) => {
              let allocationBaby = hatBaby.position.toUpperCase().startsWith("C")?
                this.customer.babies.find(b => b.allocation_id == this.crown_allocation?.id && b.length == hatBaby.length) : 
                this.customer.babies.find(b => b.allocation_id == this.wall_alocation?.id && b.length == hatBaby.length);
        
              if(allocationBaby){
                //this.console.log("Reducing baby " + allocationBaby.length  + " by  " + (this.order_amount * this.customerHat.wing_quantity));
                allocationBaby.quantity -= covered_wings;
                allocationBaby.quantity_in_pending_orders += covered_wings;
                //allocationBaby.quantity_in_allocation += (this.order_amount * this.customerHat.wing_quantity);
              }
            });
          }

          // The tails are independent of the order being tentative (which is only about the wall/crown banks).
          // Half of the wings on each side: the tails in the allocation move from remaining_quantity to tails_in_orders,
          // and the ones it is missing are the overdraft, which the server shares out between the orders (first order first) when it saves them.
          const total_num_of_wings = this.customerHat.single_hat_orders
            .reduce((accumulator, currentItem) => accumulator + currentItem.wing_quantity, 0);
          const tails_per_side = total_num_of_wings / 2;
          // no allocation (no material, no bank or no allocation picked): everything is overdraft.
          // When the left and the right share an allocation, it is the same object, so the right sees what the left took.
          const move_tails_to_orders = (allocation: { remaining_quantity: number, tails_in_orders: number } | null) => {
            if (allocation) {
              const moved = Math.min(Math.max(allocation.remaining_quantity, 0), tails_per_side);
              allocation.remaining_quantity -= moved;
              allocation.tails_in_orders += moved;
            }
          };
          move_tails_to_orders(this.tails_allocation_l);
          move_tails_to_orders(this.tails_allocation_r);

        this.aggregateHatBabiesAndMatchingAllocations();
        this.order_amount = this.default_order_amount();
        if(this.customerHat && this.customerHat.wing){
            //this.customerHat.wing.id = 0;
            // the next order is named after the wing it is made from again (not after the name that this order saved)
            this.customerHat.wing.name = this.generate_unique_hat_name(this.selected_wing_name);
            //this.wing_selected(this.customerHat.wing.id);
          }
          this.placing_order = false;
        },
        error:(error) => { 
          this.toastService.showError(this.translation.t('customers:calc.toasts.order_failed'));
          this.placing_order = false;
         }
      }
    );
  }

  exceedNumOfHats(margin_instructions: any){
    let change: boolean = false;
    if(margin_instructions.top >= 0){
      this.customerHat.shorten_top_by = margin_instructions.top;
      change = true;
    }
    if(margin_instructions.crown >= 0){
      this.customerHat.shorten_crown_by = margin_instructions.crown;
      change = true;
    }
    if(change) {
      this.margins_changed();
      //this.recauculate_overdraft_tails();
    }
  }

  go_to_orders(){
    this.router.navigate(['/inventory/customer/orders'], {
      queryParams: {
        customer_id: this.customer.id
      },
      state: {
        info: {
          customer_name: this.customer.name
        }
      },
    });
  }

  // ---------- editing an existing order ----------

  private get order_hats(): number { return this.edit_order?.num_of_hats || 1; }

  /** The wing of the order, then the customer with its allocations (see apply_edit_order). */
  private load_order_wing() {
    this.wingsService.getWing(this.edit_order!.wing_id!).subscribe({
      next: (wing: Wing) => {
        this.order_wing = wing;
        this.getCustomer(this.edit_order!.customer_id!);
      },
      error: (error) => {
        console.log(error);
        this.toastService.showError(this.translation.t('customers:order_editor.edit_load_failed'));
        this.edit_closed.emit();
      }
    });
  }

  /** Fills the page with the order. */
  private apply_edit_order() {
    const order = this.edit_order!;
    const copy = (): Wing => JSON.parse(JSON.stringify(this.order_wing));
    // copies, as what the order holds is added to them: it is available to the order
    this.customer = {
      ...this.customer,
      babies: this.customer.babies.map(b => ({ ...b })),
      banks_baby_allocations: this.customer.banks_baby_allocations.map(a => ({ ...a }))
    };
    const allocation = (id: number | null | undefined) => this.customer.banks_baby_allocations.find(a => a.id == id) ?? null;
    const units = (a: Customer_Bank_Baby_Allocation | null) => this.customer.banks.find(b => b.id == a?.customer_bank_id)?.raw_material_quantity_units ?? '';

    this.wall_alocation = allocation(order.wall_allocation_id);
    this.crown_allocation = allocation(order.crown_allocation_id);
    this.tails_allocation_l = allocation(order.tails_allocation_id_l);
    this.tails_allocation_r = allocation(order.tails_allocation_id_r);
    this.wall_allocation_units = units(this.wall_alocation);
    this.crown_allocation_units = units(this.crown_allocation);
    this.tails_allocation_units = units(this.tails_allocation_l ?? this.tails_allocation_r);

    const wings = order.wing_quantity * this.order_hats;
    if (this.tails_allocation_l) {
      this.tails_allocation_l.remaining_quantity += wings / 2 - (order.tails_overdraft_l || 0);
    }
    if (this.tails_allocation_r) {
      this.tails_allocation_r.remaining_quantity += wings / 2 - (order.tails_overdraft_r || 0);
    }
    if (order.babies_reserved) {
      for (const segment of ['wall', 'crown'] as const) {
        const allocation_id = segment == 'crown' ? order.crown_allocation_id : order.wall_allocation_id;
        for (const [length, count] of this.babies_per_length(this.order_wing!, segment, wings)) {
          const never_taken = (order.missing_babies ?? [])
            .filter(m => m.segment == segment && m.length == length)
            .reduce((total, m) => total + m.count, 0);
          const stock = this.customer.babies.find(b => b.allocation_id == allocation_id && b.length == length);
          if (stock) {
            stock.quantity += count - never_taken;
          }
          else {
            this.customer.babies.push({ id: 0, allocation_id, length, quantity: count - never_taken, quantity_in_pending_orders: 0 });
          }
        }
      }
    }

    Object.assign(this.customerHat, {
      customer_id: order.customer_id,
      hat_material_id: order.hat_material_id,
      crown_material_id: order.crown_material_id,
      tails_material_id_l: order.tails_material_id_l || null,
      tails_material_id_r: order.tails_material_id_r || null,
      wall_allocation_id: order.wall_allocation_id,
      crown_allocation_id: order.crown_allocation_id,
      tails_allocation_id_l: order.tails_allocation_id_l || null,
      tails_allocation_id_r: order.tails_allocation_id_r || null,
      wing_quantity: order.wing_quantity,
      mayler_width: order.mayler_width,
      hl_width: order.hl_width,
      hr_width: order.hr_width,
      white_hair: !!order.white_hair,
      white_hair_notes: order.white_hair_notes ?? '',
      // the wing of the order is already shortened: the sliders shorten it further
      shorten_top_by: 0,
      shorten_crown_by: 0,
      original_wing_name: order.wing_name,
      wing: copy()
    });
    this.wing_original = copy();
    this.wing_unchanged = copy();
    this.is_wing_customized = false;
    this.selected_wing_id = order.wing_id!;
    this.selected_wing_name = order.wing_name;
    this.use_the_same_allocation_for_wall_and_crown =
      order.hat_material_id == order.crown_material_id && order.wall_allocation_id == order.crown_allocation_id;
    this.use_the_same_allocation_for_l_and_r_h_material =
      order.tails_material_id_l == order.tails_material_id_r && order.tails_allocation_id_l == order.tails_allocation_id_r;
    this.is_hat_tentative = !order.babies_reserved;
    this.allow_shortening_material_babies_in_pairs =
      this.raw_material_names.find(m => m.id == order.hat_material_id)?.allow_shortening_babies_in_pairs ?? false;
    this.kippa_size = order.kippa_size;
    this.diameter_inches = order.diameter_inches;
    this.hair_extensions_enabled = !!order.hair_extensions;
    this.hair_extension_length = order.hair_extensions?.length ?? 1;
    this.hair_extension_count = order.hair_extensions?.positions.length ?? 0;
    this.hair_extensions_changed();

    this.sync_knife_selector();
    this.diagram?.setColors(this.globalsService.currentTheme());
    this.update_table_instructions();
    this.recalculate_hat_size();
    this.calculateVisibleCrown();
    this.aggregateHatBabiesAndMatchingAllocations();
    this.edit_snapshot = this.snapshot();
  }

  /** How many babies of each length the wall (or the crown) of a wing needs, for a number of wings. */
  private babies_per_length(wing: Wing, segment: 'wall' | 'crown', wings: number): Map<number, number> {
    const needed = new Map<number, number>();
    for (const baby of wing.babies) {
      if (baby.position.toUpperCase().startsWith('C') == (segment == 'crown')) {
        needed.set(baby.length, (needed.get(baby.length) ?? 0) + wings);
      }
    }
    return needed;
  }

  /** The babies the changed order needs and its allocations do not have. */
  get missing_for_edit(): { segment: 'wall' | 'crown', length: number, count: number }[] {
    const order = this.edit_order;
    if (!order?.babies_reserved || !this.edit_snapshot || !this.customerHat.wing) {
      return [];
    }
    const left = new Map<string, number>();   // the wall and the crown may share an allocation
    const missing: { segment: 'wall' | 'crown', length: number, count: number }[] = [];
    for (const segment of ['wall', 'crown'] as const) {
      const allocation_id = segment == 'crown' ? order.crown_allocation_id : order.wall_allocation_id;
      for (const [length, count] of this.babies_per_length(this.customerHat.wing, segment, this.customerHat.wing_quantity * this.order_hats)) {
        const key = allocation_id + '|' + length;
        const available = left.get(key) ?? this.customer.babies
          .filter(b => b.allocation_id == allocation_id && b.length == length)
          .reduce((total, b) => total + Math.max(b.quantity, 0), 0);
        left.set(key, Math.max(available - count, 0));
        if (count > available) {
          missing.push({ segment, length, count: count - available });
        }
      }
    }
    return missing;
  }

  // ---- hair extensions: added to the L babies from the one next to the top baby (L9, L8, ...), each only after the one before it ----
  hair_extensions_enabled = false;
  hair_extension_length = 1;      // cm, 0.5 to 3
  hair_extension_count = 0;       // how many L babies have it, from the rightmost

  /** The positions of the L babies of the wing, the one next to the top baby first. */
  private left_positions_right_to_left(): string[] {
    return (this.customerHat.wing?.babies ?? [])
      .map(b => b.position.toUpperCase())
      .filter(p => /^L\d+$/.test(p))
      .sort((a, b) => Number(b.substring(1)) - Number(a.substring(1)));
  }

  /** The babies which have an extension, then the next one which can get it (each appears only once the one before it is checked). */
  get hair_extension_choices(): { position: string, checked: boolean }[] {
    const positions = this.left_positions_right_to_left();
    const count = Math.min(this.hair_extension_count, positions.length);
    return positions.slice(0, count + 1).map((position, i) => ({ position, checked: i < count }));
  }

  get hair_extensions_value(): HairExtensions | null {
    const positions = this.left_positions_right_to_left().slice(0, this.hair_extension_count);
    return (this.hair_extensions_enabled && positions.length > 0) ? { length: Number(this.hair_extension_length), positions } : null;
  }

  /** The list is new on every change detection: its checkboxes must stay put, or a click lands on a checkbox that is replaced */
  track_by_index = (index: number): number => index;

  hair_extensions_enabled_changed(enabled: boolean) {
    this.hair_extensions_enabled = enabled;
    this.hair_extensions_changed();
  }

  /** Checking a baby adds it (the ones before it are there already); unchecking removes it and the ones to its left. */
  hair_extension_toggled(index: number, checked: boolean) {
    this.hair_extension_count = checked ? index + 1 : index;
    this.hair_extensions_changed();
  }

  hair_extensions_changed() {
    this.customerHat.hair_extensions = this.hair_extensions_value;
  }

  private edit_changes(): OrderUpdate {
    const hat = this.customerHat;
    return {
      wing: hat.wing!,
      wing_quantity: Number(hat.wing_quantity),
      kippa_size: Number(this.kippa_size),
      diameter_inches: Number(this.diameter_inches),
      shorten_top_by: Number(this.edit_order?.shorten_top_by || 0) + Number(hat.shorten_top_by || 0),
      shorten_crown_by: Number(this.edit_order?.shorten_crown_by || 0) + Number(hat.shorten_crown_by || 0),
      mayler_width: Number(hat.mayler_width),
      hr_width: Number(hat.hr_width),
      hl_width: Number(hat.hl_width),
      crown_visible: hat.crown_visible,
      crown_length: hat.crown_length,
      white_hair: !!hat.white_hair,
      white_hair_notes: hat.white_hair_notes || '',
      hair_extensions: this.hair_extensions_value
    };
  }

  /** What the user can change, to tell whether anything was changed. */
  private snapshot(): string {
    const { wing, crown_visible, crown_length, ...rest } = this.edit_changes();
    return JSON.stringify([rest, wing.knife, wing.knife_id ?? null, wing.crown_width, wing.split_l1,
      wing.top_tilt ?? 0, wing.top_opening ?? 0, wing.crown_tilt ?? 0, wing.left_tilt ?? 0, wing.right_tilt ?? 0,
      wing.babies.map(b => b.position + ':' + b.length).sort()]);
  }

  get has_edit_changes(): boolean {
    return !!this.edit_snapshot && !!this.customerHat.wing && this.snapshot() != this.edit_snapshot;
  }

  async update_order() {
    if (this.saving_order || !this.has_edit_changes) {
      return;
    }
    if (this.missing_for_edit.length > 0) {
      const confirmed = await this.confirm_action.open_with_message({
        modalTitle: this.translation.t('customers:order_editor.shortage_title'),
        modalText: this.translation.t('customers:order_editor.shortage_warning'),
        dialogIcon: faTriangleExclamation,
        btnYesIcon: faSave,
        btnYesText: this.translation.t('customers:order_editor.shortage_yes'),
        btnYesClass: "btn-warning",
        btnNoText: this.translation.t('common:actions.cancel')
      });
      if (!confirmed) {
        return;
      }
    }
    this.saving_order = true;
    this.ordersService.updateOrder(this.edit_order!.id, this.edit_changes()).subscribe({
      next: (result) => {
        this.saving_order = false;
        this.toastService.showSuccess(result.message);
        this.order_updated.emit();
      },
      error: (error) => {
        console.log(error);
        this.saving_order = false;
        this.toastService.showError(error?.error?.message || this.translation.t('customers:order_editor.update_failed'));
      }
    });
  }

  /** Closes the editing; asks first when changes would be lost. */
  async close_edit() {
    if (this.has_edit_changes) {
      const confirmed = await this.confirm_action.open_with_message({
        modalTitle: this.translation.t('customers:order_editor.discard_title'),
        modalText: this.translation.t('customers:order_editor.discard_text'),
        dialogIcon: faTriangleExclamation,
        btnYesIcon: faTriangleExclamation,
        btnYesText: this.translation.t('customers:order_editor.discard_yes'),
        btnYesClass: "btn-danger",
        btnNoText: this.translation.t('customers:order_editor.keep_editing')
      });
      if (!confirmed) {
        return;
      }
    }
    this.edit_closed.emit();
  }

  @HostListener('window:resize', ['$event'])
    onResize(event: Event) {
        //this.console.log(`w: ${(event.target as Window).innerWidth.toFixed(0)}, h: ${(event.target as Window).innerHeight.toFixed(0)}`);
        const w = (event.target as Window).innerWidth;
        if((w < 1300) && (w <= 1998)){
          this.diagram.scale = 0.9;
          this.diagram.Rebuild();
        }
        if(w < 1198){
          this.diagram.scale = 0.7;
          this.diagram.Rebuild();
        }        
        else {
          this.diagram.scale = 1;
          this.diagram.Rebuild();
        }
    }

    open_wing_editor(){
      this.advanced_wing_editor.wing = this.customerHat!.wing;
      this.advanced_wing_editor_dialog.open();
    }

    revert_advanced_edit(){
      //alert("reverting")
      //this.console.dir(this.advanced_wing_editor.unedited_wing);
      if(this.advanced_wing_editor.unedited_wing) {
        this.customerHat.wing = {...this.advanced_wing_editor.unedited_wing, babies: [...this.advanced_wing_editor.unedited_wing.babies ] };
        this.aggregateHatBabiesAndMatchingAllocations();
        this.update_table_instructions();
        this.order_amount = this.default_order_amount();
        this.recalculate_hat_size();
        this.calculateVisibleCrown();
        this.calculate_wings_per_hat();       
      }
    }
    advanced_edit_confirmed() {
      if(this.advanced_wing_editor.wing) {
        this.customerHat.wing = {...this.advanced_wing_editor.wing, babies: [...this.advanced_wing_editor.wing.babies ] };
        this.aggregateHatBabiesAndMatchingAllocations();
        this.update_table_instructions();
        this.order_amount = this.default_order_amount();
        this.recalculate_hat_size();
        this.calculateVisibleCrown();
        this.calculate_wings_per_hat();     
      }
    }
}