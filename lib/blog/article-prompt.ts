/**
 * The prompt the admin pastes into Grok (or any AI) to draft a new post. It
 * asks for one JSON object that the "add from JSON" dialog reads as is: the
 * Persian article for vigent.ir plus its English version for vigent.me
 * (`en`), sharing one English slug.
 */
export function buildArticlePrompt(topic: string): string {
	const subject = topic.trim() || '<موضوع مقاله>'
	return `You write SEO blog posts for Vigent, an AI agent for sales, customer support and CRM on Instagram, Telegram and websites.

Topic: ${subject}

Write TWO versions of the same article:
1. Persian (fa) for vigent.ir — natural, fluent Persian for Iranian business owners. Prices, if any, in toman.
2. English (en) for vigent.me — a real English article for an international audience, not a word-for-word translation. Do not mention Iran, Iranian cities, toman, Bale, Rubika, eNamad or Iranian payment gateways; use US dollars and neutral examples.

Return ONLY one JSON object, no commentary, in exactly this shape:
{
  "slug": "short-english-slug-with-dashes",
  "title": "Persian title, 30–60 characters",
  "excerpt": "Persian summary, at least 50 characters",
  "content": "Persian article in Markdown: ## headings, lists, at least 800 words. Use \\n for new lines.",
  "seoTitle": "Persian SEO title, up to 60 characters",
  "seoDescription": "Persian meta description, 120–160 characters",
  "seoKeywords": ["5 to 8 Persian keywords"],
  "en": {
    "title": "English title, 30–60 characters",
    "excerpt": "English summary, at least 50 characters",
    "content": "English article in Markdown: ## headings, lists, at least 800 words. Use \\n for new lines.",
    "seoTitle": "English SEO title, up to 60 characters",
    "seoDescription": "English meta description, 120–160 characters",
    "seoKeywords": ["5 to 8 English keywords"]
  },
  "featured": false,
  "imagePrompt": "One English image prompt for a 16:9 cover illustration, no text in the image"
}

Rules: valid JSON only (double quotes, no trailing commas), the same slug serves both languages, both articles end with a short call to action to try Vigent free.`
}
