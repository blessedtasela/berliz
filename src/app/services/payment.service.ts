import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';
import { ApiResponse, PagedResponse } from '../models/Api.interface';
import { Payments } from '../models/payment.interface';

@Injectable({
  providedIn: 'root'
})
export class PaymentService {
  url = environment.api;

  constructor(private httpClient: HttpClient) { }

  addPayment(data: any): Observable<ApiResponse<Payments>> {
    return this.httpClient.post<ApiResponse<Payments>>(this.url + "/payment/add", data);
  }

  updatePayment(data: any): Observable<ApiResponse<Payments>> {
    return this.httpClient.put<ApiResponse<Payments>>(this.url + "/payment/update", data);
  }

  updateStatus(id: number): Observable<ApiResponse<Payments>> {
    return this.httpClient.put<ApiResponse<Payments>>(this.url + `/payment/updateStatus/${id}`, {});
  }

  getPayment(id: number): Observable<ApiResponse<Payments>> {
    return this.httpClient.get<ApiResponse<Payments>>(this.url + `/payment/getPayment/${id}`);
  }

  getAllPayments(): Observable<ApiResponse<Payments[]>> {
    return this.httpClient.get<ApiResponse<Payments[]>>(this.url + "/payment/get");
  }

  /** GN-117: paginated/sorted counterpart for the admin table's default (no active search) view
   *  -- getAllPayments() stays as the full-table fetch the search box falls back to while a query
   *  is active. `sort` is one of "date" (default), "email", "payer", "method", "id", "lastUpdate";
   *  `dir` ("asc"|"desc") optionally overrides that field's own default direction. */
  getPaymentsPaged(page: number, size: number, sort?: string, dir?: string): Observable<ApiResponse<PagedResponse<Payments>>> {
    let params = new HttpParams().set('page', page).set('size', size);
    if (sort) params = params.set('sort', sort);
    if (dir) params = params.set('dir', dir);
    return this.httpClient.get<ApiResponse<PagedResponse<Payments>>>(
      this.url + "/payment/getPaged",
      { params }
    );
  }

  getActivePayments(): Observable<ApiResponse<Payments[]>> {
    return this.httpClient.get<ApiResponse<Payments[]>>(this.url + "/payment/getActivePayments");
  }

  getMyPayments(): Observable<ApiResponse<Payments[]>> {
    return this.httpClient.get<ApiResponse<Payments[]>>(this.url + "/payment/getMyPayments");
  }

  deletePayment(id: number): Observable<ApiResponse<void>> {
    return this.httpClient.delete<ApiResponse<void>>(this.url + `/payment/delete/${id}`);
  }

}
