import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiResponse } from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.gatewayUrl;

  get<T>(path: string, params?: Record<string, string | number>): Observable<T> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        httpParams = httpParams.set(k, String(v));
      }
    }
    return this.http
      .get<ApiResponse<T>>(`${this.base}${path}`, { params: httpParams })
      .pipe(map((r) => r.data));
  }

  /** For services (map-service) that return the body directly instead of the { data } envelope. */
  getUnwrapped<T>(path: string, params?: Record<string, string | number>): Observable<T> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        httpParams = httpParams.set(k, String(v));
      }
    }
    return this.http
      .get<ApiResponse<T> | T>(`${this.base}${path}`, { params: httpParams })
      .pipe(map((r) => ((r as ApiResponse<T>)?.data ?? r) as T));
  }

  post<T>(path: string, body: unknown): Observable<T> {
    return this.http.post<ApiResponse<T>>(`${this.base}${path}`, body).pipe(map((r) => r.data));
  }

  postWithHeaders<T>(path: string, body: unknown, headers: Record<string, string>): Observable<T> {
    return this.http.post<ApiResponse<T>>(`${this.base}${path}`, body, { headers }).pipe(map((r) => r.data));
  }

  postUnwrapped<T>(path: string, body: unknown): Observable<T> {
    return this.http
      .post<ApiResponse<T> | T>(`${this.base}${path}`, body)
      .pipe(map((r) => ((r as ApiResponse<T>)?.data ?? r) as T));
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<ApiResponse<T>>(`${this.base}${path}`, body).pipe(map((r) => r.data));
  }

  postForm<T>(path: string, form: FormData): Observable<T> {
    return this.http.post<ApiResponse<T>>(`${this.base}${path}`, form).pipe(map((r) => r.data));
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<ApiResponse<T>>(`${this.base}${path}`).pipe(map((r) => r.data));
  }

  rawGet(path: string): Observable<Blob> {
    return this.http.get(`${this.base}${path}`, { responseType: 'blob' });
  }
}
