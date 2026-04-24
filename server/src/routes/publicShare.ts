/**
 * Public family share page — no authentication required.
 * GET /share/:token → renders an HTML page with the senior's story.
 * Accessible in any web browser without the SeniorProtect app.
 */

import { Router } from 'express';
import { resolveShareToken } from '../services/legacy/shareTokenService.js';

const router = Router();

const TONE_LABELS: Record<string, string> = {
  nostalgic: '🌅 Nostalgic',
  joyful: '☀️ Joyful',
  reflective: '🌿 Reflective',
  proud: '✨ Proud',
  bittersweet: '🌧️ Bittersweet',
  grateful: '🙏 Grateful',
  humorous: '😄 Humorous',
  wistful: '🍂 Wistful',
  determined: '💪 Determined',
  peaceful: '🕊️ Peaceful',
};

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderStoryPage(
  ownerName: string | null,
  responses: Record<string, unknown>[]
): string {
  const name = escHtml(ownerName || 'This Story');
  const memoryCards = responses
    .map((r) => {
      const questionText = escHtml((r.question_text as string) || '');
      const category = escHtml((r.category as string) || '');
      const responseText = escHtml((r.response_text as string) || '');
      const aiSummary = r.ai_summary ? escHtml(r.ai_summary as string) : '';
      const tone = r.emotional_tone ? TONE_LABELS[r.emotional_tone as string] || '' : '';
      const date = r.responded_at
        ? new Date(r.responded_at as string).toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })
        : '';

      const keyQuotes = (r.key_quotes as string[] | null) ?? [];

      return `
        <div class="memory-card">
          <div class="memory-header">
            <span class="category-badge">${category}</span>
            ${tone ? `<span class="tone-badge">${tone}</span>` : ''}
            <span class="memory-date">${date}</span>
          </div>
          <p class="question-text">${questionText}</p>
          ${aiSummary ? `<p class="ai-summary">${aiSummary}</p>` : ''}
          <p class="response-text">${responseText}</p>
          ${
            keyQuotes.length > 0
              ? `<div class="key-quotes">${keyQuotes
                  .map((q) => `<blockquote>"${escHtml(q)}"</blockquote>`)
                  .join('')}</div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${name}'s Story — SeniorProtect</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Georgia, 'Times New Roman', serif;
      background: #FAF8F5;
      color: #212121;
      line-height: 1.7;
      padding: 0;
    }
    .page-header {
      background: linear-gradient(135deg, #4A148C 0%, #7B1FA2 100%);
      color: #FFFFFF;
      padding: 48px 24px 40px;
      text-align: center;
    }
    .page-header .shield { font-size: 40px; margin-bottom: 8px; }
    .page-header h1 { font-size: 32px; font-weight: 700; margin-bottom: 8px; }
    .page-header .subtitle {
      font-size: 16px;
      opacity: 0.85;
      font-style: italic;
    }
    .story-count {
      display: inline-block;
      background: rgba(255,255,255,0.2);
      border-radius: 20px;
      padding: 6px 16px;
      font-size: 14px;
      margin-top: 12px;
    }
    .content {
      max-width: 720px;
      margin: 0 auto;
      padding: 32px 20px 80px;
    }
    .memory-card {
      background: #FFFFFF;
      border-radius: 14px;
      padding: 24px;
      margin-bottom: 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.07);
      border-left: 4px solid #7B1FA2;
    }
    .memory-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .category-badge {
      background: #EDE7F6;
      color: #4A148C;
      font-family: Arial, sans-serif;
      font-size: 12px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 10px;
    }
    .tone-badge {
      background: #F3E5F5;
      color: #6A1B9A;
      font-family: Arial, sans-serif;
      font-size: 12px;
      padding: 3px 10px;
      border-radius: 10px;
    }
    .memory-date {
      font-family: Arial, sans-serif;
      font-size: 12px;
      color: #9E9E9E;
      margin-left: auto;
    }
    .question-text {
      font-size: 14px;
      color: #757575;
      font-style: italic;
      margin-bottom: 12px;
    }
    .ai-summary {
      font-size: 15px;
      color: #4A148C;
      font-style: italic;
      margin-bottom: 10px;
      padding: 8px 12px;
      background: #F3E5F5;
      border-radius: 8px;
    }
    .response-text {
      font-size: 18px;
      line-height: 1.8;
      color: #212121;
    }
    .key-quotes {
      margin-top: 12px;
      border-top: 1px solid #F0E6FF;
      padding-top: 12px;
    }
    blockquote {
      font-size: 16px;
      color: #6A1B9A;
      font-style: italic;
      margin: 6px 0;
      padding-left: 12px;
      border-left: 3px solid #CE93D8;
    }
    .empty-state {
      text-align: center;
      padding: 60px 24px;
      color: #9E9E9E;
      font-size: 18px;
    }
    .footer {
      text-align: center;
      padding: 32px 24px;
      background: #F5F5F5;
      border-top: 1px solid #E0E0E0;
      font-family: Arial, sans-serif;
    }
    .footer p { font-size: 14px; color: #757575; margin-bottom: 8px; }
    .footer a {
      display: inline-block;
      background: #7B1FA2;
      color: #FFFFFF;
      text-decoration: none;
      padding: 12px 28px;
      border-radius: 8px;
      font-size: 15px;
      font-weight: 600;
      margin-top: 8px;
    }
    @media (max-width: 600px) {
      .page-header h1 { font-size: 24px; }
      .response-text { font-size: 16px; }
    }
  </style>
</head>
<body>
  <div class="page-header">
    <div class="shield">📖</div>
    <h1>${name}'s Story</h1>
    <p class="subtitle">A life preserved in their own words</p>
    <span class="story-count">${responses.length} memor${responses.length !== 1 ? 'ies' : 'y'} shared</span>
  </div>

  <div class="content">
    ${responses.length === 0
      ? '<div class="empty-state">No memories have been shared yet.</div>'
      : memoryCards
    }
  </div>

  <div class="footer">
    <p>This story was preserved with SeniorProtect</p>
    <p style="margin-top: 4px;">The app that protects seniors online and captures their life memories.</p>
    <a href="https://apps.apple.com/app/id6759036276">Download SeniorProtect</a>
  </div>
</body>
</html>`;
}

router.get('/:token', async (req, res, next) => {
  try {
    const result = await resolveShareToken(req.params.token);
    if (!result) {
      res.status(404).send(`<!DOCTYPE html>
<html><head><title>Story Not Found</title></head>
<body style="font-family:Arial;text-align:center;padding:60px;color:#616161;">
  <h1 style="font-size:32px;color:#4A148C;">Story Not Found</h1>
  <p style="font-size:18px;margin-top:16px;">This story link is not valid or has expired.</p>
</body></html>`);
      return;
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(renderStoryPage(result.ownerName, result.responses));
  } catch (err) {
    next(err);
  }
});

export default router;
