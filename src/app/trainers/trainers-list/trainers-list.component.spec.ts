import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NgxUiLoaderService } from 'ngx-ui-loader';

import { TrainersListComponent } from './trainers-list.component';
import { TrainerService } from 'src/app/services/trainer.service';
import { SnackBarService } from 'src/app/services/snack-bar.service';

describe('TrainersListComponent', () => {
  let component: TrainersListComponent;
  let fixture: ComponentFixture<TrainersListComponent>;

  beforeEach(() => {
    const trainerServiceSpy = jasmine.createSpyObj('TrainerService', ['getActiveTrainers']);
    const ngxServiceSpy = jasmine.createSpyObj('NgxUiLoaderService', ['start', 'stop']);
    const snackbarSpy = jasmine.createSpyObj('SnackBarService', ['openSnackBar']);

    TestBed.configureTestingModule({
      declarations: [TrainersListComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        DatePipe,
        { provide: TrainerService, useValue: trainerServiceSpy },
        { provide: NgxUiLoaderService, useValue: ngxServiceSpy },
        { provide: SnackBarService, useValue: snackbarSpy }
      ]
    });
    fixture = TestBed.createComponent(TrainersListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /**
   * photoSrc() used to force the whole PhotoResponse object through a base64-only memoizer
   * (typeof check always failed on an object) -- every trainer's card showed no photo at all,
   * uploaded or not. This locks in the real fix: resolve the Strapi URL directly.
   */
  describe('photoSrc', () => {
    it('resolves a real photo URL from the trainer\'s PhotoResponse', () => {
      const trainer: any = { id: 1, photoResponse: { photoUrl: '/uploads/trainer-1.jpg' } };
      expect(component.photoSrc(trainer)).toContain('/uploads/trainer-1.jpg');
    });

    it('falls back to the placeholder icon, not null, when there is no photo', () => {
      const trainer: any = { id: 2, photoResponse: null };
      expect(component.photoSrc(trainer)).toBe('assets/icons/user.png');
    });

    it('passes an already-absolute URL straight through', () => {
      const trainer: any = { id: 3, photoResponse: { photoUrl: 'https://media.berliz.fitness/trainer-3.jpg' } };
      expect(component.photoSrc(trainer)).toBe('https://media.berliz.fitness/trainer-3.jpg');
    });
  });
});
