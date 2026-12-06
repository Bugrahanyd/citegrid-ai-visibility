# CiteGrid

A web app that audits how visible a website is to AI search engines and AI agents (ChatGPT search, Perplexity, Google AI features, Claude) and generates a ready-to-deploy "Fix Kit" for the problems it finds.
Node.js 24 with **zero npm dependencies**: built-in `node:sqlite`, `node:test`, `zlib` and `crypto` only. About 7.8k lines.

> Built with AI coding agents (Google Antigravity). / YZ kod ajanlarıyla (Google Antigravity) geliştirildi.

![Screenshot placeholder](docs/screenshot-1.png)
<!-- Ekran görüntüsü: rapor sayfası buraya. -->

## English

### What it does
- **Audit** a URL (plus up to 4 important subpages on the same site) and score it on a deterministic, weighted 6-pillar model: AI crawler governance (20%), AI discovery manifests (20%), JSON-LD entity graph (20%), no-JS machine readability (15%), citation and answer extractability (15%), trust and freshness signals (10%). The score is CiteGrid's own technical-readiness score, not an official Google or OpenAI metric.
- **robots.txt analysis** following RFC 9309 for major AI search and AI training crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and others).
- **AI manifests**: validates `/llms.txt`, `/llms-full.txt` and `/.well-known/agent.json`.
- **Schema.org**: JSON-LD entity graph analysis with syntax error diagnostics.
- **Fix Kit**: generates corrected files for the audited site and its detected stack, packed into a ZIP by a small built-in PKZIP writer.
- **Monitoring**: scheduled re-checks with drift history and webhook alerts (Slack, Discord, custom JSON) when the score drops or a search bot gets blocked.
- **CLI for CI pipelines**: `node cli/citegrid-check.mjs <url> --min-score 70 --fail-on-blocked-bot`.
- **SaaS plumbing**: accounts and workspaces, plans and licensing, hosted checkout links, and webhook handling with raw-body HMAC verification for Lemon Squeezy, Polar and Stripe, plus a local sandbox mode.

### Security
Every outbound fetch goes through an SSRF guard: DNS is resolved first and private, loopback, link-local, CGNAT, multicast and cloud-metadata addresses are blocked, including after redirects; credentialed URLs are rejected; response size and time are capped.

### Run
```bash
cp .env.example .env     # optional; safe defaults are used without it
npm start                # http://127.0.0.1:3847
npm test                 # unit + integration tests (node:test)
npm run test:personas    # end-to-end stress scenarios
```
Deploy configs for Docker, Fly.io and Render are included.

### My role
I set the product idea and scope, reviewed the reports against real websites (including my own projects), found calibration problems and decided what to fix. The code was generated and iterated with AI coding agents under my direction.

## Türkçe

Bir sitenin yapay zekâ arama motorlarına ve YZ ajanlarına ne kadar görünür olduğunu denetleyen ve bulduğu sorunlar için yüklemeye hazır bir "Fix Kit" üreten web uygulaması. Node.js 24, hiç npm bağımlılığı yok.

- 6 başlıklı deterministik puan (resmî Google/OpenAI skoru değil, CiteGrid'in teknik hazırlık skoru).
- RFC 9309'a uygun robots.txt analizi (GPTBot, ClaudeBot, PerplexityBot vb.), llms.txt ve agent.json denetimi, JSON-LD analizi.
- Düzeltme dosyalarını ZIP olarak üretir, düzenli tarama ve webhook uyarısı, CI için komut satırı aracı.
- SSRF koruması: özel ağ, loopback ve bulut metadata adreslerine istek atılmaz.
- Ödeme sağlayıcısı webhook'ları HMAC imzasıyla doğrulanır.

### Benim rolüm
Ürün fikrini ve kapsamını belirledim, raporları gerçek sitelerde (kendi projelerim dahil) kontrol edip kalibrasyon hatalarını buldum ve neyin düzeltileceğine karar verdim. Kod, benim yönlendirmemle YZ kod ajanlarıyla üretildi ve geliştirildi.
