/** Единица, в которой хранится количество продукта. */
export type MeasureUnit = 'gram' | 'ml' | 'piece';

/** Пищевая ценность указывается на 100 г (или 100 мл) продукта. */
export interface Product {
  id: number;
  name: string;
  description: string;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  /** Мл жидкости на 100 г продукта. */
  liquid: number;
  unit: MeasureUnit;
  /** Вес одной штуки в граммах. Используется только для unit === 'piece'. */
  unitWeight: number;
  /** Подпись штуки: «пачка», «шт», «ложка» и т.п. */
  unitLabel: string;
  /** Пользовательские метки для поиска и фильтрации. */
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;

export interface InventoryItem {
  productId: number;
  date: string;
  /** Количество в базовой единице продукта: г, мл или штуки. */
  quantity: number;
}

export interface RationItem {
  productId: number;
  /** Количество в базовой единице продукта: г, мл или штуки. */
  quantity: number;
}

export interface Ration {
  id: number;
  date: string;
  status: 'draft' | 'confirmed';
  items: RationItem[];
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Nutrition {
  grams: number;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  liquid: number;
}
