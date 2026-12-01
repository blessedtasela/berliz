import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { NO_ERRORS_SCHEMA } from '@angular/core';

import { AdminPaginationComponent } from './admin-pagination.component';

describe('AdminPaginationComponent', () => {
  let component: AdminPaginationComponent;
  let fixture: ComponentFixture<AdminPaginationComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [AdminPaginationComponent],
      imports: [FormsModule],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(AdminPaginationComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  it('renders nothing at all when there are no results -- no empty pager for an empty table', () => {
    component.totalElements = 0;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="admin-pagination"]')).toBeNull();
  });

  describe('range text', () => {
    it('shows the right 1-indexed range for a full middle page', () => {
      component.page = 1; // 0-indexed -- the 2nd page
      component.pageSize = 25;
      component.totalElements = 120;
      expect(component.rangeStart).toBe(26);
      expect(component.rangeEnd).toBe(50);
    });

    it('clamps the end of a partial last page to the real total, not a full page size', () => {
      component.page = 4;
      component.pageSize = 25;
      component.totalElements = 103; // page 5 (index 4) only has 3 rows
      expect(component.rangeStart).toBe(101);
      expect(component.rangeEnd).toBe(103);
    });
  });

  describe('prev/next', () => {
    it('hasPrev is false on the first page, true after that', () => {
      component.page = 0;
      expect(component.hasPrev).toBeFalse();
      component.page = 1;
      expect(component.hasPrev).toBeTrue();
    });

    it('hasNext is false on the last page', () => {
      component.page = 2;
      component.totalPages = 3; // pages 0,1,2 -- page 2 is the last
      expect(component.hasNext).toBeFalse();
      component.page = 1;
      expect(component.hasNext).toBeTrue();
    });

    it('goToPrev/goToNext emit the right 0-indexed page, and do nothing at the edges', () => {
      component.page = 1;
      component.totalPages = 3;
      const emitted: number[] = [];
      component.pageChange.subscribe(p => emitted.push(p));

      component.goToPrev();
      component.goToNext();
      expect(emitted).toEqual([0, 2]);

      component.page = 0;
      component.goToPrev(); // no-op, already first
      component.page = 2;
      component.goToNext(); // no-op, already last
      expect(emitted).toEqual([0, 2]);
    });

    it('ignores clicks while a fetch is already in flight, so a double-click cannot fire two requests', () => {
      component.page = 1;
      component.totalPages = 3;
      component.loading = true;
      const emitted: number[] = [];
      component.pageChange.subscribe(p => emitted.push(p));

      component.goToPrev();
      component.goToNext();

      expect(emitted).toEqual([]);
    });
  });

  it('onPageSizeChange emits the chosen size, unless a fetch is already in flight', () => {
    const emitted: number[] = [];
    component.pageSizeChange.subscribe(s => emitted.push(s));

    component.onPageSizeChange({ target: { value: '50' } });
    expect(emitted).toEqual([50]);

    component.loading = true;
    component.onPageSizeChange({ target: { value: '100' } });
    expect(emitted).toEqual([50]);
  });
});
