import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { DatePipe } from '@angular/common';
import { provideMockStore } from '@ngrx/store/testing';
import { NEVER, of } from 'rxjs';

import { CenterSearchResultComponent } from './center-search-result.component';
import { CenterService } from 'src/app/services/center.service';
import { RxStompService } from 'src/app/services/rx-stomp.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';
import { StrapiUrlPipe } from 'src/app/shared/pipes/strapi-url.pipe';

describe('CenterSearchResultComponent', () => {
  let component: CenterSearchResultComponent;
  let fixture: ComponentFixture<CenterSearchResultComponent>;

  beforeEach(() => {
    const centerServiceSpy = jasmine.createSpyObj('CenterService', ['likeCenter']);
    const rxStompServiceSpy = jasmine.createSpyObj('RxStompService', ['watch']);
    rxStompServiceSpy.watch.and.returnValue(NEVER);
    const snackbarSpy = jasmine.createSpyObj('SnackBarService', ['openSnackBar']);

    TestBed.configureTestingModule({
      declarations: [CenterSearchResultComponent],
      imports: [StrapiUrlPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        DatePipe,
        provideMockStore(),
        { provide: CenterService, useValue: centerServiceSpy },
        { provide: RxStompService, useValue: rxStompServiceSpy },
        { provide: SnackBarService, useValue: snackbarSpy }
      ]
    });
    fixture = TestBed.createComponent(CenterSearchResultComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /** GN-120: a center with no photo resolved src="" -- an empty src doesn't reliably fire
   *  (error) in every browser, so the page just stayed blank instead of showing a placeholder. */
  it('shows the default avatar immediately for a center with no photo, without waiting on (error)', () => {
    component.centersResult = [{ id: 1, name: 'M Fitness Sources' } as any];
    fixture.detectChanges();

    const img: HTMLImageElement = fixture.nativeElement.querySelector('img');
    expect(img.src).toContain('assets/avatar.png');
  });
});
