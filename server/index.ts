import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { ApiError } from './errors';
import { Store } from './store';
import {
  parseCopyInput,
  parseDate,
  parseInventoryInput,
  parseProductInput,
  parseRationInput,
} from './validation';

const store = new Store(process.env.DB_PATH || 'data/yafood.db');
const app = express();

app.use(express.json({ limit: '1mb' }));

const integerParam = (value: string, name: string): number => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new ApiError(400, `Некорректный ${name}`);
  return id;
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/products', (_req, res) => {
  res.json(store.listProducts());
});

app.post('/api/products', (req, res) => {
  res.status(201).json(store.createProduct(parseProductInput(req.body)));
});

app.put('/api/products/:id', (req, res) => {
  const product = store.updateProduct(integerParam(req.params.id, 'id продукта'), parseProductInput(req.body));
  if (!product) throw new ApiError(404, 'Продукт не найден');
  res.json(product);
});

app.delete('/api/products/:id', (req, res) => {
  if (!store.deleteProduct(integerParam(req.params.id, 'id продукта'))) {
    throw new ApiError(404, 'Продукт не найден');
  }
  res.status(204).end();
});

app.get('/api/inventory', (req, res) => {
  res.json(store.listInventory(parseDate(req.query.date)));
});

app.put('/api/inventory', (req, res) => {
  const { date, items } = parseInventoryInput(req.body);
  res.json(store.saveInventory(date, items));
});

app.post('/api/inventory/copy', (req, res) => {
  const { from, to } = parseCopyInput(req.body);
  res.json(store.copyInventory(from, to));
});

app.get('/api/rations', (req, res) => {
  res.json(store.listRation(parseDate(req.query.date)));
});

app.put('/api/rations', (req, res) => {
  const { date, items } = parseRationInput(req.body);
  res.json(store.saveRation(date, items));
});

app.post('/api/rations/:id/confirm', (req, res) => {
  res.json(store.confirmRation(integerParam(req.params.id, 'id рациона')));
});

app.put('/api/rations/:id/confirmed', (req, res) => {
  const { items } = parseRationInput(req.body);
  res.json(store.updateConfirmedRation(integerParam(req.params.id, 'id рациона'), items));
});

const distDir = fileURLToPath(new URL('../dist', import.meta.url));
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      res.sendFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)));
      return;
    }
    next();
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof ApiError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof SyntaxError && 'body' in error) {
    res.status(400).json({ error: 'Некорректный JSON' });
    return;
  }
  console.error(error);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`YaFood API: http://localhost:${port}`);
});
