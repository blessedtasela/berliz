import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { ApiResponse, PagedResponse } from '../models/Api.interface';
import { Payout, PayoutScheduleStatus } from '../models/payout.model';

@Injectable({
  providedIn: 'root'
})
export class PayoutService {

  url = environment.api;

  constructor(private httpClient: HttpClient) { }

  /** The current authenticated trainer/center's own payout history. */
  getMyPayouts() {
    return this.httpClient.get<ApiResponse<Payout[]>>(this.url + "/payout/getMyPayouts");
  }

  /** Admin only — every payout across the marketplace. */
  getAllPayouts() {
    return this.httpClient.get<ApiResponse<Payout[]>>(this.url + "/payout/getAllPayouts");
  }

  /** GN-117: paginated/sorted counterpart for the admin table's default (no active search) view
   *  -- getAllPayouts() stays as the full-table fetch the search box falls back to while a query
   *  is active. `sort` is one of "date" (default), "status", "payoutAmount", "id", "lastUpdate",
   *  "provider"; `dir` ("asc"|"desc") optionally overrides that field's own default direction. */
  getPayoutsPaged(page: number, size: number, sort?: string, dir?: string) {
    let params = new HttpParams().set('page', page).set('size', size);
    if (sort) params = params.set('sort', sort);
    if (dir) params = params.set('dir', dir);
    return this.httpClient.get<ApiResponse<PagedResponse<Payout>>>(
      this.url + "/payout/getAllPayoutsPaged",
      { params }
    );
  }

  /** Paid sessions that haven't happened yet -- projected (status "UPCOMING"), not a real Payout row. */
  getMyUpcomingPaidEarnings() {
    return this.httpClient.get<ApiResponse<Payout[]>>(this.url + "/payout/getMyUpcomingPaidEarnings");
  }

  /** Admin triggers the real Stripe Connect transfer for a PENDING (or previously FAILED) payout.
   *  PY-22: `reason` is mandatory -- no payout moves without a reason note, logged server-side. */
  payOutViaStripe(id: number, reason: string) {
    return this.httpClient.put<ApiResponse<Payout>>(this.url + `/payout/pay/${id}`, { reason });
  }

  /** Admin only — PY-22: the weekly automatic payout job's schedule, last run, and result. */
  getPayoutScheduleStatus() {
    return this.httpClient.get<ApiResponse<PayoutScheduleStatus>>(this.url + "/payout/schedule-status");
  }

  /**
   * Admin only — PY-24: recomputes a not-yet-paid-out payout from the booking's real amountPaid.
   * PY-25: `reason` is logged server-side (actor/time/before/after); may be omitted.
   */
  recalculatePayout(bookingId: number, reason?: string) {
    return this.httpClient.put<ApiResponse<Payout>>(this.url + `/payout/recalculate/${bookingId}`, { reason });
  }
}
