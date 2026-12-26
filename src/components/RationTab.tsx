import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  formatQuantity,
  nutritionFor,
  sumNutrition,
  toGrams,
} from '../../shared/calc';
import type { InventoryItem, Product, Ration, RationItem } from '../../shared/types';
import { api } from '../api';
import {
  formatKcal,
  formatMacro,
  formatNumber,
  formatQtyInput,
  parseNumberInput,
  shortDate,
  timeLabel,
  unitShort,
} from '../format';
import { DatePicker } from './DatePicker';
import { Icon } from './Icon';
import { emptyProductFilter, filterProducts, ProductFilters, type ProductFilterValue } from './ProductFilters';
import type { ToastKind } from './Toast';

const GOAL_STORAGE_KEY = 'yafood:calorieGoal';
const EATEN_STORAGE_PREFIX = 'yafood:eaten:';
const EPSILON = 1e-6;

interface RationTabProps {
  products: Product[];
  date: string;
  onDateChange: (date: string) => void;
  notify: (text: string, kind?: ToastKind) => void;
  onOpenProducts: () => void;
  onOpenInventory: () => void;
}

interface RationRow {
  product: Product;
  available: number;
  inStock: boolean;
}

function readGoal(): string {
  try {
    const raw = localStorage.getItem(GOAL_STORAGE_KEY);
    if (raw && Number(raw.replace(',', '.')) > 0) return raw;
  } catch {
    // localStorage может быть недоступен — используем цель по умолчанию.
  }
  return '2000';
}

function readEaten(date: string): Record<number, boolean> {
  try {
    const raw = localStorage.getItem(EATEN_STORAGE_PREFIX + date);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<number, boolean> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      const id = Number(key);
      if (Number.isInteger(id) && value === true) result[id] = true;
    }
    return result;
  } catch {
    return {};
  }
}

function writeEaten(date: string, value: Record<number, boolean>): void {
  try {
    const compact: Record<number, boolean> = {};
    for (const [key, checked] of Object.entries(value)) {
      if (checked) compact[Number(key)] = true;
    }
    const keys = Object.keys(compact);
    if (keys.length === 0) {
      localStorage.removeItem(EATEN_STORAGE_PREFIX + date);
    } else {
      localStorage.setItem(EATEN_STORAGE_PREFIX + date, JSON.stringify(compact));
    }
  } catch {
    // Игнорируем недоступность localStorage.
  }
}

