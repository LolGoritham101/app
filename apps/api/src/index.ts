import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { config } from './config';
import { router } from './routes';
import { attachBot, startReminderScheduler } from './bot';

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors({ origin: config.webappUrl, methods: ['GET', 'POST'], allowedHeaders: ['Content-Type', 'Authorization'] }));
app.use(express.json({ limit: '16kb' }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
app.get('/health', (_req, res) => res.json({ ok: true }));

async function start(): Promise<void> {
  const botEnabled = process.env.HTOWO_DISABLE_BOT !== 'true';
  if (botEnabled) await attachBot(app);
  app.use(router);
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Request failed', error);
    res.status(500).json({ error: 'internal_server_error' });
  });
  app.listen(config.port, () => {
    console.log(`HTOWO API listening on ${config.port}`);
    if (botEnabled) startReminderScheduler();
  });
}

start().catch((error) => {
  console.error('Could not start HTOWO API and bot', error);
  process.exit(1);
});
