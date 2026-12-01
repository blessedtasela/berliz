import { Component, EventEmitter, Input, Output } from '@angular/core';

/**
 * GN-117: shared pager for the admin tables (Users/Bookings/Payments/Payouts/Subscriptions),
 * all five of which used to fetch their ENTIRE table in one unpaginated request and render it
 * all at once. Deliberately generic (no entity-specific knowledge) so the same component works
 * for all five -- the host page owns the actual fetch and just feeds this its current page state.
 *
 * `page` is 0-indexed (matches the backend's Pageable convention) -- this component only ever
 * shows 1-indexed numbers to the user.
 */
@Component({
  selector: 'app-admin-pagination',
  templateUrl: './admin-pagination.component.html',
  standalone: false,
})
export class AdminPaginationComponent {
  @Input() page = 0;
  @Input() totalPages = 0;
  @Input() totalElements = 0;
  @Input() pageSize = 25;
  /** Disables the controls while a page fetch is in flight, so a double-click can't fire two requests. */
  @Input() loading = false;
  readonly pageSizeOptions = [25, 50, 100];

  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  get rangeStart(): number {
    return this.totalElements === 0 ? 0 : this.page * this.pageSize + 1;
  }

  get rangeEnd(): number {
    return Math.min((this.page + 1) * this.pageSize, this.totalElements);
  }

  get hasPrev(): boolean {
    return this.page > 0;
  }

  get hasNext(): boolean {
    return this.page + 1 < this.totalPages;
  }

  goToPrev(): void {
    if (this.hasPrev && !this.loading) this.pageChange.emit(this.page - 1);
  }

  goToNext(): void {
    if (this.hasNext && !this.loading) this.pageChange.emit(this.page + 1);
  }

  onPageSizeChange(event: any): void {
    if (this.loading) return;
    this.pageSizeChange.emit(Number(event.target.value));
  }
}
