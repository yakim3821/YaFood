import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDays,
  formatQuantity,
  fromGrams,
  isValidDateString,
  nutritionFor,
  sumNutrition,
  toGrams,
} from '../shared/calc';
import type { Product } from '../shared/types';

const baseProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 1,
  name: 'Лапша',
  description: '',
  calories: 400,
  protein: 10,
  fat: 15,
  carbs: 60,
  liquid: 5,
  unit: 'piece',
  unitWeight: 90,
  unitLabel: 'пачка',
  tags: [],
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

test('пересчёт штук в граммы и обратно', () => {
  const product = baseProduct();
  assert.equal(toGrams(product, 2), 180);
  assert.equal(fromGrams(product, 180), 2);
});

test('граммы и миллилитры считаются 1:1', () => {
  assert.equal(toGrams(baseProduct({ unit: 'gram', unitWeight: 1 }), 250), 250);
  assert.equal(toGrams(baseProduct({ unit: 'ml', unitWeight: 1 }), 250), 250);
});

test('КБЖУ и жидкость считаются на количество', () => {
  const result = nutritionFor(baseProduct(), 2);
  assert.equal(result.grams, 180);
  assert.ok(Math.abs(result.calories - 720) < 1e-9);
  assert.ok(Math.abs(result.protein - 18) < 1e-9);
  assert.ok(Math.abs(result.fat - 27) < 1e-9);
  assert.ok(Math.abs(result.carbs - 108) < 1e-9);
  assert.ok(Math.abs(result.liquid - 9) < 1e-9);
});

test('сумма рациона складывает все продукты', () => {
  const noodles = baseProduct();
  const milk = baseProduct({
    id: 2,
    name: 'Молоко',
    calories: 60,
    protein: 3,
    fat: 3,
    carbs: 5,
    liquid: 88,
    unit: 'ml',
    unitWeight: 1,
    unitLabel: '',
  });
  const total = sumNutrition(
    [
      { productId: 1, quantity: 1 },
      { productId: 2, quantity: 200 },
    ],
    [noodles, milk],
  );
  assert.equal(total.grams, 290);
  assert.ok(Math.abs(total.calories - (360 + 120)) < 1e-9);
  assert.ok(Math.abs(total.protein - (9 + 6)) < 1e-9);
  assert.ok(Math.abs(total.fat - (13.5 + 6)) < 1e-9);
  assert.ok(Math.abs(total.carbs - (54 + 10)) < 1e-9);
  assert.ok(Math.abs(total.liquid - (4.5 + 176)) < 1e-9);
});

test('неизвестные продукты в сумме игнорируются', () => {
  const total = sumNutrition([{ productId: 99, quantity: 5 }], new Map());
  assert.equal(total.calories, 0);
});

test('подпись количества и склонение единиц', () => {
  const noodles = baseProduct();
  assert.equal(formatQuantity(noodles, 1), '1 пачка');
  assert.equal(formatQuantity(noodles, 2), '2 пачки');
  assert.equal(formatQuantity(noodles, 5), '5 пачек');
  assert.equal(formatQuantity(noodles, 1.5), '1.5 пачки');
  assert.equal(formatQuantity(baseProduct({ unit: 'gram' }), 150), '150 г');
  assert.equal(formatQuantity(baseProduct({ unit: 'ml' }), 250), '250 мл');
  assert.equal(formatQuantity(baseProduct({ unitLabel: '' }), 1.5), '1.5 шт');
  assert.equal(formatQuantity(baseProduct({ unitLabel: 'банка' }), 3), '3 банки');
  assert.equal(formatQuantity(baseProduct({ unitLabel: 'канистра' }), 3), '3 канистра');
});

test('даты и сдвиг на дни', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(isValidDateString('2026-12-17'), true);
  assert.equal(isValidDateString('2026-02-30'), false);
  assert.equal(isValidDateString('17.12.2026'), false);
});
