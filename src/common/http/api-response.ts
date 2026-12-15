export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface PaginatedData<T> {
  items: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export function ok<T>(data: T, message?: string): ApiSuccessResponse<T> {
  return message !== undefined
    ? { success: true, data, message }
    : { success: true, data };
}

export function paginated<T>(
  items: T[],
  total: number,
  page: number,
  limit: number,
): ApiSuccessResponse<PaginatedData<T>> {
  return {
    success: true,
    data: {
      items,
      meta: {
        total,
        page,
        limit,
        totalPages: limit > 0 ? Math.ceil(total / limit) : 0,
      },
    },
  };
}
