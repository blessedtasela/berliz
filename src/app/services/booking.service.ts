import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ApiResponse, PagedResponse } from '../models/Api.interface';
import { Booking, BookingPlan, BookingPlanPreview, BookingPlanRequest, MyClientSummary, NewMemberOffer, TrialStatus } from '../models/booking.model';
import { MyTrainerSummary } from '../models/progress-share.model';

@Injectable({
  providedIn: 'root'
})
export class BookingService {

  url = environment.api;

  constructor(private httpClient: HttpClient) { }

  createBooking(data: any) {
    return this.httpClient.post<ApiResponse<Booking>>(this.url + "/booking/add", data);
  }

  /** Whether the signed-in client still gets the new-member offer on a first trial, and the platform default trial price. */
  getNewMemberOffer() {
    return this.httpClient.get<ApiResponse<NewMemberOffer>>(this.url + "/booking/newMemberOffer");
  }

  /** BK-32: whether the signed-in client has already used their once-per-trainer trial with this trainer. */
  getMyTrialStatus(trainerId: number) {
    return this.httpClient.get<ApiResponse<TrialStatus>>(this.url + "/booking/myTrialStatus", { params: { trainerId } });
  }

  /** Client-facing: a time outside the provider's normal lead-time/availability rules. `data.notes` is required. */
  createUrgentBooking(data: any) {
    return this.httpClient.post<ApiResponse<Booking>>(this.url + "/booking/addUrgent", data);
  }

  /** Provider-only: moves a booking to a new time and confirms it in one step. */
  reschedule(id: number, data: any) {
    return this.httpClient.put<ApiResponse<Booking>>(this.url + `/booking/reschedule/${id}`, data, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    });
  }

  /** Provider-only: creates a new, already-confirmed booking directly for one of their clients. */
  createBookingForClient(data: any) {
    return this.httpClient.post<ApiResponse<Booking>>(this.url + "/booking/addForClient", data);
  }

  /** Provider-only: the distinct clients the current trainer/center has a booking relationship with. */
  getMyClients() {
    return this.httpClient.get<ApiResponse<MyClientSummary[]>>(this.url + "/booking/myClients");
  }

  // ── Monthly plans: several sessions booked in one go ─────────────────────

  /** Checks the plan against the provider's real availability and prices it; saves nothing. */
  previewPlan(data: BookingPlanRequest) {
    return this.httpClient.post<ApiResponse<BookingPlanPreview>>(this.url + "/booking/plan/preview", data);
  }

  /** Books every session at once (all or none); the provider then accepts or declines the whole plan. */
  createPlan(data: BookingPlanRequest) {
    return this.httpClient.post<ApiResponse<BookingPlan>>(this.url + "/booking/plan/add", data);
  }

  getMyPlans() {
    return this.httpClient.get<ApiResponse<BookingPlan[]>>(this.url + "/booking/plan/mine");
  }

  getProviderPlans() {
    return this.httpClient.get<ApiResponse<BookingPlan[]>>(this.url + "/booking/plan/provider");
  }

  /** Provider (or admin): accept or decline every session of the plan still waiting for a reply. */
  respondToPlan(id: number, action: 'confirm' | 'decline') {
    return this.httpClient.put<ApiResponse<BookingPlan>>(this.url + `/booking/plan/${id}/respond`, { action });
  }

  /** Client: cancels the plan's upcoming sessions, each under the normal cancellation and refund rules. */
  cancelPlan(id: number) {
    return this.httpClient.put<ApiResponse<BookingPlan>>(this.url + `/booking/plan/${id}/cancel`, null);
  }

  /** Provider: settle the travel zone of a gym the client typed in, before accepting the booking. */
  setTravelZone(id: number, travelZone: 'DOWNTOWN' | 'NEARBY' | 'FAR') {
    return this.httpClient.put<ApiResponse<Booking>>(this.url + `/booking/zone/${id}`, { travelZone });
  }

  getMyBookings() {
    return this.httpClient.get<ApiResponse<Booking[]>>(this.url + "/booking/getMyBookings");
  }

  getMyProviderBookings() {
    return this.httpClient.get<ApiResponse<Booking[]>>(this.url + "/booking/getMyProviderBookings");
  }

  getAllBookings() {
    return this.httpClient.get<ApiResponse<Booking[]>>(this.url + "/booking/get");
  }

  /** GN-117: paginated/sorted counterpart for the admin table's default (no active search) view
   *  -- getAllBookings() stays as the full-table fetch the search box falls back to while a query
   *  is active. `sort` is one of "date" (default), "client", "status", "id"; `dir` ("asc"|"desc")
   *  optionally overrides that field's own default direction. */
  getBookingsPaged(page: number, size: number, sort?: string, dir?: string): Observable<ApiResponse<PagedResponse<Booking>>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (sort) params = params.set('sort', sort);
    if (dir) params = params.set('dir', dir);
    return this.httpClient.get<ApiResponse<PagedResponse<Booking>>>(
      this.url + "/booking/getPaged",
      { params }
    );
  }

  updateStatus(id: number, status: string) {
    return this.httpClient.put<ApiResponse<Booking>>(this.url + `/booking/updateStatus/${id}`, { status }, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    });
  }

  cancelBooking(id: number) {
    return this.httpClient.put<ApiResponse<Booking>>(this.url + `/booking/cancel/${id}`, null, {
      headers: new HttpHeaders().set('Content-Type', 'application/json')
    });
  }

  /** Sends the client the "pay for your session" reminder right now (the booking's provider or an admin). */
  remindPayment(id: number) {
    return this.httpClient.post<ApiResponse<string>>(this.url + `/booking/remindPayment/${id}`, null);
  }

  /** Provider-only, and only once the booking is already cancelled -- clears it off their list entirely. */
  deleteBooking(id: number) {
    return this.httpClient.delete<ApiResponse<string>>(this.url + `/booking/${id}`);
  }

  /** BK-44: provider (or super admin) settles a confirmed, unpaid booking themselves -- the client already paid them directly. */
  settleBooking(id: number, data: { mode: 'DIRECT'; amount: number; channel: 'CASH' | 'E_TRANSFER' | 'OTHER'; note?: string }) {
    return this.httpClient.put<ApiResponse<Booking>>(this.url + `/booking/settle/${id}`, data);
  }

  getBooking(id: number) {
    return this.httpClient.get<ApiResponse<Booking>>(this.url + `/booking/getBooking/${id}`);
  }

  /** The distinct trainers/centers the current user has an active or past booking relationship with. */
  getMyTrainers() {
    return this.httpClient.get<ApiResponse<MyTrainerSummary[]>>(this.url + "/booking/myTrainers");
  }

}