function amountOf(raw: string | undefined): number {
  if (!raw || !raw.trim()) return 0;
  const value = parseNumberInput(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function RationTab({
  products,
  date,
  onDateChange,
  notify,
  onOpenProducts,
  onOpenInventory,
}: RationTabProps) {
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [ration, setRation] = useState<Ration | null>(null);
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [eaten, setEaten] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [goalRaw, setGoalRaw] = useState(readGoal);
  const [filter, setFilter] = useState<ProductFilterValue>(emptyProductFilter);
  const [editingConfirmed, setEditingConfirmed] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setDirty(false);
    setEditingConfirmed(false);
    setEaten(readEaten(date));

    Promise.all([api.getInventory(date), api.getRation(date)])
      .then(([inventoryItems, rationValue]) => {
        if (cancelled) return;
        setInventory(inventoryItems);
        setRation(rationValue);
        const next: Record<number, string> = {};
        for (const item of rationValue?.items ?? []) {
          next[item.productId] = formatQtyInput(item.quantity);
        }
        setAmounts(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : 'Не удалось загрузить рацион');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date, notify, reloadKey]);

  const byId = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const isConfirmed = ration?.status === 'confirmed';
  const canEdit = !isConfirmed || editingConfirmed;
  const nextDate = addDays(date, 1);

  const allRows = useMemo<RationRow[]>(() => {
    const list: RationRow[] = [];
    const seen = new Set<number>();

    for (const item of inventory) {
      const product = byId.get(item.productId);
      if (!product) continue;
      list.push({ product, available: item.quantity, inStock: true });
      seen.add(product.id);
    }

    for (const item of ration?.items ?? []) {
      if (seen.has(item.productId)) continue;
      const product = byId.get(item.productId);
      if (!product) continue;
      list.push({ product, available: 0, inStock: false });
      seen.add(product.id);
    }

    return list
      .filter((row) => canEdit || amountOf(amounts[row.product.id]) > EPSILON)
      .sort((a, b) => a.product.name.localeCompare(b.product.name, 'ru'));
  }, [inventory, ration, byId, canEdit, amounts]);

  const rows = useMemo(
    () => filterProducts(allRows.map((row) => row.product), query, filter)
      .map((product) => allRows.find((row) => row.product.id === product.id)!),
    [allRows, query, filter],
  );

  const rowErrors = useMemo(() => {
    const errors = new Map<number, string>();
    if (!canEdit) return errors;

    for (const { product, available } of allRows) {
      const raw = amounts[product.id] ?? '';
      if (!raw.trim()) continue;
      const value = parseNumberInput(raw);
      if (!Number.isFinite(value)) {
        errors.set(product.id, 'Введите число');
      } else if (value < 0) {
        errors.set(product.id, 'Количество не может быть отрицательным');
      } else {
        const alreadyEaten = ration?.items.find((item) => item.productId === product.id)?.quantity ?? 0;
        const editableAvailable = isConfirmed ? available + alreadyEaten : available;
        if (value > editableAvailable + EPSILON) errors.set(product.id, `Доступно только ${formatQuantity(product, editableAvailable)}`);
      }
    }
    return errors;
  }, [allRows, amounts, canEdit, isConfirmed, ration]);

  const hasErrors = rowErrors.size > 0;

  const items = useMemo<RationItem[]>(
    () =>
      allRows.flatMap(({ product }) => {
        const quantity = amountOf(amounts[product.id]);
        return quantity > 0 ? [{ productId: product.id, quantity }] : [];
      }),
    [allRows, amounts],
  );

  const totals = useMemo(() => sumNutrition(items, byId), [items, byId]);

  const parsedGoal = parseNumberInput(goalRaw);
  const goal = Number.isFinite(parsedGoal) && parsedGoal > 0 ? parsedGoal : 0;
  const progress = goal > 0 ? Math.min(100, (totals.calories / goal) * 100) : 0;
  const overGoal = goal > 0 && totals.calories > goal + 0.5;
  const remainingCalories = Math.max(0, goal - totals.calories);

  const shareOfCalories = (grams: number, kcalPerGram: number): number => {
    if (totals.calories <= 0) return 0;
    return Math.round(((grams * kcalPerGram) / totals.calories) * 100);
  };

  const updateAmount = (productId: number, value: string) => {
    setAmounts((previous) => ({ ...previous, [productId]: value }));
    setDirty(true);
  };

  const toggleEaten = (productId: number) => {
    setEaten((previous) => {
      const next = { ...previous, [productId]: !previous[productId] };
      if (!next[productId]) delete next[productId];
      writeEaten(date, next);
      return next;
    });
  };

  const handleGoalChange = (value: string) => {
    setGoalRaw(value);
    const parsed = parseNumberInput(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      try {
        localStorage.setItem(GOAL_STORAGE_KEY, String(parsed));
      } catch {
        // Игнорируем недоступность localStorage.
      }
    }
  };

  const persistRation = useCallback(
    async (silent: boolean): Promise<Ration | null> => {
      try {
        const saved = await api.saveRation(date, items);
        setRation(saved);
        setDirty(false);
        if (!silent) {
          notify(
            saved.items.length > 0
              ? 'Черновик рациона сохранён'
              : 'Пустой черновик сохранён — добавьте продукты',
            saved.items.length > 0 ? 'success' : 'info',
          );
        }
        return saved;
      } catch (error) {
        notify(error instanceof Error ? error.message : 'Не удалось сохранить рацион', 'error');
        return null;
      }
    },
    [date, items, notify],
  );

  const handleSave = async () => {
    if (hasErrors) {
      notify('Исправьте количество: оно не должно превышать наличие в хранилище', 'error');
      return;
    }
    setSaving(true);
    try {
      await persistRation(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmedSave = async () => {
    if (!ration || hasErrors) return;
    setSaving(true);
    try {
      const saved = await api.updateConfirmedRation(ration.id, date, items);
      setRation(saved);
      setDirty(false);
      setEditingConfirmed(false);
      setInventory(await api.getInventory(date));
      notify('Изменения в зафиксированном рационе сохранены; остатки обновлены');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось изменить зафиксированный рацион', 'error');
    } finally { setSaving(false); }
  };

  const handleConfirm = async () => {
    if (hasErrors) {
      notify('Исправьте количество: оно не должно превышать наличие в хранилище', 'error');
      return;
    }
    if (items.length === 0) {
      notify('Добавьте хотя бы один продукт в рацион', 'error');
      return;
    }

    const confirmed = window.confirm(
      `Зафиксировать рацион на ${shortDate(date)}?\n\nСъеденное будет списано из хранилища, а остатки автоматически перенесутся на ${shortDate(nextDate)}.`,
    );
    if (!confirmed) return;

    setConfirming(true);
    try {
      let current = ration;
      if (!current || current.status !== 'draft' || dirty) {
        current = await persistRation(true);
        if (!current) return;
      }

      const result = await api.confirmRation(current.id);
      setRation(result.ration);
      setDirty(false);

      try {
        setInventory(await api.getInventory(date));
      } catch {
        // Рацион уже зафиксирован — ошибку обновления списка показывать не критично.
      }

      notify(
        `Рацион зафиксирован: продукты списаны, остатки перенесены на ${shortDate(result.nextDate)}`,
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось зафиксировать рацион', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const renderEmptyOrContent = () => {
    if (loading) {
      return (
        <div className="card state-card">
          <div className="state-spinner" aria-hidden="true" />
          <p>Загружаем хранилище и рацион на {shortDate(date)}…</p>
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="card state-card state-card--error">
          <div className="empty-icon empty-icon--error">
            <Icon name="alert" size={28} />
          </div>
          <h2>Не удалось загрузить данные</h2>
          <p>{loadError}</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReloadKey((key) => key + 1)}>
            Попробовать снова
          </button>
        </div>
      );
    }

    if (rows.length === 0 && !isConfirmed) {
      return (
        <div className="card empty-state">
          <div className="empty-icon">
            <Icon name="utensils" size={30} />
          </div>
          <h2>В хранилище на {shortDate(date)} пока пусто</h2>
          <p>
            Рацион собирается из продуктов в наличии. Сначала отметьте, что есть на этот день, —
            после этого можно будет посчитать КБЖУ и зафиксировать меню.
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenInventory}>
            <Icon name="archive" />
            Перейти в хранилище
          </button>
        </div>
      );
    }

    if (rows.length === 0 && isConfirmed) {
      return (
        <div className="card empty-state">
          <div className="empty-icon">
            <Icon name="utensils" size={30} />
          </div>
          <h2>В зафиксированном рационе нет съеденных продуктов</h2>
          <p>
            На {shortDate(date)} рацион зафиксирован, но все позиции были с нулевым количеством, поэтому
            показывать нечего.
          </p>
        </div>
      );
    }

    return (
      <div className="ration-layout">
        <div className="ration-main">
          <div className="card table-card">
            <div className="table-scroll">
              <table className="data-table ration-table">
                <thead>
                  <tr>
                    <th>Продукт</th>
                    <th>{isConfirmed && !editingConfirmed ? 'Съедено' : 'Порция в рационе'}</th>
                    <th>КБЖУ</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ product, available, inStock }) => {
                    const raw = amounts[product.id] ?? '';
                    const quantity = amountOf(raw);
                    const error = rowErrors.get(product.id) ?? null;
                    const nutrition = quantity > 0 ? nutritionFor(product, quantity) : null;
                    const unit = unitShort(product.unit, product.unitLabel);
                    const isEaten = eaten[product.id] === true;

                    return (
                      <tr
                        key={product.id}
                        className={[
                          quantity > 0 ? 'row-in-stock' : '',
                          isEaten ? 'row-eaten' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <td>
                          <div className="product-main">
                            <label className="eat-toggle" title="Отметить как съеденное">
                              <input
                                type="checkbox"
                                className="eat-checkbox"
                                checked={isEaten}
                                onChange={() => toggleEaten(product.id)}
                                aria-label={`Отметить продукт «${product.name}» как съеденный`}
                              />
                            </label>
                            <div className="product-main-text">
                              <div className="product-name">{product.name}</div>
                              <div className="product-desc">
                                {isConfirmed
                                  ? inStock && available > 0
                                    ? `Осталось в хранилище: ${formatQuantity(product, available)}`
                                    : 'В хранилище не осталось'
                                  : `В наличии: ${formatQuantity(product, available)}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="qty-field">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              max={isConfirmed ? undefined : available}
                              value={raw}
                              disabled={!canEdit}
                              onChange={(event) => updateAmount(product.id, event.target.value)}
                              placeholder="0"
                              className={error ? 'input-error' : undefined}
                              aria-label={`Количество продукта «${product.name}» в рационе`}
                            />
                            <span className="qty-unit">{unit}</span>
                          </div>
                          {error && <div className="field-error">{error}</div>}
                          {!error && product.unit === 'piece' && quantity > 0 && (
                            <div className="cell-note">
                              ≈ {formatNumber(toGrams(product, quantity), 0)} г
                            </div>
                          )}
                        </td>
                        <td>
                          {nutrition ? (
                            <>
                              <div className="kcal-line">
                                <span className="kcal-value">{formatKcal(nutrition.calories)}</span>
                                <span className="kcal-unit">ккал</span>
                              </div>
                              <div className="macro-line">
                                <span>Б {formatMacro(nutrition.protein)}</span>
                                <span>Ж {formatMacro(nutrition.fat)}</span>
                                <span>У {formatMacro(nutrition.carbs)}</span>
                              </div>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p className="ration-footnote">
            <Icon name="info" size={15} />
            КБЖУ считается по количеству в базовой мере продукта: граммы, миллилитры или штуки — с
            пересчётом через вес одной штуки.
          </p>
        </div>

        <aside className="ration-aside">
          <div className="card summary-card">
            <div className="summary-head">
              <h2>Итог за день</h2>
              <span className="summary-date">{shortDate(date)}</span>
            </div>

            <div className="calorie-block">
              <div className="calorie-main">
                <span className="calorie-number">{formatKcal(totals.calories)}</span>
                <span className="calorie-unit">ккал</span>
              </div>
              <label className="goal-field">
                <span>Цель, ккал</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="any"
                  value={goalRaw}
                  onChange={(event) => handleGoalChange(event.target.value)}
                  aria-label="Цель по калориям на день"
                />
              </label>
            </div>

            {goal > 0 ? (
              <>
                <div
                  className="progress-track"
                  role="progressbar"
                  aria-label="Прогресс по калориям"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(goal)}
                  aria-valuenow={Math.round(totals.calories)}
                >
                  <div
                    className={`progress-fill ${overGoal ? 'progress-fill--over' : ''}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className={`goal-status ${overGoal ? 'goal-status--over' : ''}`}>
                  {overGoal
                    ? `Выше цели на ${formatKcal(totals.calories - goal)} ккал`
                    : `До цели осталось ${formatKcal(remainingCalories)} ккал`}
                </div>
              </>
            ) : (
              <div className="goal-status goal-status--muted">Укажите цель по калориям</div>
            )}

            <div className="macro-cards">
              <div className="macro-card macro-card--protein">
                <span className="macro-card-label">Белки</span>
                <span className="macro-card-value">
                  {formatMacro(totals.protein)}
                  <small> г</small>
                </span>
                <span className="macro-card-share">
                  {shareOfCalories(totals.protein, 4)}% калорий
                </span>
              </div>
              <div className="macro-card macro-card--fat">
                <span className="macro-card-label">Жиры</span>
                <span className="macro-card-value">
                  {formatMacro(totals.fat)}
                  <small> г</small>
                </span>
                <span className="macro-card-share">{shareOfCalories(totals.fat, 9)}% калорий</span>
              </div>
              <div className="macro-card macro-card--carbs">
                <span className="macro-card-label">Углеводы</span>
                <span className="macro-card-value">
                  {formatMacro(totals.carbs)}
                  <small> г</small>
                </span>
                <span className="macro-card-share">{shareOfCalories(totals.carbs, 4)}% калорий</span>
              </div>
            </div>

            <div className="summary-extra">
              <div>
                <span>Продуктов в рационе</span>
                <strong>
                  {formatNumber(totals.grams, 0)} г / {items.length}{' '}
                  {items.length === 1 ? 'позиция' : items.length >= 2 && items.length <= 4 ? 'позиции' : 'позиций'}
                </strong>
              </div>
              <div>
                <span>Жидкость</span>
                <strong>{formatKcal(totals.liquid)} мл</strong>
              </div>
            </div>

            {isConfirmed && !editingConfirmed ? (
              <div className="confirmed-note">
                <Icon name="lock" size={16} />
                <span>
                  Рацион зафиксирован
                  {ration?.confirmedAt ? ` в ${timeLabel(ration.confirmedAt)}` : ''}. Изменения
                  недоступны.
                </span>
              </div>
            ) : isConfirmed ? (
              <div className="summary-actions">
                <span className="save-status save-status--dirty"><span className="status-dot" />Внесите нужные изменения и сохраните их</span>
                <button type="button" className="btn btn-primary btn-block" onClick={handleConfirmedSave} disabled={saving || hasErrors}>
                  <Icon name="save" size={17} />{saving ? 'Сохраняем…' : 'Сохранить изменения'}
                </button>
                <button type="button" className="btn btn-secondary btn-block" onClick={() => setReloadKey((key) => key + 1)} disabled={saving}>Отменить</button>
              </div>
            ) : (
              <div className="summary-actions">
                <div className="summary-status">
                  {dirty ? (
                    <span className="save-status save-status--dirty">
                      <span className="status-dot" />
                      Есть несохранённые изменения
                    </span>
                  ) : ration ? (
                    <span className="save-status">
                      <Icon name="check-circle" size={15} />
                      Черновик сохранён в {timeLabel(ration.updatedAt)}
                    </span>
                  ) : (
                    <span className="save-status save-status--muted">
                      <Icon name="info" size={15} />
                      Рацион ещё не сохранён
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  onClick={handleSave}
                  disabled={saving || confirming || hasErrors}
                >
                  <Icon name="save" size={17} />
                  {saving ? 'Сохраняем…' : 'Сохранить черновик'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={handleConfirm}
                  disabled={saving || confirming || hasErrors || items.length === 0}
                >
                  <Icon name="check-circle" size={17} />
                  {confirming ? 'Фиксируем…' : 'Зафиксировать рацион'}
                </button>
                <p className="summary-hint">
                  После фиксации съеденное спишется из хранилища на {shortDate(date)}, а остатки
                  автоматически перейдут на {shortDate(nextDate)}.
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    );
  };

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Рацион на день</h1>
          <p className="page-sub">
            Соберите меню из продуктов в наличии, следите за КБЖУ и зафиксируйте рацион, чтобы
            списать съеденное из хранилища.
          </p>
        </div>
      </div>

      <DatePicker date={date} onChange={onDateChange} />

      <div className="toolbar ration-filter-bar">
        <div className="search-box">
          <Icon name="search" size={18} />
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти продукт в рационе" aria-label="Поиск продуктов в рационе" />
          {query && <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Очистить поиск"><Icon name="close" size={15} /></button>}
        </div>
        <ProductFilters products={products} value={filter} onChange={setFilter} />
      </div>

      {products.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">
            <Icon name="utensils" size={30} />
          </div>
          <h2>Сначала добавьте продукты в базу</h2>
          <p>
            Рацион и хранилище строятся на базе продуктов. Добавьте хотя бы один продукт с КБЖУ —
            и можно будет составлять меню.
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenProducts}>
            <Icon name="plus" />
            Перейти в базу продуктов
          </button>
        </div>
      ) : (
        <>
          {isConfirmed && ration && !loading && !loadError && (
            <div className="confirm-banner">
              <span className="confirm-banner-icon">
                <Icon name="lock" size={20} />
              </span>
              <div className="confirm-banner-text">
                <strong>Рацион зафиксирован</strong>
                <p>
                  Съеденное списано из хранилища на {shortDate(date)}, остатки перенесены на{' '}
                  {shortDate(nextDate)}
                  {ration.confirmedAt ? ` · в ${timeLabel(ration.confirmedAt)}` : ''}.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onDateChange(nextDate)}
              >
                Открыть {shortDate(nextDate)}
                <Icon name="chevron-right" size={16} />
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setEditingConfirmed(true)}>
                <Icon name="edit" size={17} />Внести изменения
              </button>
            </div>
          )}


          {renderEmptyOrContent()}
        </>
      )}
    </section>
  );
}
