import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, TimeoutError, catchError, map, tap, throwError, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import { ApiResponse } from './models';
import { ConnectivityService } from './connectivity.service';

/** No request may wait forever: a hang becomes a failed request the screen can show. */
const REQUEST_TIMEOUT_MS = 20000;
const UPLOAD_TIMEOUT_MS = 60000;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.gatewayUrl;
  private connectivity = inject(ConnectivityService);

  private bounded<T>(source: Observable<T>, timeoutMs = REQUEST_TIMEOUT_MS): Observable<T> {
    return source.pipe(
      timeout(timeoutMs),
      tap({ next: () => this.connectivity.recovered() }),
      catchError((err: unknown) => {
        if (err instanceof TimeoutError) {
          this.connectivity.failed();
          return throwError(
            () =>
              new HttpErrorResponse({
                status: 0,
                statusText: 'timeout',
                error: { code: 'REQUEST_TIMEOUT' },
              }),
          );
        }
        if (err instanceof HttpErrorResponse && err.status === 0) this.connectivity.failed();
        return throwError(() => err);
      }),
    );
  }

  get<T>(path: string, params?: Record<string, string | number>): Observable<T> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        httpParams = httpParams.set(k, String(v));
      }
    }
    return this.bounded(
      this.http.get<ApiResponse<T>>(`${this.base}${path}`, { params: httpParams }).pipe(map((r) => r.data)),
    );
  }

  /** For services (map-service) that return the body directly instead of the { data } envelope. */
  getUnwrapped<T>(path: string, params?: Record<string, string | number>): Observable<T> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        httpParams = httpParams.set(k, String(v));
      }
    }
    return this.bounded(
      this.http
        .get<ApiResponse<T> | T>(`${this.base}${path}`, { params: httpParams })
        .pipe(map((r) => ((r as ApiResponse<T>)?.data ?? r) as T)),
    );
  }

  post<T>(path: string, body: unknown): Observable<T> {
    return this.bounded(this.http.post<ApiResponse<T>>(`${this.base}${path}`, body).pipe(map((r) => r.data)));
  }

  postWithHeaders<T>(path: string, body: unknown, headers: Record<string, string>): Observable<T> {
    return this.bounded(
      this.http.post<ApiResponse<T>>(`${this.base}${path}`, body, { headers }).pipe(map((r) => r.data)),
    );
  }

  postUnwrapped<T>(path: string, body: unknown): Observable<T> {
    return this.bounded(
      this.http
        .post<ApiResponse<T> | T>(`${this.base}${path}`, body)
        .pipe(map((r) => ((r as ApiResponse<T>)?.data ?? r) as T)),
    );
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.bounded(this.http.put<ApiResponse<T>>(`${this.base}${path}`, body).pipe(map((r) => r.data)));
  }

  postForm<T>(path: string, form: FormData): Observable<T> {
    return this.bounded(
      this.http.post<ApiResponse<T>>(`${this.base}${path}`, form).pipe(map((r) => r.data)),
      UPLOAD_TIMEOUT_MS,
    );
  }

  delete<T>(path: string): Observable<T> {
    return this.bounded(this.http.delete<ApiResponse<T>>(`${this.base}${path}`).pipe(map((r) => r.data)));
  }

  rawGet(path: string): Observable<Blob> {
    return this.bounded(this.http.get(`${this.base}${path}`, { responseType: 'blob' }));
  }
}
