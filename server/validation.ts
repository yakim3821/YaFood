import { ApiError } from './errors';
import { isValidDateString } from '../shared/calc';
import type { MeasureUnit, ProductInput, RationItem } from '../shared/types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberField(
  source: Record<string, unknown>,
  key: string,
  fallback = 0,
  min = 0,
): number {
  const raw = source[key];
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(value) || value < min) {
    throw new ApiError(400, `Поле «${key}» должно быть числом не меньше ${min}`);
  }
  return value;
}

function stringField(
  source: Record<string, unknown>,
  key: string,
  fallback = '',
): string {
  const raw = source[key];
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw !== 'string') throw new ApiError(400, `Поле «${key}» должно быть строкой`);
  return raw.trim();
}

function idField(source: Record<string, unknown>, key: string): number {
  const value = numberField(source, key, NaN, 1);
  if (!Number.isInteger(value)) throw new ApiError(400, `Поле «${key}» должно быть целым числом`);
  return value;
}

function tagsField(source: Record<string, unknown>): string[] {
  const raw = source.tags;
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.some((tag) => typeof tag !== 'string')) {
    throw new ApiError(400, 'Поле «tags» должно быть массивом строк');
  }
  return [...new Set(raw.map((tag) => tag.trim()).filter(Boolean))];
}

export function parseDate(value: unknown): string {
  if (!isValidDateString(value)) {
    throw new ApiError(400, 'Ожидается дата в формате ГГГГ-ММ-ДД');
  }
  return value;
}

export function parseProductInput(body: unknown): ProductInput {
  if (!isRecord(body)) throw new ApiError(400, 'Ожидается объект продукта');

  const name = stringField(body, 'name');
  if (!name) throw new ApiError(400, 'Введите название продукта');

  const unitRaw = body.unit;
  const unit: MeasureUnit =
    unitRaw === 'ml' || unitRaw === 'piece' || unitRaw === 'gram' ? unitRaw : 'gram';

  return {
    name,
    description: stringField(body, 'description'),
    calories: numberField(body, 'calories'),
    protein: numberField(body, 'protein'),
    fat: numberField(body, 'fat'),
    carbs: numberField(body, 'carbs'),
    liquid: numberField(body, 'liquid'),
    unit,
    unitWeight: unit === 'piece' ? numberField(body, 'unitWeight', 100, 0.01) : 1,
    unitLabel: unit === 'piece' ? stringField(body, 'unitLabel', 'шт') : '',
    tags: tagsField(body),
  };
}

function parseItems(body: unknown): RationItem[] {
  if (!isRecord(body) || !Array.isArray(body.items)) {
    throw new ApiError(400, 'Ожидается массив items');
  }
  const seen = new Set<number>();
  return body.items.map((raw) => {
    if (!isRecord(raw)) throw new ApiError(400, 'Некорректная позиция');
    const productId = idField(raw, 'productId');
    if (seen.has(productId)) throw new ApiError(400, 'Продукт встречается дважды');
    seen.add(productId);
    const quantity = numberField(raw, 'quantity', 0, 0);
    return { productId, quantity };
  });
}

export function parseInventoryInput(body: unknown): { date: string; items: RationItem[] } {
  if (!isRecord(body)) throw new ApiError(400, 'Ожидается объект с датой и продуктами');
  return { date: parseDate(body.date), items: parseItems(body) };
}

export function parseRationInput(body: unknown): { date: string; items: RationItem[] } {
  return parseInventoryInput(body);
}

export function parseCopyInput(body: unknown): { from: string; to: string } {
  if (!isRecord(body)) throw new ApiError(400, 'Ожидается объект с датами');
  return { from: parseDate(body.from), to: parseDate(body.to) };
}
