import { useMemo, useState } from 'react';
import type { Product } from '../../shared/types';
import { api } from '../api';
import { formatKcal, formatMacro, formatNumber } from '../format';
import { Icon } from './Icon';
import { ProductFormDialog } from './ProductFormDialog';
import { emptyProductFilter, filterProducts, ProductFilters, type ProductFilterValue } from './ProductFilters';
import type { ToastKind } from './Toast';

interface ProductsTabProps {
  products: Product[];
  loading: boolean;
  reload: () => Promise<void>;
  notify: (text: string, kind?: ToastKind) => void;
}

type DialogState = { mode: 'create' } | { mode: 'edit'; product: Product } | null;

export function ProductsTab({ products, loading, reload, notify }: ProductsTabProps) {
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<ProductFilterValue>(emptyProductFilter);

  const filtered = useMemo(() => {
    return filterProducts(products, query, filter);
  }, [products, query, filter]);

  const handleSaved = async (saved: Product) => {
    const wasEdit = dialog?.mode === 'edit';
    setDialog(null);
    await reload();
    notify(wasEdit ? 'Продукт обновлён' : `Продукт «${saved.name}» добавлен`);
  };

  const handleDelete = async (product: Product) => {
    const confirmed = window.confirm(
      `Удалить продукт «${product.name}»?\n\nОн также исчезнет из хранилища и рационов.`,
    );
    if (!confirmed) return;

    setDeletingId(product.id);
    try {
      await api.deleteProduct(product.id);
      await reload();
      notify(`Продукт «${product.name}» удалён`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Не удалось удалить продукт', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section className="page">
      <div className="page-head">
        <div>
          <h1>База продуктов</h1>
          <p className="page-sub">
            Храните здесь всё, что едим: КБЖУ, жидкость и удобную меру учёта — граммы, миллилитры
            или штуки.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setDialog({ mode: 'create' })}
        >
          <Icon name="plus" />
          Добавить продукт
        </button>
      </div>

      {loading ? (
        <div className="card state-card">
          <div className="state-spinner" aria-hidden="true" />
          <p>Загружаем продукты…</p>
        </div>
      ) : products.length === 0 ? (
        <div className="card empty-state">
          <div className="empty-icon">
            <Icon name="package" size={30} />
          </div>
          <h2>База продуктов пока пуста</h2>
          <p>
            Добавьте первый продукт: укажите КБЖУ на 100 г, количество жидкости и единицу
            измерения. После этого его можно будет занести в хранилище и включить в рацион.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setDialog({ mode: 'create' })}
          >
            <Icon name="plus" />
            Добавить первый продукт
          </button>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Icon name="search" size={18} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Поиск по названию или описанию"
                aria-label="Поиск продуктов"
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
            <span className="toolbar-count">
              {query.trim() ? `Найдено: ${filtered.length} из ${products.length}` : `Всего продуктов: ${products.length}`}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="card empty-state empty-state--small">
              <div className="empty-icon">
                <Icon name="search" size={26} />
              </div>
              <h2>Ничего не найдено</h2>
              <p>Попробуйте изменить запрос или очистите поиск.</p>
              <button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setFilter(emptyProductFilter); }}>
                Сбросить поиск
              </button>
            </div>
          ) : (
            <div className="card table-card">
              <div className="table-scroll">
                <table className="data-table product-table">
                  <thead>
                    <tr>
                      <th>Продукт</th>
                      <th>Пищевая ценность</th>
                      <th>Жидкость</th>
                      <th>Учёт</th>
                      <th>
                        <span className="sr-only">Действия</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <div className="product-name">{product.name}</div>
                          {product.description && (
                            <div className="product-desc">{product.description}</div>
                          )}
                          {product.tags.length > 0 && <div className="tag-list">{product.tags.map((tag) => <span className="tag" key={tag}>{tag}</span>)}</div>}
                        </td>
                        <td>
                          <div className="kcal-line">
                            <span className="kcal-value">{formatKcal(product.calories)}</span>
                            <span className="kcal-unit">ккал</span>
                            <span className="basis-note">
                              на 100 {product.unit === 'ml' ? 'мл' : 'г'}
                            </span>
                          </div>
                          <div className="macro-line">
                            <span>Б {formatMacro(product.protein)}</span>
                            <span>Ж {formatMacro(product.fat)}</span>
                            <span>У {formatMacro(product.carbs)}</span>
                          </div>
                        </td>
                        <td>
                          <span className="plain-value">{formatMacro(product.liquid)} мл</span>
                        </td>
                        <td>
                          {product.unit === 'piece' ? (
                            <>
                              <span className="badge badge-green">
                                1 {product.unitLabel || 'шт'} = {formatNumber(product.unitWeight, 1)} г
                              </span>
                              <div className="cell-note">запасы в штуках</div>
                            </>
                          ) : (
                            <>
                              <span className="badge badge-neutral">
                                {product.unit === 'ml' ? 'миллилитры' : 'граммы'}
                              </span>
                              <div className="cell-note">
                                {product.unit === 'ml' ? 'учёт в мл' : 'учёт в граммах'}
                              </div>
                            </>
                          )}
                        </td>
                        <td className="cell-actions">
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost"
                            onClick={() => setDialog({ mode: 'edit', product })}
                            aria-label={`Редактировать «${product.name}»`}
                            title="Редактировать"
                          >
                            <Icon name="edit" size={17} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-icon btn-ghost btn-danger-ghost"
                            onClick={() => handleDelete(product)}
                            disabled={deletingId === product.id}
                            aria-label={`Удалить «${product.name}»`}
                            title="Удалить"
                          >
                            <Icon name="trash" size={17} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {dialog && (
        <ProductFormDialog
          product={dialog.mode === 'edit' ? dialog.product : null}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}
