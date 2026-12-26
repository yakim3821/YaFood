import { addDays, toDateString } from '../shared/calc';

/** Парсинг числа из поля ввода: пустая строка и мусор → NaN. */
export function parseNumberInput(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function formatKcal(value: number): string {
  return formatNumber(value, 0);
}

export function formatMacro(value: number): string {
  return formatNumber(value, 1);
}

export function formatQtyInput(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '';
  return String(Math.round(value * 1000) / 1000);
}

/** Склонение существительного по числу: plural(2, 'позиция', 'позиции', 'позиций'). */
export function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Название единицы для количества в базовой мере продукта. */
export function unitShort(unit: 'gram' | 'ml' | 'piece', unitLabel: string): string {
  if (unit === 'gram') return 'г';
  if (unit === 'ml') return 'мл';
  return unitLabel || 'шт';
}

/** Человекочитаемая дата: «Сегодня · чт, 17 декабря». */
export function humanDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(year, month - 1, day);
  const text = value.toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
  });
  const today = toDateString(new Date());
  if (date === today) return `Сегодня · ${text}`;
  if (date === addDays(today, 1)) return `Завтра · ${text}`;
  if (date === addDays(today, -1)) return `Вчера · ${text}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Короткая дата: «17 декабря». */
export function shortDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
  });
}

/** Время из ISO-строки: «14:32». */
export function timeLabel(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}
