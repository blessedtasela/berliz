import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';
import { ApiResponse, PagedResponse } from '../models/Api.interface';
import { PlanSubscriptionResponse } from '../models/plan.model';
import { Subscriptions } from '../models/subscriptions.interface';
import { PackagePurchaseResponse } from '../models/provider-package.model';

@Injectable({
  providedIn: 'root'
})
export class SubscriptionService {
  url = environment.api;

  constructor(private httpClient: HttpClient) { }

  addSubscription(data: any) {
    return this.httpClient.post<{ message: string }>(this.url + "/subscription/add", data);
  }

  updateSubscription(data: any) {
    return this.httpClient.put<{ message: string }>(this.url + "/subscription/update", data, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    })
  }

  /** Admin: nudge the subscriber now (fix a failed payment, renew a lapsed plan, or a heads-up before renewal). */
  remind(id: number) {
    return this.httpClient.post(this.url + `/subscription/remind/${id}`, null, { responseType: 'text' });
  }

  updateStatus(id: number) {
    return this.httpClient.put<{ message: string }>(this.url + `/subscription/updateStatus/${id}`, null, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    });
  }

  getSubscription(id: number) {
    return this.httpClient.get<Subscriptions>(this.url + `/subscription/getSubscription/${id}`);
  }

  getAllSubscriptions() {
    return this.httpClient.get<Subscriptions[]>(this.url + "/subscription/get")
  }

  /** GN-117: paginated/sorted counterpart for the admin table's default (no active search) view
   *  -- getAllSubscriptions() stays as the full-table fetch the search box falls back to while a
   *  query is active. `sort` is one of "date" (default), "email", "id", "lastUpdate"; `dir`
   *  ("asc"|"desc") optionally overrides that field's own default direction. Mirrors
   *  getAllSubscriptions()'s own convention of a raw response body, not an ApiResponse envelope --
   *  the backend's getAllSubscriptionsPaged returns PagedResponse<...> directly too. */
  getSubscriptionsPaged(page: number, size: number, sort?: string, dir?: string) {
    let params = new HttpParams().set('page', page).set('size', size);
    if (sort) params = params.set('sort', sort);
    if (dir) params = params.set('dir', dir);
    return this.httpClient.get<PagedResponse<Subscriptions>>(
      this.url + "/subscription/getPaged",
      { params }
    );
  }

  getMySubscriptions() {
    return this.httpClient.get<Subscriptions[]>(this.url + "/subscription/getMySubscriptions")
  }

  getActiveSubscriptions() {
    return this.httpClient.get<Subscriptions[]>(this.url + "/subscription/getActiveSubscriptions")
  }

  deleteSubscription(id: number) {
    return this.httpClient.delete<{ message: string }>(this.url + `/subscription/delete/${id}`);
  }

  bulkAction(data: any) {
    return this.httpClient.put<{ message: string }>(this.url + "/subscription/bulkAction", data, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    })
  }

  renewSubscription(payload: { id: number; durationMonths: number }) {
    return this.httpClient.put<{ message: string }>(
      `${this.url}/subscription/renew`,
      payload,
      { headers: new HttpHeaders().set('Content-Type', 'application/json') }
    );
  }

  /** D11 — turn off auto-renew on the current user's active subscription (idempotent). */
  cancelMySubscription() {
    return this.httpClient.post<{ message: string }>(`${this.url}/subscription/cancel`, null);
  }

  /** D11 — undo a cancel while still within the paid period. */
  resumeMySubscription() {
    return this.httpClient.post<{ message: string }>(`${this.url}/subscription/resume`, null);
  }

  /** Self-service plan selection — creates a PENDING_PAYMENT Subscription for the
   *  current user against a plan-catalog tier. No payment gateway exists yet. */
  selectPlan(planId: number) {
    return this.httpClient.post<ApiResponse<PlanSubscriptionResponse>>(
      `${this.url}/subscription/selectPlan`,
      { planId },
      { headers: new HttpHeaders().set('Content-Type', 'application/json') }
    );
  }

  /** Buys a trainer's monthly plan (online / hybrid / personal for 1, 3, 6, 9 or 12 months). The server prices it; pay with a Stripe checkout afterwards. */
  purchaseTrainerPlan(trainerId: number, mode: string, months: number, twoPrograms: boolean) {
    return this.httpClient.post<ApiResponse<PackagePurchaseResponse>>(
      `${this.url}/subscription/purchaseTrainerPlan`,
      { trainerId, mode, months, twoPrograms },
      { headers: new HttpHeaders().set('Content-Type', 'application/json') }
    );
  }

  /** A client buying a trainer/center's ProviderPackage — creates a PENDING_PAYMENT
   *  Subscription tied to that package; follow up with StripeService.createCheckoutSession
   *  using the returned subscriptionId, same two-step flow as selectPlan. A payment code activates it with nothing to pay. */
  purchasePackage(packageId: number, paymentCode?: string) {
    return this.httpClient.post<ApiResponse<PackagePurchaseResponse>>(
      `${this.url}/subscription/purchasePackage`,
      paymentCode ? { packageId, paymentCode } : { packageId },
      { headers: new HttpHeaders().set('Content-Type', 'application/json') }
    );
  }
}

