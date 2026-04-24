import { Router, Request, Response, NextFunction } from 'express';
import { cache } from '../config/redis.js';
import { env } from '../config/env.js';

const router = Router();

const CACHE_KEY = 'alerts:latest';
const CACHE_TTL = 1800; // 30 minutes

const FTC_RSS_URL = 'https://www.consumer.ftc.gov/scam-alerts.rss';
const CURRENTS_API_URL = 'https://api.currentsapi.services/v1/search';
const CURRENTS_KEYWORDS = 'scam OR phishing OR fraud OR "identity theft" OR "elder scam"';

interface Alert {
  id: string;
  title: string;
  summary: string;
  source: 'FTC' | 'News';
  sourceUrl: string;
  publishedAt: string;
  imageUrl?: string;
}

async function fetchFtcAlerts(): Promise<Alert[]> {
  try {
    // Dynamic import since rss-parser is ESM-compatible
    const RssParser = (await import('rss-parser')).default;
    const parser = new RssParser({ timeout: 10000 });
    const feed = await parser.parseURL(FTC_RSS_URL);

    return (feed.items || []).slice(0, 20).map((item) => ({
      id: `ftc-${Buffer.from(item.link || item.title || '').toString('base64url').slice(0, 32)}`,
      title: item.title || 'FTC Alert',
      summary: (item.contentSnippet || item.content || '').slice(0, 300),
      source: 'FTC' as const,
      sourceUrl: item.link || 'https://consumer.ftc.gov/scam-alerts',
      publishedAt: item.isoDate || item.pubDate || new Date().toISOString(),
    }));
  } catch (err) {
    console.warn('FTC RSS fetch failed:', err);
    return [];
  }
}

async function fetchCurrentsAlerts(): Promise<Alert[]> {
  if (!env.currentsApiKey) return [];

  try {
    const params = new URLSearchParams({
      keywords: CURRENTS_KEYWORDS,
      language: 'en',
      apiKey: env.currentsApiKey,
    });

    const res = await fetch(`${CURRENTS_API_URL}?${params}`, {
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      console.warn(`Currents API returned ${res.status}`);
      return [];
    }

    const data: any = await res.json();
    const articles = data.news || [];

    return articles.slice(0, 20).map((article: any) => ({
      id: `news-${Buffer.from(article.id || article.url || article.title || '').toString('base64url').slice(0, 32)}`,
      title: article.title || 'News Alert',
      summary: (article.description || '').slice(0, 300),
      source: 'News' as const,
      sourceUrl: article.url || '',
      publishedAt: article.published || new Date().toISOString(),
      imageUrl: article.image && article.image !== 'None' ? article.image : undefined,
    }));
  } catch (err) {
    console.warn('Currents API fetch failed:', err);
    return [];
  }
}

function dedupeAlerts(alerts: Alert[]): Alert[] {
  const seen = new Set<string>();
  return alerts.filter((a) => {
    const key = a.title.toLowerCase().trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// GET /api/v1/alerts — public, returns merged+deduped alerts
router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    // Check cache first
    const cached = await cache.get(CACHE_KEY);
    if (cached) {
      res.json(JSON.parse(cached));
      return;
    }

    // Fetch both sources in parallel
    const [ftcAlerts, currentsAlerts] = await Promise.all([
      fetchFtcAlerts(),
      fetchCurrentsAlerts(),
    ]);

    // Merge, dedupe, and sort by date descending
    const merged = dedupeAlerts([...ftcAlerts, ...currentsAlerts])
      .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
      .slice(0, 30);

    // Cache result
    await cache.set(CACHE_KEY, JSON.stringify(merged), CACHE_TTL);

    res.json(merged);
  } catch (err) {
    next(err);
  }
});

export default router;
