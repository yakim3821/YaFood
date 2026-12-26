import { useEffect, useState, type FormEvent } from 'react';
import type { MeasureUnit, Product, ProductInput } from '../../shared/types';
import { api } from '../api';
import { formatQtyInput, parseNumberInput } from '../format';
import { Icon } from './Icon';

interface ProductFormDialogProps {
  product: Product | null;
  onClose: () => void;
  onSaved: (product: Product) => void;
}

function toField(value: number | undefined): string {
  return value === undefined ? '' : formatQtyInput(value);
}

function readNumber(value: string, label: string): number {
  if (!value.trim()) return 0;
  const parsed = parseNumberInput(value);
  if (!Number.isFinite(parsed)) throw new Error(`Поле «${label}» должно быть числом`);
  if (parsed < 0) throw new Error(`Поле «${label}» не может быть отрицательным`);
  return parsed;
}

export function ProductFormDialog({ product, onClose, onSaved }: ProductFormDialogProps) {
  const isEdit = product !== null;

  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [calories, setCalories] = useState(toField(product?.calories));
  const [protein, setProtein] = useState(toField(product?.protein));
  const [fat, setFat] = useState(toField(product?.fat));
  const [carbs, setCarbs] = useState(toField(product?.carbs));
  const [liquid, setLiquid] = useState(toField(product?.liquid));
  const [unit, setUnit] = useState<MeasureUnit>(product?.unit ?? 'gram');
  const [unitWeight, setUnitWeight] = useState(toField(product?.unitWeight ?? 100));
  const [unitLabel, setUnitLabel] = useState(product?.unitLabel ?? '');
  const [tags, setTags] = useState(product?.tags.join(', ') ?? '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, saving]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    try {
      if (!name.trim()) throw new Error('Введите название продукта');

      const weight = unit === 'piece' ? parseNumberInput(unitWeight) : 1;
      if (unit === 'piece' && (!Number.isFinite(weight) || weight <= 0)) {
        throw new Error('Укажите вес одной штуки в граммах (больше нуля)');
      }

      const input: ProductInput = {
        name: name.trim(),
        description: description.trim(),
        calories: readNumber(calories, 'Калорийность'),
        protein: readNumber(protein, 'Белки'),
        fat: readNumber(fat, 'Жиры'),
        carbs: readNumber(carbs, 'Углеводы'),
        liquid: readNumber(liquid, 'Жидкость'),
        unit,
        unitWeight: unit === 'piece' ? weight : 1,
        unitLabel: unit === 'piece' ? unitLabel.trim() || 'шт' : '',
        tags: [...new Set(tags.split(',').map((tag) => tag.trim()).filter(Boolean))],
      };

      setSaving(true);
      const saved = product
        ? await api.updateProduct(product.id, input)
        : await api.createProduct(input);
      onSaved(saved);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Не удалось сохранить продукт');
      setSaving(false);
    }
  };

  const basis = unit === 'ml' ? '100 мл' : '100 г';

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="product-dialog-title">
        <div className="modal-header">
          <div>
            <h2 id="product-dialog-title">{isEdit ? 'Редактировать продукт' : 'Новый продукт'}</h2>
            <p className="modal-sub">
              {isEdit
                ? 'Изменения сразу отразятся в хранилище и рационах.'
                : 'Заполните карточку продукта — он появится в базе и станет доступен в хранилище.'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost"
            onClick={onClose}
            disabled={saving}
            aria-label="Закрыть"
          >
            <Icon name="close" />
          </button>
        </div>

        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="product-name">Название *</label>
            <input
              id="product-name"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например, лапша быстрого приготовления"
              maxLength={120}
            />
          </div>

          <div className="field">
            <label htmlFor="product-description">Описание</label>
            <textarea
              id="product-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Бренд, вкус, особенности — необязательно"
              rows={2}
              maxLength={400}
            />
          </div>

          <div className="form-section">
            <div className="form-section-head">
              <h3>Пищевая ценность</h3>
              <span className="form-section-note">на {basis} продукта</span>
            </div>
            <div className="form-grid form-grid--nutrients">
              <div className="field">
                <label htmlFor="product-calories">Калорийность, ккал</label>
                <input
                  id="product-calories"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={calories}
                  onChange={(event) => setCalories(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label htmlFor="product-protein">Белки, г</label>
                <input
                  id="product-protein"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={protein}
                  onChange={(event) => setProtein(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label htmlFor="product-fat">Жиры, г</label>
                <input
                  id="product-fat"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={fat}
                  onChange={(event) => setFat(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label htmlFor="product-carbs">Углеводы, г</label>
                <input
                  id="product-carbs"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={carbs}
                  onChange={(event) => setCarbs(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="field">
                <label htmlFor="product-liquid">Жидкость, мл</label>
                <input
                  id="product-liquid"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={liquid}
                  onChange={(event) => setLiquid(event.target.value)}
                  placeholder="0"
                />
              </div>
            </div>
          </div>

          <div className="form-section">
            <div className="form-section-head">
              <h3>Учёт количества</h3>
              <span className="form-section-note">как продукт хранится в запасах</span>
            </div>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="product-unit">Мера измерения</label>
                <select
                  id="product-unit"
                  value={unit}
                  onChange={(event) => {
                    const next = event.target.value as MeasureUnit;
                    setUnit(next);
                    if (next === 'piece' && !unitWeight.trim()) setUnitWeight('100');
                  }}
                >
                  <option value="gram">Граммы (г)</option>
                  <option value="ml">Миллилитры (мл)</option>
                  <option value="piece">Штуки / упаковки</option>
                </select>
              </div>

              {unit === 'piece' && (
                <>
                  <div className="field">
                    <label htmlFor="product-unit-weight">Вес 1 штуки, г *</label>
                    <input
                      id="product-unit-weight"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0"
                      value={unitWeight}
                      onChange={(event) => setUnitWeight(event.target.value)}
                      placeholder="90"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="product-unit-label">Название единицы</label>
                    <input
                      id="product-unit-label"
                      value={unitLabel}
                      onChange={(event) => setUnitLabel(event.target.value)}
                      placeholder="пачка, банка, шт"
                      maxLength={24}
                    />
                  </div>
                </>
              )}
            </div>
            <p className="form-hint">
              {unit === 'gram' &&
                'Запасы указываются в граммах, КБЖУ пересчитывается из расчёта на 100 г.'}
              {unit === 'ml' &&
                'Запасы указываются в миллилитрах, КБЖУ пересчитывается из расчёта на 100 мл.'}
              {unit === 'piece' &&
                'Запасы указываются в штуках. Чтобы посчитать КБЖУ, укажите вес одной штуки — например, 90 г для пачки лапши.'}
            </p>
          </div>

          <div className="form-section">
            <div className="form-section-head">
              <h3>Теги</h3>
              <span className="form-section-note">для поиска и фильтрации</span>
            </div>
            <div className="field">
              <label htmlFor="product-tags">Теги через запятую</label>
              <input id="product-tags" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="завтрак, белок, перекус" />
            </div>
          </div>

          {error && (
            <div className="form-error" role="alert">
              <Icon name="alert" size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Отмена
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Сохраняем…' : isEdit ? 'Сохранить изменения' : 'Добавить продукт'}
            </button>
          </div>
      </form>
      </div>
    </div>
  );
}
