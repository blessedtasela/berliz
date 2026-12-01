import { DatePipe } from '@angular/common';
import { Component, ElementRef, EventEmitter, Input } from '@angular/core';
import { NgxUiLoaderService } from 'ngx-ui-loader';
import { fromEvent, debounceTime, map, tap, switchMap, Observable, of } from 'rxjs';
import { Trainers } from 'src/app/models/trainers.interface';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { TrainerService } from 'src/app/services/trainer.service';
import { resolveStrapiUrl } from 'src/app/utils/strapi-url.util';

@Component({
    selector: 'app-trainers-list',
    templateUrl: './trainers-list.component.html',
    styleUrls: ['./trainers-list.component.css'],
    standalone: false
})
export class TrainersListComponent {
  @Input() trainersResult: Trainers[] = [];
  showFullData: boolean = false;
  @Input()filteredTrainersData: Trainers[] = [];
  @Input()counter: number = 0;
  @Input()totalTrainers: number = 0;

  /**
   * A trainer's own profile photo is a Strapi-hosted PhotoResponse object (photoUrl), never the
   * base64 Users.profilePhoto the photo-data-uri helpers are for -- this used to force the whole
   * object through a base64-only memoizer (`typeof base64 !== 'string'` guard there always failed
   * on an object), so `photoSrc` returned null for every trainer here regardless of whether they
   * had a photo or had just uploaded a new one. Same pattern trainers-details-hero already uses
   * correctly.
   *
   * Returns the fallback path directly rather than null for "no photo" -- an `<img>` with no
   * `src` attribute at all (which is what Angular does with a null binding) never fires the
   * `error` event the template's `data-fallback-src` mechanism relies on, so null would have
   * left a blank box instead of the placeholder icon.
   */
  photoSrc(trainer: Trainers): string {
    const url = trainer.photoResponse?.photoUrl;
    return url ? resolveStrapiUrl(url) : 'assets/icons/user.png';
  }

  constructor(private datePipe: DatePipe,
    private trainerService: TrainerService,
    private ngxService: NgxUiLoaderService,
    private snackbarService: SnackBarService,
    private elementRef: ElementRef) { }

  ngOnInit(): void {
 
  }

  toggleData() {
    this.showFullData = !this.showFullData;
  }


  formatDate(dateString: any): any {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';
    return this.datePipe.transform(date, 'dd/MM/yyyy');
  }

  formatStringtoUrl(string: any) {
    return string.replace(/ /g, "-");
  }
}