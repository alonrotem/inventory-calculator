import { AfterViewInit, Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewChild, inject } from '@angular/core';
import { WingsService } from '../../../services/wings.service';
import { aggregated_babies, HatsCalculatorService } from '../../../services/hats-calculator.service';
import { Allocation_Baby, Customer_Bank_Baby_Allocation, Wing, WingBaby, ShortWingsInfo, OrderAdvisorWingOverall, OrderAdvisorHatsSuggestionAlternative, Customer_Bank, OrderAdvisorHatsSuggestion, WingsListItem } from '../../../../types';
import { firstValueFrom } from 'rxjs';
import { Router, withEnabledBlockingInitialNavigation } from '@angular/router';
import { AsyncPipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { faArrowsRotate, faLightbulb, faSave, faTriangleExclamation, IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { ModalDialogComponent } from "../../common/modal-dialog/modal-dialog.component";
import { NgSelectModule } from '@ng-select/ng-select';
import { FormsModule } from '@angular/forms';
import { UsersService } from '../../../services/users.service';
import { HasPermissionPipe } from '../../../utils/pipes/has-permission.pipe';
import { SettingsService } from '../../../services/settings.service';
import { KnivesService } from '../../../services/knives.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';
import { TranslationService } from '../../../i18n/translation.service';
import { WingDiagramComponent } from '../../wings/wing-diagram/wing-diagram.component';
import { PrefixPipe } from '../../../utils/pipes/prefix-pipe';
import { SortBabiesPipe } from '../../../utils/pipes/sort-babies-pipe';

/** The size of the bigger wing preview, in px (as in the scss). */
const BIG_PREVIEW = { width: 500, height: 390 };

@Component({
  selector: 'app-order-advisor',
  standalone: true,
  imports: [TranslatePipe, NgIf, NgFor, FaIconComponent, ModalDialogComponent, NgSelectModule, FormsModule, DecimalPipe, AsyncPipe, HasPermissionPipe, WingDiagramComponent, PrefixPipe, SortBabiesPipe ],
  templateUrl: './order-advisor.component.html',
  styleUrl: './order-advisor.component.scss'
})
export class OrderAdvisorComponent implements OnInit, AfterViewInit, OnChanges {
  private translation = inject(TranslationService);


  /** more than one allocation is involved (the no-capacity message says "these allocations") */
  get many_allocations(): boolean {
    return !!((this.wall_allocation && this.crown_allocation && this.tails_allocation_l && this.tails_allocation_r) || (this.wall_allocation?.id == this.crown_allocation?.id));
  }
  
  @Input() wall_bank: Customer_Bank | null = null;
  @Input() crown_bank: Customer_Bank | null = null;
  @Input() tails_bank: Customer_Bank | null = null;
  @Input() customer_id: number = 0;
  @Input() wing_id: number = 0;
  @Input() wing: Wing | null = null;
  @Input() wall_allocation: Customer_Bank_Baby_Allocation | null = null;
  @Input() crown_allocation: Customer_Bank_Baby_Allocation | null = null;
  @Input() tails_allocation_l: Customer_Bank_Baby_Allocation | null = null;
  @Input() tails_allocation_r: Customer_Bank_Baby_Allocation | null = null;
  @Input() customer_wall_babies: Allocation_Baby[] = [];
  @Input() customer_crown_babies: Allocation_Baby[] = [];
  @Input() show_options_button: boolean = true;
  @Input() try_to_exceed: number = -1;
  /** the wings per hat when nothing else says (a wing which is not set to calculate it, and the customer has no default) */
  @Input() numOfWingsPerHat: number = 44;
  /** the customer's default number of wings per hat (none: null) */
  @Input() customer_default_wings: number | null = null;
  /** the diameter of the hat, inches, for the wings which are calculated by their crown width (as the calculator's default, while the size is not known) */
  @Input() diameter_inches: number = 11.5;
  @Input() show_help_me_adjust_button: boolean = true;
  @Input() is_demo_customer: boolean = false;

  @Input() wait_for_saved_changes: boolean = false;
  @Input() pending_saved_changes: boolean = true;
  @Output() triggerSaveChanges = new EventEmitter<any>();

  @ViewChild("advisor_dialog") advisor_dialog!: ModalDialogComponent;
  @ViewChild("hat_creation_assistant") hat_creation_assistant!: ModalDialogComponent;

  user$ = this.usersService.user$

  /** the wing whose bigger preview is shown, and where on the screen */
  hovered_preview: { wing: Wing; left: number; top: number } | null = null;

  allocation_wall_babies: Allocation_Baby[] = [];
  allocation_crown_babies: Allocation_Baby[] = [];
  total_missing_babies: number = 0;
  total_missing_babies_wall: number = 0;
  total_missing_babies_crown: number = 0;
  sufficient_babies_in_allocations: boolean = false;

  calculating: boolean = false;
  not_enough_data: boolean = false;
  systemWings: Wing[] = [];
  suggestions: OrderAdvisorWingOverall = {
    wing_suggestions: [],
    max_num_of_hats: 0,
    max_hat_wing_name: '',
    max_hat_wing_id: 0,
    crown_allocation_id: 0,
    wall_allocation_id: 0
  };
  faLightbulb: IconDefinition = faLightbulb;
  faTriangleExclamation: IconDefinition = faTriangleExclamation;
  faArrowsRotate: IconDefinition = faArrowsRotate;
  faSave: IconDefinition = faSave;

  //Exceed calculator (to improve the wing selection)
  exceed_number_of_hats_message: string = "";
  already_at_max_num_of_hats: boolean = false;
  exceed_number_shorten_top: number = -1;
  exceed_number_shorten_crown: number = -1;
  @Output() fetchExceedInstructions = new EventEmitter<any>();

  //wing construction assistant
  assistant_selected_wing_id: number  | null= null;
  /** the wings per hat in the assistant: the wing's number, as the calculator has it, which can be changed here */
  assistant_wings_per_hat: number = 44;
  //assistant_wing_quantity: number = 44;
  assistant_num_of_hats: number = 0;
  assistant_aggregated_hat_babies: aggregated_babies[] = []; //containing aggregated babies with length, quantity and num of hats
  assistant_aggregated_crown_babies: aggregated_babies[] = []; //crown_babies are used only if the allocations are split between hat and crown  
  @Output() assistantAutoAddBabies = new EventEmitter<any>();
  customer_banks_babies_reduce_from_allocation: boolean = false;
  wing_has_no_babies: boolean = false;

  constructor(
    private wingsSerice: WingsService, 
    private hatsCalculatorService: HatsCalculatorService,
    private router: Router,
    private usersService: UsersService, 
    private settingsService: SettingsService,
    private knivesService: KnivesService) 
  {  }

  ngOnInit(): void {
  }

  /** the knives which have the number of wings per hat calculated (from the diameter and the crown width) */
  private knives_calculating_wings = new Set<number>();

  /**
   * The number of wings per hat of a wing, as the hat calculator has it: calculated from the diameter and the crown width for the knives
   * which are set so, else the customer's default, else numOfWingsPerHat.
   */
  wingsPerHatFor(wing: Wing): number {
    if(wing.knife_id && this.knives_calculating_wings.has(wing.knife_id) && (wing.crown_width ?? 0) > 0){
      const circumference_cm = (this.diameter_inches * 2.54 * Math.PI) - 1;
      return Math.floor(circumference_cm / wing.crown_width!);
    }
    return this.customer_default_wings || this.numOfWingsPerHat;
  }

  ngAfterViewInit(): void {
    this.knivesService.getKnives({ page: 0, perPage: 0 }).subscribe({
      next: knives => {
        this.knives_calculating_wings = new Set(knives.data.filter(k => !!k.calculate_wings_by_crown).map(k => k.id));
        this.runCalculations();
      },
      error: () => { /* the default number of wings is used */ }
    });
    this.settingsService.getSettings(["customer_banks_babies_reduce_from_allocation"]).subscribe({
      next: (setting:Record<string, any>) => { 
        this.customer_banks_babies_reduce_from_allocation = setting["customer_banks_babies_reduce_from_allocation"]; 
      },
      error: (err: any) => {  console.error(err) }
    });
    //// console.dir();
    this.runCalculations();
  }

  ngOnChanges(changes: SimpleChanges): void {
    //// console.log("ngOnChanges:");
    //// console.dir(changes);
    this.allocation_wall_babies = this.customer_wall_babies.filter(b => b.allocation_id == ((this.wall_allocation) ? this.wall_allocation.id : 0));
    this.allocation_crown_babies = this.customer_crown_babies.filter(b => b.allocation_id == ((this.crown_allocation) ? this.crown_allocation.id : 0));

    this.wing_has_no_babies = (this.wing_id > 0 && this.wing != null && this.wing.babies.length == 0);
    this.runCalculations();
  }

  updateBabies(new_wall_babies: Allocation_Baby[], new_crown_babies: Allocation_Baby[] ) {
    this.customer_wall_babies = new_wall_babies;
    this.customer_crown_babies = new_crown_babies;
    this.allocation_wall_babies = this.customer_wall_babies.filter(b => b.allocation_id == ((this.wall_allocation) ? this.wall_allocation.id : 0));
    this.allocation_crown_babies = this.customer_crown_babies.filter(b => b.allocation_id == ((this.crown_allocation) ? this.crown_allocation.id : 0));
    //// console.log("advisor updated " + this.wall_allocation!.id);
    //// console.dir(this.allocation_wall_babies);
    this.runCalculations();
  }

  runCalculations() {
    // console.log("runCalculations: ");
    //// console.dir(this.wall_allocation)
    if(!this.wait_for_saved_changes || !this.pending_saved_changes) {
      this.calculating = true;
      //// console.log("recalculating with " + this.numOfWingsPerHat + " wings per hat");
      this.calculate(this.numOfWingsPerHat).then((data: OrderAdvisorWingOverall) => {
        this.calculating = false;
        //// console.dir(this.suggestions);
      });
    }
  }

  //aggregate the wings with their babies
  async formatWingCalculationItemsAsWings(wingShortInfo: ShortWingsInfo[]): Promise<void> {
    this.systemWings = [];

    let wing_ids = [...new Set(wingShortInfo.map(w => w.w_id))];
    // only the wings the customer can use: with the knives available to them, or private wings assigned to them (as in the hat calculator)
    if(!this.is_demo_customer && this.customer_id > 0) {
      let allowed_wing_ids = new Set<number>();
      try {
        const customer_wings = await firstValueFrom(this.wingsSerice.getWings_for_customer(this.customer_id));
        allowed_wing_ids = new Set(customer_wings.data.map((w: WingsListItem) => w.id));
      }
      catch(err) { console.error(err); }
      wing_ids = wing_ids.filter(id => allowed_wing_ids.has(id));
    }
    let wing_ids_assigned_to_customer: number[] = [];
    // console.log(" ===== this.wingsSerice.get_wing_ids_assigned_to_customer");

    // Wrap the observable in a Promise so we can await it
    await new Promise<void>((resolve, reject) => {
      this.wingsSerice.get_wing_ids_assigned_to_customer(this.customer_id).subscribe({
        next: (ids: number[]) => {
          // console.log("=== ids of wings assigned to customer: ", ids);
          wing_ids_assigned_to_customer = ids;
          this.systemWings = [];
          // console.log("Wing short info: ", wing_ids);
          wing_ids.forEach((w_id) => {
            let wing = wingShortInfo.find(w => w.w_id == w_id);
            // console.log("wing -> ", wing);
            if (wing) {
              let babies = wingShortInfo.filter(b => b.w_id == w_id).map((b): WingBaby => {
                return {
                  id: b.b_id,
                  wing_id: w_id,
                  length: b.l,
                  position: b.p
                }
              });
              // console.log("pushing wing " + wing.w_n + " with babies: " + babies.length);
              this.systemWings.push({
                id: w_id,
                name: wing.w_n,
                split_l1: wing.splt_l1,
                crown_width: wing.cr_wdt ?? null,
                top_tilt: wing.t_tilt,
                top_opening: wing.t_open,
                crown_tilt: wing.c_tilt ?? 0,
                left_tilt: wing.l_tilt ?? 0,
                right_tilt: wing.r_tilt ?? 0,
                knife: 0,
                knife_id: wing.k_id ?? null,
                babies: babies,
                allow_shortening_babies_in_pairs: false,
                customers: [{ id: wing_ids_assigned_to_customer.includes(w_id) ? this.customer_id : 0, name: '', is_demo_customer: false }]
              });
            }
          });
          this.systemWings = [...this.systemWings];
          // console.log("System wings after formatting: ", this.systemWings.length);
          resolve();
        },
        error: (err: any) => {  console.error(err); reject(err); }
      });
    });
  }

  async calculate(numOfWingsPerHat:number=44) : Promise<OrderAdvisorWingOverall> {
    // console.log("Calculating with numOfWingsPerHat: " + numOfWingsPerHat);
    if(!this.wall_allocation || !this.crown_allocation) {
      this.not_enough_data = true;
      return new Promise((resolve, reject ) => { resolve({
            wing_suggestions: [],
            max_num_of_hats: 0,
            max_hat_wing_name: '',
            max_hat_wing_id: 0,
            wall_allocation_id: 0,
            crown_allocation_id: 0
        })
      });
    }
    this.not_enough_data = false;
    this.exceed_number_of_hats_message = "";
    this.already_at_max_num_of_hats = false;
    return new Promise((resolve, reject) => {
      this.wingsSerice.getAllNonCustomerWingsAndBabies(this.wing_id).subscribe({
        next: async (allNonCustomerWingsInfo: ShortWingsInfo[]) => {
          await this.formatWingCalculationItemsAsWings(allNonCustomerWingsInfo);
          // after the await, and with no other await until the end: when the calculation runs twice at once, each run has its own suggestions (adding to the same ones listed everything twice)
          this.suggestions = {
            wing_suggestions: [],
            max_num_of_hats: 0,
            max_hat_wing_id: 0,
            max_hat_wing_name: '',
            wall_allocation_id: 0,
            crown_allocation_id: 0
          };

          this.suggestions.wall_allocation_id = (this.wall_allocation) ? this.wall_allocation.id : 0;
          this.suggestions.crown_allocation_id = (this.crown_allocation) ? this.crown_allocation.id : 0;
          // console.log("()()() systemWings: ", this.systemWings);
          this.systemWings.forEach((systemWing: Wing) => {
            // console.log("=== Calculating for wing " + systemWing.name);
            this.calculateHatInfoForWing(
              systemWing,
              0, //reduce top
              0, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              0, //reduce top
              0.5, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              0, //reduce top
              1, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              0.5, //reduce top
              0, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              0.5, //reduce top
              0.5, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              0.5, //reduce top
              1, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              1, //reduce top
              0, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              1, //reduce top
              0.5, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
            this.calculateHatInfoForWing(
              systemWing,
              1, //reduce top
              1, //reduce crown
              this.wall_allocation!,        //wall
              this.allocation_wall_babies,  //wall
              this.crown_allocation!,       //crown
              this.allocation_crown_babies, //crown
              this.wingsPerHatFor(systemWing)
            );
          });
          this.suggestions.wing_suggestions.sort((w1: OrderAdvisorHatsSuggestion, w2: OrderAdvisorHatsSuggestion) => {
            const w1_len = w1.wing_name.match(/[^\d]*(\d*)[^\d]*/);
            const w2_len = w2.wing_name.match(/[^\d]*(\d*)[^\d]*/);
            if (w1_len && w2_len && w1_len.length > 1 && w2_len.length > 1) {
              return Number(w2_len[1]) - Number(w1_len[1]);
            }
            else {
              return 0;
            }
          });
          this.suggestions.wing_suggestions.forEach(wing_suggestion => {
            wing_suggestion.alternatives.sort((alt_a, alt_b) => alt_b.max_num_of_hats - alt_a.max_num_of_hats);
          });
          resolve(this.suggestions);
        }
      })
    })
  }

    calculateHatInfoForWing(
      wing: Wing,
      reduceTop: number,
      reduceCrown: number,
      wallAllocation: Customer_Bank_Baby_Allocation,
      wallAllocationBabies: Allocation_Baby[],
      crownAllocation: Customer_Bank_Baby_Allocation,
      crownAllocationBabies: Allocation_Baby[],
      wingsPerHat: number
    ){
      if(wing.babies.length == 0){
        this.exceed_number_of_hats_message = this.translation.t('customers:advisor.exceed_wing_no_babies');
        return;
      }

      let adjustedWing: Wing | null = wing;
      if(reduceTop > 0 || reduceCrown > 0){
        const allow_shortening_babies_in_pairs = (wing.allow_shortening_babies_in_pairs && this.wall_bank != null && this.wall_bank.allow_shortening_babies_in_pairs);
        adjustedWing = this.hatsCalculatorService.adjustWingToShortenedTCrownOrTop(wing, reduceTop, reduceCrown, allow_shortening_babies_in_pairs);
      }
      // console.log("Calculating for wing " + wing.name + " with reduceTop " + reduceTop + " and reduceCrown " + reduceCrown);
      let hats_info = this.hatsCalculatorService.aggregateHatBabiesAndMatchingAllocations(
        adjustedWing,
        wallAllocation, 
        crownAllocation,               //same allocation for crown and wall
        this.tails_allocation_l, 
        this.tails_allocation_r,                                          //not counting tails here
        wallAllocationBabies, crownAllocationBabies,  //same babies for crown and wall
        wingsPerHat, -1, false,
        wallAllocation.id != crownAllocation.id
      );
      // console.log("Got " + hats_info.total_num_of_possible_hats + " hats");
      if(this.tails_allocation_l && this.tails_allocation_r && hats_info.max_num_of_hats_with_tails <= 0 && this.suggestions.wing_suggestions.length == 0){
        this.try_to_exceed = -1;
        this.suggestions.max_num_of_hats = -1;
        return;
      }

      if(hats_info.total_num_of_possible_hats > 0) {
        //// console.log("For wing " + wing.name + "(alloc(w) #" + wallAllocation.id + ", alloc(c) #" + crownAllocation.id + ", top: -"+ reduceTop + ", crown: -" + reduceCrown + "):" +  hats_info.total_num_of_possible_hats + " hats");
        
        //if there no is a suggestion for this wing, create one
        let wing_suggestion = this.suggestions.wing_suggestions.find(w => w.wing_id == wing.id);
        if(!wing_suggestion){
          wing_suggestion = {
            wing_id: wing.id,
            wing_name: wing.name,
            num_of_wings_per_hat: wingsPerHat,
            max_num_of_hats: hats_info.total_num_of_possible_hats,///*Math.max(hats_info.total_num_of_possible_hats,*/ this.suggestions.max_num_of_hats/*)*/,
            alternatives: []
          };
          this.suggestions.wing_suggestions.push(wing_suggestion);
        }
        if(wing_suggestion.alternatives.some(a => a.shorten_top == reduceTop && a.shorten_crown == reduceCrown)){
          return;   // already there
        }
        wing_suggestion.alternatives.push({
          shorten_top: reduceTop,
          shorten_crown: reduceCrown,
          max_num_of_hats: hats_info.total_num_of_possible_hats,
          descriptive_string: this.generateDescriptiveString(reduceTop, reduceCrown, hats_info.total_num_of_possible_hats, wingsPerHat)
        });
        if(hats_info.total_num_of_possible_hats > wing_suggestion.max_num_of_hats){
          wing_suggestion.max_num_of_hats = hats_info.total_num_of_possible_hats;
        }

        if(hats_info.total_num_of_possible_hats > this.suggestions.max_num_of_hats){
          this.suggestions.max_num_of_hats = hats_info.total_num_of_possible_hats;
          this.suggestions.max_hat_wing_id = wing.id;
          this.suggestions.max_hat_wing_name = wing.name;
        }
      }
      if(this.try_to_exceed >= 0) {
        if(this.wing_id > 0 && this.suggestions.max_num_of_hats > this.try_to_exceed){
          let current_wing_alternatives = this.suggestions.wing_suggestions.find(s => s.wing_id == this.wing_id);
          if(current_wing_alternatives) {
            let highest_alternative = current_wing_alternatives.alternatives.find(a => a.max_num_of_hats == this.suggestions.max_num_of_hats);
            const shorten_top = highest_alternative?.shorten_top ?? 0;
            const shorten_crown = highest_alternative?.shorten_crown ?? 0;
            this.exceed_number_of_hats_message = this.translation.t('customers:advisor.exceed_get', {
              count: highest_alternative?.max_num_of_hats,
              top: shorten_top > 0 ? this.translation.t('customers:advisor.exceed_reduce_top', { length: this.translation.t('common:units.cm_1', { value: shorten_top }) }) : this.translation.t('customers:advisor.exceed_zero_top'),
              crown: shorten_crown > 0 ? this.translation.t('customers:advisor.exceed_reduce_crown', { length: this.translation.t('common:units.cm_1', { value: shorten_crown }) }) : this.translation.t('customers:advisor.exceed_zero_crown')
            });

            this.exceed_number_shorten_top = highest_alternative?.shorten_top ?? -1;
            this.exceed_number_shorten_crown = highest_alternative?.shorten_crown ?? -1;
          }

          this.already_at_max_num_of_hats = false;
        }
        else {
          this.exceed_number_of_hats_message = this.translation.t('customers:advisor.exceed_at_max');

          this.already_at_max_num_of_hats = true;
          this.exceed_number_shorten_top = -1;
          this.exceed_number_shorten_crown = -1;
        }
      }         
    }

    generateDescriptiveString(shorten_top: number, shorten_crown: number, num_of_hats: number, wings_per_hat: number){
      // what the estimate is based on: how many wings each hat has
      return this.translation.t('customers:advisor.descr_with_wings', { text: this.baseDescriptiveString(shorten_top, shorten_crown, num_of_hats), wings: wings_per_hat });
    }

    private baseDescriptiveString(shorten_top: number, shorten_crown: number, num_of_hats: number){
      if(shorten_crown == 0 && shorten_top == 0){
        return this.translation.t('customers:advisor.descr_original', { count: num_of_hats });
      }
      if(shorten_crown > 0 && shorten_top == 0){
        return this.translation.t('customers:advisor.descr_crown', { count: num_of_hats, crown: this.translation.t('common:units.cm_1', { value: shorten_crown }) });
      }
      if(shorten_crown == 0 && shorten_top > 0){
        return this.translation.t('customers:advisor.descr_top', { count: num_of_hats, top: this.translation.t('common:units.cm_1', { value: shorten_top }) });
      }
      if(shorten_crown > 0 && shorten_top > 0){
        return this.translation.t('customers:advisor.descr_both', { count: num_of_hats, crown: this.translation.t('common:units.cm_1', { value: shorten_crown }), top: this.translation.t('common:units.cm_1', { value: shorten_top }) });
      }
      return "";
    }

    previewWing(wing_id: number): Wing | undefined {
      return this.systemWings.find(w => w.id == wing_id);
    }

    /** The knife of a wing's preview; without access to knives the server would refuse, so the default shape is drawn. */
    previewKnifeId(wing: Wing): number | null {
      return this.usersService.can('R', 'knives') ? (wing.knife_id ?? null) : null;
    }

    /** Shows the bigger preview beside the small one: on its right, or on its left when there is no room, and inside the window. */
    showBigPreview(wing: Wing, event: Event) {
      const small = (event.currentTarget as HTMLElement).getBoundingClientRect();
      const gap = 10;
      let left = small.right + gap;
      if (left + BIG_PREVIEW.width > window.innerWidth) {
        left = small.left - gap - BIG_PREVIEW.width;
      }
      const top = Math.min(small.top + small.height / 2 - BIG_PREVIEW.height / 2, window.innerHeight - BIG_PREVIEW.height - gap);
      this.hovered_preview = { wing, left: Math.max(gap, left), top: Math.max(gap, top) };
    }

    hideBigPreview() {
      this.hovered_preview = null;
    }

    openAdviseTable() {
      // console.dir(this.wall_allocation);
      this.hideBigPreview();
      this.advisor_dialog.open();
    }

    /** The "order now" buttons lead to the hat calculator: only for users who may use it. */
    get can_calculate_order(): boolean { return this.usersService.can_calculate_order; }

    goToCalculator(wing_id: number, wall_allocation_id:number, crown_allocation_id: number, shorten_top: number, shorten_crown: number){
      this.advisor_dialog.onCancel();
      let queryParams = { 
        wing_id: wing_id,
        w_mat: this.wall_bank!.raw_material_id,
        c_mat: this.crown_bank!.raw_material_id,
        w_aloc: wall_allocation_id,
        c_aloc: crown_allocation_id,
        s_t: shorten_top,
        s_c: shorten_crown,
        t_aloc: 0,
        t_mat: 0,
      };
      if(this.tails_bank && this.tails_bank.raw_material_id){
        queryParams["t_mat"] = this.tails_bank.raw_material_id;
      }
      // For now, at this stage, we consider just one allocation (L) for both L and R here
      if(this.tails_allocation_l){
        queryParams["t_aloc"] = this.tails_allocation_l.id;
      }
      this.router.navigate(['/inventory/customer/hat-calculator'], { 
        queryParams: queryParams,
        queryParamsHandling:'merge'
      });
    }

    helpCreateHat(){
      // console.dir(this.wall_allocation);
      if(this.systemWings.length == 1){
        this.assistant_selected_wing_id = this.systemWings[0].id;
      }
      else {
        this.assistant_selected_wing_id = null;
      }
      //this.numOfWingsPerHat = 44;
      this.assistant_num_of_hats = 1;
      this.hat_creation_assistant.open();
      this.assistant_wing_changed();
    }

    /** another wing was picked: its number of wings per hat is the starting point */
    assistant_wing_changed() {
      const wing = this.systemWings.find(w => w.id == this.assistant_selected_wing_id);
      this.assistant_wings_per_hat = wing ? this.wingsPerHatFor(wing) : (this.customer_default_wings || this.numOfWingsPerHat);
      this.assistant_recalculate();
    }

    assistant_recalculate () {
      this.total_missing_babies = 0;
      this.total_missing_babies_wall = 0;
      this.total_missing_babies_crown = 0;
      //according to the system setting, if we do not reduce babies from the allocation, it does not matter how many babies are needed
      //it's up to the employee to cut the babies as necessary.
      //(customer cannot add/remove babies anyway)
      if(this.customer_banks_babies_reduce_from_allocation){
        this.sufficient_babies_in_allocations = false;
      }
      if(this.assistant_selected_wing_id && this.assistant_selected_wing_id > 0){
        let wing = this.systemWings.find(w => w.id == this.assistant_selected_wing_id);
        if(wing){
          let aggregation = this.hatsCalculatorService.aggregateHatBabiesAndMatchingAllocations(
            wing, 
            this.wall_allocation, 
            this.crown_allocation,
            null,
            null,
            this.allocation_wall_babies, 
            this.allocation_crown_babies, 
            this.assistant_wings_per_hat, 
            this.assistant_num_of_hats,
            false,
            this.wall_allocation?.id != this.crown_allocation?.id);
            //// console.dir(aggregation);

          this.assistant_aggregated_hat_babies = aggregation.hat_babies;
          this.assistant_aggregated_crown_babies = aggregation.crown_babies;
          this.assistant_aggregated_hat_babies.forEach(wing_baby_info => {
            let total_needed_per_hat = wing_baby_info.quantity //number of babies in this length required per hat
            let total_for_all_hats = total_needed_per_hat * this.assistant_num_of_hats;
            wing_baby_info.remaining = Math.max(total_for_all_hats - wing_baby_info.quantity_in_allocation, 0);
            this.total_missing_babies += wing_baby_info.remaining;
            this.total_missing_babies_wall += wing_baby_info.remaining;
          });
          this.assistant_aggregated_crown_babies.forEach(wing_baby_info => {
            let total_needed_per_hat = wing_baby_info.quantity //number of babies in this length required per hat
            let total_for_all_hats = total_needed_per_hat * this.assistant_num_of_hats;
            wing_baby_info.remaining = Math.max(total_for_all_hats - wing_baby_info.quantity_in_allocation, 0);
            this.total_missing_babies += wing_baby_info.remaining;
            this.total_missing_babies_crown += wing_baby_info.remaining;
          });
        }
      }
      //2 different allocations
      if(this.wall_allocation && this.crown_allocation && this.wall_allocation.id != this.crown_allocation.id){
        if(this.total_missing_babies_crown <= this.crown_allocation.remaining_quantity &&
          this.total_missing_babies_wall <= this.wall_allocation.remaining_quantity) {
            this.sufficient_babies_in_allocations = true;
          }
      }
      else {
        if(this.wall_allocation && this.total_missing_babies <= this.wall_allocation.remaining_quantity){
          this.sufficient_babies_in_allocations = true;
        }
      }
    }

    assistant_add_babies() {
      //// console.log("emitting: ");
      //// console.dir(this.wall_allocation)
      this.assistantAutoAddBabies.emit({
        hat_alloc_id: ((this.wall_allocation) ? this.wall_allocation.id : 0),
        crown_alloc_id: ((this.crown_allocation) ? this.crown_allocation.id : 0),
        hat: this.assistant_aggregated_hat_babies,
        crown: this.assistant_aggregated_crown_babies
      });
    }

    emit_exceed_operation(){
      this.fetchExceedInstructions.emit({ 
        top: this.exceed_number_shorten_top, 
        crown: this.exceed_number_shorten_crown
      });
    }

    emitSaveChanges(){
      this.triggerSaveChanges.emit();
    }
}
