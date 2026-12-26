import type { Nutrition, Product, RationItem } from './types';

const EMPTY_NUTRITION: Nutrition = {
  grams: 0,
  calories: 0,
  protein: 0,
  fat: 0,
  carbs: 0,
  liquid: 0,
};

/** Перевод количества в граммы: 1 мл условно приравнивается к 1 г. */
export function toGrams(product: Product, quantity: number): number {
  const perUnit = product.unit === 'piece' ? product.unitWeight : 1;
  return quantity * perUnit;
}

/** Перевод граммов обратно в базовую единицу продукта. */
export function fromGrams(product: Product, grams: number): number {
  const perUnit = product.unit === 'piece' ? product.unitWeight : 1;
  return perUnit > 0 ? grams / perUnit : 0;
}

/** КБЖУ и жидкость для указанного количества продукта. */
export function nutritionFor(product: Product, quantity: number): Nutrition {
  const grams = toGrams(product, quantity);
  const factor = grams / 100;
  return {
    grams,
    calories: product.calories * factor,
    protein: product.protein * factor,
    fat: product.fat * factor,
    carbs: product.carbs * factor,
    liquid: product.liquid * factor,
  };
}

/** Суммарные показатели рациона. */
export function sumNutrition(
  items: RationItem[],
  products: Map<number, Product> | Product[],
): Nutrition {
  const byId =
    products instanceof Map
      ? products
      : new Map(products.map((product) => [product.id, product]));

  return items.reduce<Nutrition>((total, item) => {
    const product = byId.get(item.productId);
    if (!product) return total;
    const value = nutritionFor(product, item.quantity);
    return {
      grams: total.grams + value.grams,
      calories: total.calories + value.calories,
      protein: total.protein + value.protein,
      fat: total.fat + value.fat,
      carbs: total.carbs + value.carbs,
      liquid: total.liquid + value.liquid,
    };
  }, { ...EMPTY_NUTRITION });
}

const UNIT_FORMS: Record<string, [string, string, string]> = {
  шт: ['шт', 'шт', 'шт'],
  штука: ['штука', 'штуки', 'штук'],
  пачка: ['пачка', 'пачки', 'пачек'],
  упаковка: ['упаковка', 'упаковки', 'упаковок'],
  банка: ['банка', 'банки', 'банок'],
  бутылка: ['бутылка', 'бутылки', 'бутылок'],
  коробка: ['коробка', 'коробки', 'коробок'],
  пакет: ['пакет', 'пакета', 'пакетов'],
  ложка: ['ложка', 'ложки', 'ложек'],
  стакан: ['стакан', 'стакана', 'стаканов'],
  порция: ['порция', 'порции', 'порций'],
  кусок: ['кусок', 'куска', 'кусков'],
  ломтик: ['ломтик', 'ломтика', 'ломтиков'],
  яйцо: ['яйцо', 'яйца', 'яиц'],
};

/** Склонение подписи единицы: пачка → 2 пачки, 5 пачек. */
export function pluralizeUnit(label: string, count: number): string {
  const forms = UNIT_FORMS[label.trim().toLowerCase()];
  if (!forms) return label;
  if (!Number.isInteger(count)) return forms[1];
  const mod10 = Math.abs(count) % 10;
  const mod100 = Math.abs(count) % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

/** Подпись количества в единицах продукта: «5 пачек», «200 г», «1,5 шт». */
export function formatQuantity(product: Product, quantity: number): string {
  const value = Number.isInteger(quantity) ? quantity : Number(quantity.toFixed(2));
  const unit =
    product.unit === 'gram'
      ? 'г'
      : product.unit === 'ml'
        ? 'мл'
        : pluralizeUnit(product.unitLabel || 'шт', quantity);
  return `${value} ${unit}`;
}

/** Дата в формате YYYY-MM-DD по локальному времени. */
export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Сдвиг даты на указанное число дней. */
export function addDays(dateString: string, days: number): string {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}
