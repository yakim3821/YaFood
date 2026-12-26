import type {
  InventoryItem,
  Product,
  ProductInput,
  Ration,
  RationItem,
} from '../shared/types';

export class ApiRequestError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch {
    throw new ApiRequestError(0, 'Не удалось связаться с сервером. Проверьте, что он запущен.');
  }

  if (response.status === 204) return undefined as T;

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `Ошибка запроса (${response.status})`;
    throw new ApiRequestError(response.status, message);
  }
  return data as T;
}

export const api = {
  listProducts: () => request<Product[]>('/api/products'),

  createProduct: (input: ProductInput) =>
    request<Product>('/api/products', { method: 'POST', body: JSON.stringify(input) }),

  updateProduct: (id: number, input: ProductInput) =>
    request<Product>(`/api/products/${id}`, { method: 'PUT', body: JSON.stringify(input) }),

  deleteProduct: (id: number) =>
    request<void>(`/api/products/${id}`, { method: 'DELETE' }),

  getInventory: (date: string) =>
    request<InventoryItem[]>(`/api/inventory?date=${encodeURIComponent(date)}`),

  saveInventory: (date: string, items: RationItem[]) =>
    request<InventoryItem[]>('/api/inventory', {
      method: 'PUT',
      body: JSON.stringify({ date, items }),
    }),

  copyInventory: (from: string, to: string) =>
    request<InventoryItem[]>('/api/inventory/copy', {
      method: 'POST',
      body: JSON.stringify({ from, to }),
    }),

  getRation: (date: string) =>
    request<Ration | null>(`/api/rations?date=${encodeURIComponent(date)}`),

  saveRation: (date: string, items: RationItem[]) =>
    request<Ration>('/api/rations', {
      method: 'PUT',
      body: JSON.stringify({ date, items }),
    }),

  confirmRation: (id: number) =>
    request<{ ration: Ration; nextDate: string }>(`/api/rations/${id}/confirm`, {
      method: 'POST',
    }),

  updateConfirmedRation: (id: number, date: string, items: RationItem[]) =>
    request<Ration>(`/api/rations/${id}/confirmed`, {
      method: 'PUT',
      body: JSON.stringify({ items, date }),
    }),
};
