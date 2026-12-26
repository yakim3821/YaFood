import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../server/errors';
import { Store } from '../server/store';
import type { ProductInput } from '../shared/types';

const noodleInput: ProductInput = {
  name: 'Лапша',
  description: 'Быстрого приготовления',
  calories: 400,
  protein: 10,
  fat: 15,
  carbs: 60,
  liquid: 5,
  unit: 'piece',
  unitWeight: 90,
  unitLabel: 'пачка',
  tags: [],
};

const saltInput: ProductInput = {
  name: 'Соль',
  description: '',
  calories: 0,
  protein: 0,
  fat: 0,
  carbs: 0,
  liquid: 0,
  unit: 'gram',
  unitWeight: 1,
  unitLabel: '',
  tags: [],
};

function setup() {
  const store = new Store(':memory:');
  const noodles = store.createProduct(noodleInput);
  const salt = store.createProduct(saltInput);
  return { store, noodles, salt };
}

test('CRUD продуктов', () => {
  const { store, noodles } = setup();
  assert.equal(store.listProducts().length, 2);

  const updated = store.updateProduct(noodles.id, { ...noodleInput, name: 'Лапша куриная', calories: 420 });
  assert.equal(updated?.name, 'Лапша куриная');
  assert.equal(updated?.calories, 420);
  assert.equal(store.updateProduct(9999, noodleInput), null);
  assert.equal(store.deleteProduct(noodles.id), true);
  assert.equal(store.deleteProduct(noodles.id), false);
  assert.equal(store.listProducts().length, 1);
  store.close();
});

test('теги продукта сохраняются и обновляются', () => {
  const { store, noodles } = setup();
  const updated = store.updateProduct(noodles.id, { ...noodleInput, tags: ['быстро', 'ужин'] });
  assert.deepEqual(updated?.tags, ['быстро', 'ужин']);
  assert.deepEqual(store.getProduct(noodles.id)?.tags, ['быстро', 'ужин']);
  store.close();
});

test('хранилище: сохранение, замена и копирование', () => {
  const { store, noodles, salt } = setup();
  const date = '2026-12-17';

  store.saveInventory(date, [
    { productId: noodles.id, quantity: 5 },
    { productId: salt.id, quantity: 200 },
  ]);
  assert.deepEqual(
    store.listInventory(date).map((item) => [item.productId, item.quantity]),
    [
      [noodles.id, 5],
      [salt.id, 200],
    ],
  );

  // Сохранение заменяет набор продуктов за дату, нулевые остатки не хранятся.
  store.saveInventory(date, [{ productId: noodles.id, quantity: 3 }]);
  assert.deepEqual(
    store.listInventory(date).map((item) => [item.productId, item.quantity]),
    [[noodles.id, 3]],
  );

  // Копирование на следующий день.
  const copied = store.copyInventory(date, '2026-12-18');
  assert.deepEqual(copied.map((item) => [item.productId, item.quantity]), [[noodles.id, 3]]);
  assert.deepEqual(store.listInventory('2026-12-18').map((item) => item.quantity), [3]);

  // Исходный день не изменился.
  assert.deepEqual(store.listInventory(date).map((item) => item.quantity), [3]);
  store.close();
});

test('рацион: проверка остатков и сохранение черновика', () => {
  const { store, noodles, salt } = setup();
  const date = '2026-12-17';
  store.saveInventory(date, [
    { productId: noodles.id, quantity: 2 },
    { productId: salt.id, quantity: 50 },
  ]);

  assert.throws(
    () => store.saveRation(date, [{ productId: noodles.id, quantity: 3 }]),
    (error: unknown) => error instanceof ApiError && error.status === 409,
  );
  assert.throws(
    () => store.saveRation(date, [{ productId: 9999, quantity: 1 }]),
    (error: unknown) => error instanceof ApiError && error.status === 400,
  );

  const ration = store.saveRation(date, [
    { productId: noodles.id, quantity: 1 },
    { productId: salt.id, quantity: 5 },
  ]);
  assert.equal(ration.status, 'draft');
  assert.equal(ration.items.length, 2);
  assert.equal(store.listRation(date)?.id, ration.id);

  // Повторное сохранение обновляет черновик, а не создаёт новый.
  const updated = store.saveRation(date, [{ productId: noodles.id, quantity: 2 }]);
  assert.equal(updated.id, ration.id);
  assert.deepEqual(updated.items, [{ productId: noodles.id, quantity: 2 }]);
  store.close();
});

