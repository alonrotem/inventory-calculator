import { Component, inject, Input, OnInit } from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';
import { AddressFields, Country } from '../../../../types';
import { InfoService } from '../../../services/info.service';
import { TranslatePipe } from '../../../i18n/translate.pipe';

/**
 * Street address, city, state, postal code and country of a user or a customer.
 * It must be inside a template form, and its fields are part of that form (validity, pristine).
 */
@Component({
  selector: 'app-address-fields',
  standalone: true,
  imports: [TranslatePipe, FormsModule],
  templateUrl: './address-fields.component.html',
  styleUrl: './address-fields.component.scss',
  viewProviders: [{ provide: ControlContainer, useExisting: NgForm }]
})
export class AddressFieldsComponent implements OnInit {
  private static instances = 0;
  /** Keeps the element ids apart, as several forms with these fields are in the page at once. */
  readonly uid = 'address' + (++AddressFieldsComponent.instances);
  private infoService = inject(InfoService);

  /** The object holding the address fields, changed in place. */
  @Input({ required: true }) model!: AddressFields;

  /** Off where the form has a street field of its own. */
  @Input() show_street = true;

  countries: Country[] = [];

  ngOnInit() {
    this.infoService.getCountries().subscribe({
      next: countries => this.countries = countries,
      error: error => console.log(error)
    });
  }
}
