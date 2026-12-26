import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addDays } from '../shared/calc';
import type {
  InventoryItem,
  Product,
  ProductInput,
  Ration,
  RationItem,
} from '../shared/types';
import { ApiError } from './errors';

type Row = Record<string, unknown>;

const EPSILON = 1e-6;
const timestamp = () => new Date().toISOString();

function mapProduct(row: Row): Product {
  return {
    id: Number(row.id),
    name: String(row.name),
    description: String(row.description),
    calories: Number(row.calories),
    protein: Number(row.protein),
    fat: Number(row.fat),
    carbs: Number(row.carbs),
    liquid: Number(row.liquid),
    unit: String(row.unit) as Product['unit'],
    unitWeight: Number(row.unit_weight),
    unitLabel: String(row.unit_label),
    tags: JSON.parse(String(row.tags ?? '[]')) as string[],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItem(row: Row): InventoryItem {
  return {
    productId: Number(row.product_id),
    date: String(row.date),
    quantity: Number(row.quantity),
  };
}

export class Store {
  private readonly db: DatabaseSync;

  constructor(filePath = 'data/yafood.db') {
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });
    this.db = new DatabaseSync(filePath);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        calories REAL NOT NULL DEFAULT 0,
        protein REAL NOT NULL DEFAULT 0,
        fat REAL NOT NULL DEFAULT 0,
        carbs REAL NOT NULL DEFAULT 0,
        liquid REAL NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'gram',
        unit_weight REAL NOT NULL DEFAULT 1,
        unit_label TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inventory (
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        quantity REAL NOT NULL DEFAULT 0,
        PRIMARY KEY (product_id, date)
      );

      CREATE TABLE IF NOT EXISTS rations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'draft',
        confirmed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ration_items (
        ration_id INTEGER NOT NULL REFERENCES rations(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        quantity REAL NOT NULL DEFAULT 0,
        PRIMARY KEY (ration_id, product_id)
      );

      CREATE INDEX IF NOT EXISTS idx_inventory_date ON inventory(date);
    `);
    // Миграция баз, созданных до появления тегов.
    const columns = this.db.prepare('PRAGMA table_info(products)').all() as Row[];
    if (!columns.some((column) => column.name === 'tags')) {
      this.db.exec("ALTER TABLE products ADD COLUMN tags TEXT NOT NULL DEFAULT '[]'");
    }
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private productRow(id: number): Row | undefined {
    return this.db.prepare('SELECT * FROM products WHERE id = ?').get(id) as Row | undefined;
  }

  private assertProductsExist(items: RationItem[]): void {
    for (const item of items) {
      if (!this.productRow(item.productId)) {
        throw new ApiError(400, `Продукт с id ${item.productId} не найден`);
      }
    }
  }

  private assertStock(date: string, items: RationItem[]): void {
    const stock = new Map(this.listInventory(date).map((item) => [item.productId, item.quantity]));
    for (const item of items) {
      const available = stock.get(item.productId) ?? 0;
      if (item.quantity > available + EPSILON) {
        const product = this.productRow(item.productId);
        throw new ApiError(
          409,
          `Недостаточно продукта «${product ? mapProduct(product).name : item.productId}» в хранилище на ${date}`,
        );
      }
    }
  }

  // ---------- Продукты ----------

  listProducts(): Product[] {
    const rows = this.db
      .prepare('SELECT * FROM products ORDER BY name COLLATE NOCASE, id')
      .all() as Row[];
    return rows.map(mapProduct);
  }

  getProduct(id: number): Product | null {
    const row = this.productRow(id);
    return row ? mapProduct(row) : null;
  }

  createProduct(input: ProductInput): Product {
    const now = timestamp();
    const result = this.db
      .prepare(`
        INSERT INTO products
          (name, description, calories, protein, fat, carbs, liquid, unit, unit_weight, unit_label, tags, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.name,
        input.description,
        input.calories,
        input.protein,
        input.fat,
        input.carbs,
        input.liquid,
        input.unit,
        input.unitWeight,
        input.unitLabel,
        JSON.stringify(input.tags),
        now,
        now,
      );
    return this.getProduct(Number(result.lastInsertRowid))!;
  }

  updateProduct(id: number, input: ProductInput): Product | null {
    const now = timestamp();
    const result = this.db
      .prepare(`
        UPDATE products SET
          name = ?, description = ?, calories = ?, protein = ?, fat = ?, carbs = ?,
          liquid = ?, unit = ?, unit_weight = ?, unit_label = ?, tags = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        input.name,
        input.description,
        input.calories,
        input.protein,
        input.fat,
        input.carbs,
        input.liquid,
        input.unit,
        input.unitWeight,
        input.unitLabel,
        JSON.stringify(input.tags),
        now,
        id,
      );
    return result.changes > 0 ? this.getProduct(id) : null;
  }

  deleteProduct(id: number): boolean {
    return this.db.prepare('DELETE FROM products WHERE id = ?').run(id).changes > 0;
  }

  // ---------- Хранилище ----------

  listInventory(date: string): InventoryItem[] {
    const rows = this.db
      .prepare(`
        SELECT i.product_id, i.date, i.quantity
        FROM inventory i
        JOIN products p ON p.id = i.product_id
        WHERE i.date = ? AND i.quantity > 0
        ORDER BY p.name COLLATE NOCASE, p.id
      `)
      .all(date) as Row[];
    return rows.map(mapItem);
  }

  saveInventory(date: string, items: RationItem[]): InventoryItem[] {
    return this.transaction(() => {
      this.assertProductsExist(items);
      this.db.prepare('DELETE FROM inventory WHERE date = ?').run(date);
      const insert = this.db.prepare(
        'INSERT INTO inventory (product_id, date, quantity) VALUES (?, ?, ?)',
      );
      for (const item of items) {
        if (item.quantity > EPSILON) insert.run(item.productId, date, item.quantity);
      }
      return this.listInventory(date);
    });
  }

  copyInventory(from: string, to: string): InventoryItem[] {
    if (from === to) return this.listInventory(to);
    return this.transaction(() => {
      const source = this.listInventory(from);
      const upsert = this.db.prepare(`
        INSERT INTO inventory (product_id, date, quantity) VALUES (?, ?, ?)
        ON CONFLICT(product_id, date) DO UPDATE SET quantity = excluded.quantity
      `);
      for (const item of source) upsert.run(item.productId, to, item.quantity);
      return this.listInventory(to);
    });
  }

  // ---------- Рацион ----------

  private rationItems(rationId: number): RationItem[] {
    const rows = this.db
      .prepare(`
        SELECT ri.product_id, ri.quantity
        FROM ration_items ri
        JOIN products p ON p.id = ri.product_id
        WHERE ri.ration_id = ?
        ORDER BY p.name COLLATE NOCASE, p.id
      `)
      .all(rationId) as Row[];
    return rows.map((row) => ({
      productId: Number(row.product_id),
      quantity: Number(row.quantity),
    }));
  }

  private rationFromRow(row: Row): Ration {
    const id = Number(row.id);
    return {
      id,
      date: String(row.date),
      status: String(row.status) as Ration['status'],
      items: this.rationItems(id),
      confirmedAt: row.confirmed_at === null || row.confirmed_at === undefined ? null : String(row.confirmed_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  private rationRow(id: number): Row | undefined {
    return this.db.prepare('SELECT * FROM rations WHERE id = ?').get(id) as Row | undefined;
  }

  listRation(date: string): Ration | null {
    const row = this.db.prepare('SELECT * FROM rations WHERE date = ?').get(date) as Row | undefined;
    return row ? this.rationFromRow(row) : null;
  }

  getRation(id: number): Ration | null {
    const row = this.rationRow(id);
    return row ? this.rationFromRow(row) : null;
  }

  saveRation(date: string, items: RationItem[]): Ration {
    return this.transaction(() => {
      const existing = this.listRation(date);
      if (existing?.status === 'confirmed') {
        throw new ApiError(409, 'Рацион уже зафиксирован и не может быть изменён');
      }
      this.assertProductsExist(items);
      this.assertStock(date, items);

      const now = timestamp();
      const rationId = existing?.id ?? Number(
        this.db
          .prepare('INSERT INTO rations (date, status, created_at, updated_at) VALUES (?, ?, ?, ?)')
          .run(date, 'draft', now, now).lastInsertRowid,
      );
      if (existing) {
        this.db.prepare('UPDATE rations SET updated_at = ? WHERE id = ?').run(now, rationId);
      }

      this.db.prepare('DELETE FROM ration_items WHERE ration_id = ?').run(rationId);
      const insert = this.db.prepare(
        'INSERT INTO ration_items (ration_id, product_id, quantity) VALUES (?, ?, ?)',
      );
      for (const item of items) {
        if (item.quantity > EPSILON) insert.run(rationId, item.productId, item.quantity);
      }
      return this.getRation(rationId)!;
    });
  }

  /**
   * Фиксирует рацион: вычитает съеденное из хранилища выбранной даты
   * и переносит остатки на следующий день.
   */
  confirmRation(id: number): { ration: Ration; nextDate: string } {
    return this.transaction(() => {
      const row = this.rationRow(id);
      if (!row) throw new ApiError(404, 'Рацион не найден');
      if (String(row.status) === 'confirmed') {
        throw new ApiError(409, 'Рацион уже зафиксирован');
      }

      const date = String(row.date);
      const items = this.rationItems(id);
      const before = this.listInventory(date);
      this.assertStock(date, items);

      const remaining = new Map(before.map((item) => [item.productId, item.quantity]));
      for (const item of items) {
        const left = (remaining.get(item.productId) ?? 0) - item.quantity;
        remaining.set(item.productId, left > EPSILON ? left : 0);
      }

      this.db.prepare('DELETE FROM inventory WHERE date = ?').run(date);
      const insert = this.db.prepare(
        'INSERT INTO inventory (product_id, date, quantity) VALUES (?, ?, ?)',
      );
      for (const [productId, quantity] of remaining) {
        if (quantity > EPSILON) insert.run(productId, date, quantity);
      }

      const nextDate = addDays(date, 1);
      const deleteNext = this.db.prepare(
        'DELETE FROM inventory WHERE product_id = ? AND date = ?',
      );
      const upsertNext = this.db.prepare(`
        INSERT INTO inventory (product_id, date, quantity) VALUES (?, ?, ?)
        ON CONFLICT(product_id, date) DO UPDATE SET quantity = excluded.quantity
      `);
      for (const item of before) {
        const quantity = remaining.get(item.productId) ?? 0;
        if (quantity > EPSILON) upsertNext.run(item.productId, nextDate, quantity);
        else deleteNext.run(item.productId, nextDate);
      }

      const now = timestamp();
      this.db
        .prepare(`UPDATE rations SET status = 'confirmed', confirmed_at = ?, updated_at = ? WHERE id = ?`)
        .run(now, now, id);

      return { ration: this.getRation(id)!, nextDate };
    });
  }

  /** Изменяет уже зафиксированный рацион и сразу корректирует остатки. */
  updateConfirmedRation(id: number, items: RationItem[]): Ration {
    return this.transaction(() => {
      const row = this.rationRow(id);
      if (!row) throw new ApiError(404, 'Рацион не найден');
      if (String(row.status) !== 'confirmed') {
        throw new ApiError(409, 'Можно изменять только зафиксированный рацион');
      }
      this.assertProductsExist(items);

      const date = String(row.date);
      const nextDate = addDays(date, 1);
      const previous = new Map(this.rationItems(id).map((item) => [item.productId, item.quantity]));
      const next = new Map(items.filter((item) => item.quantity > EPSILON).map((item) => [item.productId, item.quantity]));
      const currentStock = new Map(this.listInventory(date).map((item) => [item.productId, item.quantity]));

      for (const [productId, quantity] of next) {
        const added = quantity - (previous.get(productId) ?? 0);
        if (added > EPSILON && added > (currentStock.get(productId) ?? 0) + EPSILON) {
          const product = this.productRow(productId);
          throw new ApiError(409, `Недостаточно продукта «${product ? mapProduct(product).name : productId}» в хранилище на ${date}`);
        }
      }

      const allIds = new Set([...previous.keys(), ...next.keys()]);
      const upsertInventory = this.db.prepare(`
        INSERT INTO inventory (product_id, date, quantity) VALUES (?, ?, ?)
        ON CONFLICT(product_id, date) DO UPDATE SET quantity = excluded.quantity
      `);
      const deleteInventory = this.db.prepare('DELETE FROM inventory WHERE product_id = ? AND date = ?');
      for (const productId of allIds) {
        const delta = (next.get(productId) ?? 0) - (previous.get(productId) ?? 0);
        if (Math.abs(delta) <= EPSILON) continue;
        for (const inventoryDate of [date, nextDate]) {
          const existing = (this.db.prepare('SELECT quantity FROM inventory WHERE product_id = ? AND date = ?').get(productId, inventoryDate) as Row | undefined);
          const quantity = Number(existing?.quantity ?? 0) - delta;
          if (quantity > EPSILON) upsertInventory.run(productId, inventoryDate, quantity);
          else deleteInventory.run(productId, inventoryDate);
        }
      }

      this.db.prepare('DELETE FROM ration_items WHERE ration_id = ?').run(id);
      const insert = this.db.prepare('INSERT INTO ration_items (ration_id, product_id, quantity) VALUES (?, ?, ?)');
      for (const item of items) if (item.quantity > EPSILON) insert.run(id, item.productId, item.quantity);
      this.db.prepare('UPDATE rations SET updated_at = ? WHERE id = ?').run(timestamp(), id);
      return this.getRation(id)!;
    });
  }
}