test('фиксация рациона списывает продукты и переносит остатки на завтра', () => {
  const { store, noodles, salt } = setup();
  const date = '2026-12-17';
  store.saveInventory(date, [
    { productId: noodles.id, quantity: 5 },
    { productId: salt.id, quantity: 200 },
  ]);
  const ration = store.saveRation(date, [
    { productId: noodles.id, quantity: 2 },
    { productId: salt.id, quantity: 50 },
  ]);

  const result = store.confirmRation(ration.id);
  assert.equal(result.ration.status, 'confirmed');
  assert.equal(result.nextDate, '2026-12-18');

  const today = Object.fromEntries(store.listInventory(date).map((i) => [i.productId, i.quantity]));
  const tomorrow = Object.fromEntries(
    store.listInventory(result.nextDate).map((i) => [i.productId, i.quantity]),
  );
  assert.deepEqual(today, { [noodles.id]: 3, [salt.id]: 150 });
  assert.deepEqual(tomorrow, { [noodles.id]: 3, [salt.id]: 150 });

  // Рацион нельзя изменить или зафиксировать повторно.
  assert.throws(
    () => store.saveRation(date, [{ productId: noodles.id, quantity: 1 }]),
    (error: unknown) => error instanceof ApiError && error.status === 409,
  );
  assert.throws(
    () => store.confirmRation(ration.id),
    (error: unknown) => error instanceof ApiError && error.status === 409,
  );
  store.close();
});

test('фиксация: нулевой остаток удаляется, чужие запасы на завтра не трогаются', () => {
  const { store, noodles, salt } = setup();
  const date = '2026-12-17';
  const next = '2026-12-18';
  store.saveInventory(date, [{ productId: noodles.id, quantity: 1 }]);
  // На завтра заранее есть лапша (2) и соль (100), которой сегодня нет.
  store.saveInventory(next, [
    { productId: noodles.id, quantity: 2 },
    { productId: salt.id, quantity: 100 },
  ]);
  const ration = store.saveRation(date, [{ productId: noodles.id, quantity: 1 }]);
  store.confirmRation(ration.id);

  assert.deepEqual(store.listInventory(date), []);
  // Лапша закончилась и исчезает из завтра, соль остаётся нетронутой.
  assert.deepEqual(store.listInventory(next), [
    { productId: salt.id, date: next, quantity: 100 },
  ]);
  store.close();
});

test('зафиксированный рацион можно изменить с корректировкой остатков', () => {
  const { store, noodles, salt } = setup();
  const date = '2026-12-17';
  const next = '2026-12-18';
  store.saveInventory(date, [{ productId: noodles.id, quantity: 5 }, { productId: salt.id, quantity: 10 }]);
  const ration = store.saveRation(date, [{ productId: noodles.id, quantity: 2 }]);
  store.confirmRation(ration.id);

  // Добавленная порция списывается, удалённая возвращается в остатки сегодняшнего и следующего дня.
  const updated = store.updateConfirmedRation(ration.id, [
    { productId: noodles.id, quantity: 3 },
    { productId: salt.id, quantity: 4 },
  ]);
  assert.deepEqual(updated.items, [{ productId: noodles.id, quantity: 3 }, { productId: salt.id, quantity: 4 }]);
  assert.deepEqual(Object.fromEntries(store.listInventory(date).map((item) => [item.productId, item.quantity])), {
    [noodles.id]: 2, [salt.id]: 6,
  });
  assert.deepEqual(Object.fromEntries(store.listInventory(next).map((item) => [item.productId, item.quantity])), {
    [noodles.id]: 2, [salt.id]: 6,
  });
  store.close();
});

test('фиксация без запасов на дате невозможна', () => {
  const { store, noodles } = setup();
  const date = '2026-12-17';
  store.saveInventory(date, [{ productId: noodles.id, quantity: 1 }]);
  const ration = store.saveRation(date, [{ productId: noodles.id, quantity: 1 }]);
  store.saveInventory(date, []);

  assert.throws(
    () => store.confirmRation(ration.id),
    (error: unknown) => error instanceof ApiError && error.status === 409,
  );
  // После ошибки транзакция откатилась, рацион остался черновиком.
  assert.equal(store.listRation(date)?.status, 'draft');
  store.close();
});
