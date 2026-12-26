import { useEffect, useMemo, useState } from 'react';
import { addDays, nutritionFor } from '../../shared/calc';
import type { Product } from '../../shared/types';
import { api } from '../api';
import {
  formatKcal,
  formatMacro,
  formatNumber,
  formatQtyInput,
  parseNumberInput,
  plural,
  shortDate,
  unitShort,
} from '../format';
import { DatePicker } from './DatePicker';
import { Icon } from './Icon';
import { emptyProductFilter, filterProducts, ProductFilters, type ProductFilterValue } from './ProductFilters';
import type { ToastKind } from './Toast';

interface InventoryTabProps {
  products: Product[];
  date: string;
  onDateChange: (date: string) => void;
  notify: (text: string, kind?: ToastKind) => void;
  onOpenProducts: () => void;
}

function isInvalidInput(raw: string): boolean {
  if (!raw.trim()) return false;
  const value = parseNumberInput(raw);
  return !Number.isFinite(value) || value < 0;
}

function quantityOf(raw: string | undefined): number {
  if (!raw || !raw.trim()) return 0;
  const value = parseNumberInput(raw);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function InventoryTab({
  products,
  date,
  onDateChange,
  notify,
  onOpenProducts,
}: InventoryTabProps) {
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProductFilterValue>(emptyProductFilter);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDirty(false);

    api
      .getInventory(date)
      .then((items) => {
        if (cancelled) return;
        const next: Record<number, string> = {};
        for (const item of items) next[item.productId] = formatQtyInput(item.quantity);
        setQuantities(next);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          notify(error instanceof Error ? error.message : 'Не удалось загрузить хранилище', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [date, notify]);

  const filtered = useMemo(() => {
    return filterProducts(products, query, filter);
  }, [products, query, filter]);

  const hasInvalid = useMemo(
    () => products.some((product) => isInvalidInput(quantities[product.id] ?? '')),
    [products, quantities],
  );

  const items = useMemo(
    () =>
      products.flatMap((product) => {
        const quantity = quantityOf(quantities[product.id]);
        return quantity > 0 ? [{ productId: product.id, quantity }] : [];
      }),
    [products, quantities],
  );

  const totals = useMemo(() => {
    let calories = 0;
    let protein = 0;
    let fat = 0;
    let carbs = 0;
    for (const product of products) {
      const quantity = quantityOf(quantities[product.id]);
      if (quantity <= 0) continue;
      const value = nutritionFor(product, quantity);
      calories += value.calories;
      protein += value.protein;
      fat += value.fat;
      carbs += value.carbs;
    }
    return { calories, protein, fat, carbs };
  }, [products, quantities]);

  const updateQuantity = (productId: number, value: string) => {
    setQuantities((previous) => ({ ...previous, [productId]: value }));
    setDirty(true);
  };

  const handleSave = async () => {
    if (hasInvalid) {
      notify('Проверьте количество: введите числа от 0 или оставьте поле пустым', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await api.saveInventory(date, items);
      const next: Record<number, string> = {};
      for (const item of saved) next[item.productId] = formatQtyInput(item.quantity);
      setQuantities(next);
      setDirty(false);
      notify(
        saved.length === 0
          ? 'Наличие сохранено: на этот день запасов нет'
          : `Наличие сохранено: ${saved.length} ${plural(saved.length, 'позиция', 'позиции', 'позиций')}`,
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось сохранить наличие', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyPrevious = async () => {
    if (dirty) {
      const confirmed = window.confirm(
        'Несохранённые изменения по наличию будут потеряны. Скопировать запасы с предыдущего дня?',
      );
      if (!confirmed) return;
    }
    setCopying(true);
    try {
      const copied = await api.copyInventory(addDays(date, -1), date);
      const next: Record<number, string> = {};
      for (const item of copied) next[item.productId] = formatQtyInput(item.quantity);
      setQuantities(next);
      setDirty(false);
      notify(
        copied.length === 0
          ? `На ${shortDate(addDays(date, -1))} запасов не было — копировать нечего`
          : `Запасы скопированы с ${shortDate(addDays(date, -1))}`,
        copied.length === 0 ? 'info' : 'success',
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось скопировать запасы', 'error');
    } finally {
      setCopying(false);
    }
  };

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>Хранилище</h1>
          <p className="page-sub">
            Отметьте, сколько продуктов есть в наличии на день. При фиксации рациона съеденное
            списывается, а остатки переносятся на следующий день.
          </p>
        </div>
      </div>

      <DatePicker date={date} onChange={onDateChange} />

      {products.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">
            <Icon name="archive" size={30} />
          </div>
          <h2>Сначала добавьте продукты в базу</h2>
          <p>
            Хранилище опирается на базу продуктов: укажите КБЖУ и меру измерения, чтобы вести
            остатки.
          </p>
          <button type="button" className="btn btn-primary" onClick={onOpenProducts}>
            <Icon name="plus" />
            Перейти в базу продуктов
          </button>
        </div>
      ) : loading ? (
        <div className="card state-card">
          <div className="state-spinner" aria-hidden="true" />
          <p>Загружаем наличие на {shortDate(date)}…</p>
        </div>
      ) : (
        <>
          <div className="inventory-bar">
            <div className="search-box">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Найти продукт в списке"
                aria-label="Поиск по списку продуктов"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Очистить поиск"
                >
                  <Icon name="close" size={15} />
                </button>
              )}
            </div>
            <ProductFilters products={products} value={filter} onChange={setFilter} />

            <div className="inventory-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCopyPrevious}
                disabled={copying || saving}
                title="Перенести список продуктов и количество с предыдущего дня"
              >
                <Icon name="copy" size={17} />
                {copying ? 'Копируем…' : 'С предыдущего дня'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSave}
                disabled={!dirty || saving || hasInvalid}
              >
                <Icon name="archive" size={17} />
                {saving ? 'Сохраняем…' : 'Сохранить наличие'}
              </button>
            </div>
          </div>

          <div className="save-status-row">
            {dirty ? (
              <span className="save-status save-status--dirty">
                <span className="status-dot" />
                Есть несохранённые изменения
              </span>
            ) : (
              <span className="save-status">
                <Icon name="check-circle" size={15} />
                Изменения сохранены
              </span>
            )}
            {hasInvalid && (
              <span className="save-status save-status--error">
                <Icon name="alert" size={15} />
                Количество должно быть числом не меньше 0
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="card empty-state empty-state--small">
              <div className="empty-icon">
                <Icon name="search" size={26} />
              </div>
              <h2>Ничего не найдено</h2>
              <p>В списке продуктов нет совпадений с запросом.</p>
              <button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setFilter(emptyProductFilter); }}>
                Сбросить поиск
              </button>
            </div>
          ) : (
            <div className="card table-card">
              <div className="table-scroll">
                <table className="data-table inventory-table">
                  <thead>
                    <tr>
                      <th>Продукт</th>
                      <th>В наличии на {shortDate(date)}</th>
                      <th>КБЖУ запаса</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((product) => {
                      const raw = quantities[product.id] ?? '';
                      const invalid = isInvalidInput(raw);
                      const quantity = quantityOf(raw);
                      const unit = unitShort(product.unit, product.unitLabel);
                      const nutrition = quantity > 0 ? nutritionFor(product, quantity) : null;

                      return (
                        <tr key={product.id} className={quantity > 0 ? 'row-in-stock' : undefined}>
                          <td>
                            <div className="product-name">
                              {product.name}
                              {quantity > 0 && <span className="stock-dot" title="Есть в наличии" />}
                            </div>
                            <div className="product-desc">
                              {product.unit === 'piece'
                                ? `1 ${product.unitLabel || 'шт'} = ${formatNumber(product.unitWeight, 1)} г`
                                : `${formatKcal(product.calories)} ккал на 100 ${product.unit === 'ml' ? 'мл' : 'г'}`}
                              {product.description ? ` · ${product.description}` : ''}
                            </div>
                          </td>
                          <td>
                            <div className="qty-field">
                              <input
                                type="number"
                                inputMode="decimal"
                                step="any"
                                min="0"
                                value={raw}
                                onChange={(event) => updateQuantity(product.id, event.target.value)}
                                placeholder="0"
                                className={invalid ? 'input-error' : undefined}
                                aria-label={`Количество продукта «${product.name}»`}
                              />
                              <span className="qty-unit">{unit}</span>
                            </div>
                            {product.unit === 'piece' && quantity > 0 && (
                              <div className="cell-note">
                                ≈ {formatNumber(nutrition?.grams ?? 0, 0)} г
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
                  {items.length > 0 && (
                    <tfoot>
                      <tr>
                        <td colSpan={2}>
                          <span className="total-label">Итого в наличии</span>
                        </td>
                        <td>
                          <div className="kcal-line">
                            <span className="kcal-value">{formatKcal(totals.calories)}</span>
                            <span className="kcal-unit">ккал</span>
                          </div>
                          <div className="macro-line">
                            <span>Б {formatMacro(totals.protein)}</span>
                            <span>Ж {formatMacro(totals.fat)}</span>
                            <span>У {formatMacro(totals.carbs)}</span>
                          </div>
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
