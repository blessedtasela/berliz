export interface ApiResponse<T> {
  message: string;
  data: T;
  success: boolean;
  statusCode: number;
}

/** GN-117: one page of an admin table -- matches the backend's PagedResponse<T> exactly. `page` is
 *  0-indexed. Arrives as the `data` of an ApiResponse<PagedResponse<T>>, same as any other endpoint. */
export interface PagedResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

