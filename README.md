# CiteGrid

**Checks whether AI assistants such as ChatGPT, Perplexity and Claude can find, read and quote a website, and generates the files needed to fix what is missing.**

> Built with AI coding agents (Google Antigravity) under my direction. / Benim yönlendirmemle YZ kod ajanlarıyla (Google Antigravity) geliştirildi.

![CiteGrid audit report for nightweft.app: score 75/100 with a breakdown of six checks and a table of AI crawlers](docs/citegrid-report.webp)
*Audit report for my own website, nightweft.app (local run). Left: the six scored areas. Right: which AI crawlers the site allows.*

## English

### What it does
- **Scores a website from 0 to 100** on how ready it is for AI search, across six weighted areas (crawler access, AI manifest files, structured data, readability without JavaScript, answer-friendly content, trust signals). It is CiteGrid's own technical score, not an official Google or OpenAI metric.
- **Explains every point**: each check shows pass/miss and how many points it is worth, so the owner knows exactly what to change.
- **Generates a "Fix Kit"**: a ZIP with corrected files (`robots.txt`, `llms.txt`, structured data and more) ready to upload to the site.
- **Keeps watching**: scheduled re-checks with Slack/Discord alerts when the score drops, plus a command-line check that can stop a release if a site gets worse.
- **Safe by design**: it refuses to fetch private or internal network addresses (SSRF protection), so it cannot be abused to reach servers it should not.

![CiteGrid home page with a URL box and the "Run AI Visibility Audit" button](docs/citegrid-home.webp)

**Tech:** Node.js 24 with **zero npm dependencies** (built-in `node:sqlite`, `node:test`, `zlib`, `crypto`), plain HTML/CSS/JS front end, Docker. Version 4.0.0, about 7.8k lines.

### Run it
```bash
npm start        # http://127.0.0.1:3847  (no .env needed; safe defaults)
npm test         # unit + integration tests (node:test)
```
Optional settings go in `.env` (copy `.env.example`). Deploy configs for Docker, Fly.io and Render are included.

### Technical details
- **robots.txt** is parsed following RFC 9309 for AI search and AI training crawlers (GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended, CCBot and others).
- **AI manifests**: validates `/llms.txt`, `/llms-full.txt` and `/.well-known/agent.json`.
- **Schema.org**: JSON-LD entity graph analysis with syntax error diagnostics.
- **Fix Kit ZIP** is written by a small built-in PKZIP writer (no zip library).
- **CLI for CI pipelines**: `node cli/citegrid-check.mjs <url> --min-score 70 --fail-on-blocked-bot`.
- **SaaS plumbing**: accounts and workspaces, plans and licensing, hosted checkout links, webhook handling with raw-body HMAC verification (Lemon Squeezy, Polar, Stripe) and a local sandbox mode.
- **SSRF guard**: DNS is resolved first; private, loopback, link-local, CGNAT, multicast and cloud-metadata addresses are blocked, including after redirects; response size and time are capped.
- `npm run test:personas` runs end-to-end stress scenarios.

### My role
I set the product idea and scope, reviewed the reports against real websites (including my own projects), found calibration problems and decided what to fix. The code was generated and iterated with AI coding agents under my direction.

## Türkçe

**Bir sitenin ChatGPT, Perplexity, Claude gibi yapay zekâ asistanları tarafından bulunup okunabildiğini ve kaynak gösterilebildiğini denetler; eksikleri gidermek için gereken dosyaları hazırlar.**

### Ne yapar
- **Siteye 0-100 arası puan verir**: 6 başlık (YZ tarayıcılarına izin, YZ tanıtım dosyaları, yapılandırılmış veri, JavaScript'siz okunabilirlik, cevaba uygun içerik, güven işaretleri). Bu, CiteGrid'in kendi teknik puanıdır; resmî bir Google/OpenAI ölçüsü değildir.
- **Her puanı açıklar**: her kontrol geçti/eksik ve kaç puan olduğunu gösterir; site sahibi neyi düzelteceğini görür.
- **"Fix Kit" üretir**: düzeltilmiş dosyaları (`robots.txt`, `llms.txt`, yapılandırılmış veri vb.) siteye yüklemeye hazır ZIP olarak verir.
- **İzlemeye devam eder**: düzenli tekrar tarama, puan düşünce Slack/Discord uyarısı; yayın hattında (CI) site kötüleşirse işi durduran komut satırı aracı.
- **Güvenli**: özel/iç ağ adreslerine istek atmayı reddeder (SSRF koruması); araç başka sunuculara ulaşmak için kötüye kullanılamaz.

**Teknoloji:** Node.js 24, **hiç npm bağımlılığı yok** (yerleşik `node:sqlite`, `node:test`, `zlib`, `crypto`), düz HTML/CSS/JS arayüz, Docker. Sürüm 4.0.0, yaklaşık 7.800 satır.

**Çalıştırma:** `npm start` (adres: http://127.0.0.1:3847, `.env` gerekmez), testler: `npm test`.

Yukarıdaki görüntü, kendi sitem nightweft.app için yerelde alınmış bir denetim raporudur.

### Benim rolüm
Ürün fikrini ve kapsamını belirledim, raporları gerçek sitelerde (kendi projelerim dahil) kontrol edip kalibrasyon hatalarını buldum ve neyin düzeltileceğine karar verdim. Kod, benim yönlendirmemle YZ kod ajanlarıyla üretildi ve geliştirildi.
