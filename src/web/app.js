(function () {
  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function scoreColor(score) {
    if (score >= 88) return '#10b981';
    if (score >= 75) return '#06b6d4';
    if (score >= 55) return '#f59e0b';
    return '#f43f5e';
  }

  // Language switcher cookie
  const langBtn = document.getElementById('langToggleBtn');
  if (langBtn) {
    langBtn.addEventListener('click', () => {
      const next = langBtn.getAttribute('data-next') || 'en';
      document.cookie = `cg_lang=${next};path=/;max-age=31536000;SameSite=Lax`;
      window.location.reload();
    });
  }

  // Copy buttons across pages
  document.addEventListener('click', async (e) => {
    const copyBtn = e.target.closest('[data-copy-target]');
    if (copyBtn) {
      const targetId = copyBtn.getAttribute('data-copy-target');
      const el = document.getElementById(targetId);
      if (el) {
        try {
          await navigator.clipboard.writeText(el.textContent || el.value || '');
          const orig = copyBtn.textContent;
          copyBtn.textContent = 'Copied';
          setTimeout(() => { copyBtn.textContent = orig; }, 1600);
        } catch {
          // ignore clipboard failure
        }
      }
    }

    // 6-tab Fix Kit viewer switcher (works on both live result & /report/:slug)
    const tabBtn = e.target.closest('[data-fix-tab]');
    if (tabBtn) {
      const container = tabBtn.closest('[data-fix-viewer]');
      if (container) {
        const key = tabBtn.getAttribute('data-fix-tab');
        container.querySelectorAll('[data-fix-tab]').forEach((b) => b.classList.toggle('active', b === tabBtn));
        container.querySelectorAll('[data-fix-pane]').forEach((p) => {
          p.classList.toggle('hidden', p.getAttribute('data-fix-pane') !== key);
        });
      }
    }
  });

  // Home scanner tabs & execution
  const scannerForm = document.getElementById('scannerForm');
  if (scannerForm) {
    let activeMode = 'url';
    const modeBtns = scannerForm.querySelectorAll('[data-mode]');
    const urlPanel = document.getElementById('panelUrl');
    const htmlPanel = document.getElementById('panelHtml');
    const sitePanel = document.getElementById('panelSite');
    const presetPanel = document.getElementById('panelPreset');
    const resultEl = document.getElementById('liveAuditResult');
    const errEl = document.getElementById('scannerError');
    const submitBtn = document.getElementById('runAuditBtn');

    function setMode(m) {
      activeMode = m;
      modeBtns.forEach((b) => b.classList.toggle('active', b.getAttribute('data-mode') === m));
      urlPanel.classList.toggle('hidden', m !== 'url');
      htmlPanel.classList.toggle('hidden', m !== 'html');
      if (sitePanel) sitePanel.classList.toggle('hidden', m !== 'site');
      presetPanel.classList.toggle('hidden', m !== 'preset');
    }

    modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.getAttribute('data-mode'))));

    document.querySelectorAll('[data-preset-run]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setMode('preset');
        const sel = document.getElementById('presetSelect');
        if (sel) sel.value = btn.getAttribute('data-preset-run');
        runAuditRequest({ mode: 'preset', preset: btn.getAttribute('data-preset-run') });
      });
    });

    async function runSiteCrawlRequest(urlVal) {
      errEl.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Crawling pages...';
      try {
        const res = await fetch('/api/audit/site', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: urlVal, maxPages: 5 }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Site crawl failed');
        const rows = (data.pages || [])
          .map((p) => `<tr><td><a href="/report/${esc(p.slug)}">${esc(p.url)}</a></td><td><strong style="color:${scoreColor(p.score)}">${p.score}/100 (${esc(p.grade)})</strong></td></tr>`)
          .join('');
        resultEl.innerHTML = `<div class="card" style="margin-top:26px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div><span class="badge badge-info">MULTI-PAGE SITE AUDIT</span><h2 style="margin:6px 0;">${esc(data.rootDomain)} — Avg ${data.siteAverageScore}/100 (${esc(data.siteGrade)})</h2></div>
            <div class="muted">Weakest page: <strong>${esc(data.weakestPage?.url || '')}</strong> (${data.weakestPage?.score}/100)</div>
          </div>
          <table style="margin-top:14px;"><thead><tr><th>Audited Page (${data.pagesAudited})</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>
        </div>`;
        resultEl.classList.remove('hidden');
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = submitBtn.getAttribute('data-label') || 'Run AI Visibility Audit';
      }
    }

    async function runAuditRequest(payload) {
      errEl.classList.add('hidden');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Auditing...';
      try {
        const res = await fetch('/api/audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Audit failed');
        }
        renderAuditResult(data.audit, resultEl);
        resultEl.classList.remove('hidden');
        resultEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (err) {
        errEl.textContent = err.message;
        errEl.classList.remove('hidden');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = submitBtn.getAttribute('data-label') || 'Run AI Visibility Audit';
      }
    }

    scannerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (activeMode === 'url') {
        runAuditRequest({ mode: 'url', url: document.getElementById('urlInput').value });
      } else if (activeMode === 'html') {
        runAuditRequest({
          mode: 'html',
          domain: document.getElementById('htmlDomainInput').value,
          html: document.getElementById('htmlCodeInput').value,
        });
      } else if (activeMode === 'site') {
        runSiteCrawlRequest(document.getElementById('siteUrlInput').value);
      } else {
        runAuditRequest({ mode: 'preset', preset: document.getElementById('presetSelect').value });
      }
    });
  }

  function renderAuditResult(audit, container) {
    const color = scoreColor(audit.overallScore);
    const proj = audit.meta?.projectedImpact;
    const xray = audit.meta?.xray;
    const stack = audit.meta?.detectedStack;

    const pillarHtml = Object.values(audit.pillars)
      .map(
        (p) => `
      <div style="margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;font-size:0.88rem;">
          <span><strong>${esc(p.label)}</strong> <span class="muted">(${p.weight}%)</span></span>
          <strong style="color:${scoreColor(p.score)}">${p.score}/100</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${p.score}%;background:${scoreColor(p.score)}"></div>
        </div>
      </div>`
      )
      .join('');

    const botsHtml = (audit.botsMatrix || [])
      .map(
        (b) => `
      <tr>
        <td><strong>${esc(b.bot)}</strong><div class="muted" style="font-size:0.78rem;">${esc(b.owner)}</div></td>
        <td><span class="badge ${b.role === 'search' ? 'badge-info' : 'badge-medium'}">${esc(b.role)}</span></td>
        <td><span class="badge ${b.allowed ? 'badge-pass' : 'badge-critical'}">${b.allowed ? 'ALLOWED' : 'BLOCKED'}</span></td>
        <td class="muted" style="font-size:0.82rem;">${esc(b.matchedRule)}</td>
      </tr>`
      )
      .join('');

    const findingsHtml = (audit.findings || [])
      .map(
        (f) => `
      <div class="card" style="padding:14px;margin-bottom:10px;background:#070c17;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <span class="badge badge-${esc(f.severity)}">${esc(f.severity).toUpperCase()}</span>
            <strong style="margin-left:8px;">${esc(f.title)}</strong>
          </div>
          ${f.impactPoints ? `<span class="muted" style="font-size:0.82rem;">+${f.impactPoints} pts upside</span>` : ''}
        </div>
        <p style="margin:8px 0 4px;font-size:0.9rem;">${esc(f.plainEnglishDetail)}</p>
        <p class="muted" style="margin:0 0 6px;font-size:0.82rem;">Tech: ${esc(f.technicalDetail)}</p>
        <div style="font-size:0.84rem;color:var(--accent);">Fix: ${esc(f.fixAction)}</div>
      </div>`
      )
      .join('');

    const wafBanner = audit.meta?.wafBlocked
      ? `<div class="card" style="border-color:var(--warn);margin-bottom:14px;background:rgba(245,158,11,0.08);">
          <strong style="color:var(--warn);">Edge WAF / Bot Challenge Detected</strong>
          <p style="margin:6px 0 8px;font-size:0.9rem;">${esc(audit.meta.wafRecoveryHint || '')}</p>
          <button type="button" class="btn btn-sm" onclick="document.querySelector('[data-mode=html]')?.click()">Switch to Paste HTML Mode</button>
        </div>`
      : '';

    const projBanner = proj
      ? `<div class="card" style="background:rgba(16,185,129,0.08);border-color:rgba(16,185,129,0.4);margin-bottom:16px;padding:14px 18px;">
          <strong>Fix Kit Impact Projection:</strong> Deploying the generated 6 files lifts <strong>${esc(audit.domain)}</strong> from <strong>${proj.currentScore}/100</strong> → <strong style="color:var(--accent);">${proj.projectedScore}/100 (Grade ${esc(proj.projectedGrade)}, +${proj.projectedGain} pts)</strong>
        </div>`
      : '';

    const xrayPanel = xray
      ? `<div class="card" style="background:#070c17;margin-top:16px;padding:14px;">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <strong>AI Crawler X-Ray (Zero-JS Raw View)</strong>
            <span class="badge ${xray.truncationRisk === 'high' ? 'badge-critical' : xray.truncationRisk === 'medium' ? 'badge-medium' : 'badge-pass'}">Truncation Risk: ${esc(xray.truncationRisk).toUpperCase()}</span>
          </div>
          <p class="muted" style="font-size:0.84rem;margin:6px 0;">${xray.rawHtmlKb} KB raw HTML · ${xray.extractedWords} visible words (~${xray.estimatedTokens} tokens) · ${xray.textToHtmlPct}% text ratio</p>
          <div class="muted" style="font-size:0.82rem;line-height:1.45;">"${esc((xray.excerpt200Words || '').slice(0, 320))}..."</div>
        </div>`
      : '';

    const lintList = (audit.meta?.llmsLintErrors || []).length
      ? `<div style="margin-top:10px;"><strong style="font-size:0.86rem;">/llms.txt Lint Checklist:</strong><ul style="margin:6px 0;padding-left:18px;font-size:0.84rem;color:var(--warn);">${audit.meta.llmsLintErrors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`
      : '';

    const schemaHints = (audit.meta?.schemaParseErrors || []).length
      ? `<div style="margin-top:10px;"><strong style="font-size:0.86rem;color:var(--danger);">JSON-LD Auto-Repair Hints:</strong><ul style="margin:6px 0;padding-left:18px;font-size:0.84rem;">${audit.meta.schemaParseErrors.map((e) => `<li>Block #${e.blockIndex}: ${esc(e.repairHint || e.message)}</li>`).join('')}</ul></div>`
      : '';

    const fixFiles = audit.fixKit?.files || { 'llms.txt': audit.fixKit?.previewSnippet || '' };
    const fixKeys = Object.keys(fixFiles);
    const fixTabs = fixKeys
      .map((k, idx) => `<button type="button" class="tab-btn ${idx === 0 ? 'active' : ''}" data-fix-tab="${esc(k)}">${esc(k)}</button>`)
      .join('');
    const fixPanes = fixKeys
      .map((k, idx) => `<div class="${idx === 0 ? '' : 'hidden'}" data-fix-pane="${esc(k)}"><pre class="code-block" id="liveFix_${idx}">${esc(fixFiles[k])}</pre><button type="button" class="btn btn-sm" data-copy-target="liveFix_${idx}">Copy ${esc(k)}</button></div>`)
      .join('');

    container.innerHTML = `
      <div class="card" style="margin-top:26px;">
        ${wafBanner}
        ${projBanner}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:18px;">
          <div style="display:flex;align-items:center;gap:20px;flex-wrap:wrap;">
            <div class="score-ring" style="border-color:${color}">
              <div class="num" style="color:${color}">${audit.overallScore}</div>
              <div class="grd">Grade ${esc(audit.grade)}</div>
            </div>
            <div>
              <div class="muted" style="font-size:0.82rem;">LIVE DIAGNOSTIC REPORT ${stack ? `· <span class="badge badge-info">${esc(stack)}</span>` : ''}</div>
              <h2 style="margin:4px 0 6px;">${esc(audit.domain)}</h2>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <a class="btn btn-sm btn-primary" href="/report/${esc(audit.slug)}">Open Shareable Report</a>
                <a class="btn btn-sm" href="/api/audit/${esc(audit.slug)}/fix-kit.zip">Download Fix Kit (.zip)</a>
                <button type="button" class="btn btn-sm" data-checkout="fix_pack" data-domain="${esc(audit.domain)}">Unlock $29 Fix-Pack</button>
              </div>
            </div>
          </div>
        </div>
        <div class="grid-2">
          <div>
            <h3>6-Pillar Breakdown</h3>
            ${pillarHtml}
            ${xrayPanel}
          </div>
          <div data-fix-viewer="1">
            <h3>Tailored 6-File Fix Kit Preview</h3>
            <div class="mode-tabs" style="margin-bottom:8px;">${fixTabs}</div>
            ${fixPanes}
            ${lintList}
            ${schemaHints}
          </div>
        </div>
        <h3 style="margin-top:20px;">AI Crawler Matrix (8 Bots)</h3>
        <div style="overflow-x:auto;">
          <table>
            <thead><tr><th>Bot</th><th>Role</th><th>Status</th><th>Matched Rule</th></tr></thead>
            <tbody>${botsHtml}</tbody>
          </table>
        </div>
        <h3 style="margin-top:20px;">Prioritized Action Findings</h3>
        ${findingsHtml}
      </div>`;
  }

  // Side-by-Side Competitor Comparison Form
  const compareForm = document.getElementById('compareForm');
  if (compareForm) {
    compareForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = document.getElementById('compareResult');
      out.classList.remove('hidden');
      out.innerHTML = '<div class="muted">Running side-by-side 6-pillar comparison...</div>';
      try {
        const res = await fetch('/api/audit/compare', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            primaryUrl: document.getElementById('cmpPrimary').value,
            competitorUrl: document.getElementById('cmpCompetitor').value,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Comparison failed');
        const c = data.comparison;
        const rows = (c.pillarDeltas || [])
          .map((d) => `<tr><td>${esc(d.label)}</td><td>${d.primaryScore}</td><td>${d.competitorScore}</td><td>${d.delta >= 0 ? '+' + d.delta : d.delta}</td></tr>`)
          .join('');
        out.innerHTML = `<div class="card" style="background:#070c17;">
          <strong>${esc(c.primaryDomain)} (${c.primaryScore}) vs ${esc(c.competitorDomain)} (${c.competitorScore}) — Winner: ${esc(c.winner)}</strong>
          <table style="margin-top:10px;"><thead><tr><th>Pillar</th><th>Yours</th><th>Competitor</th><th>Delta</th></tr></thead><tbody>${rows}</tbody></table>
        </div>`;
      } catch (err) {
        out.innerHTML = `<div class="badge badge-critical">${esc(err.message)}</div>`;
      }
    });
  }

  // Interactive Revenue-at-Risk Calculator
  const calcContainer = document.getElementById('revenueCalc');
  if (calcContainer) {
    const trafficEl = document.getElementById('calcTraffic');
    const cvrEl = document.getElementById('calcCvr');
    const acvEl = document.getElementById('calcAcv');
    const scoreEl = document.getElementById('calcScore');
    const scenEl = document.getElementById('calcScenario');
    const outMonthly = document.getElementById('calcOutMonthly');
    const outAnnual = document.getElementById('calcOutAnnual');
    const outFormula = document.getElementById('calcOutFormula');

    function recompute() {
      const t = Math.max(0, Number(trafficEl.value) || 0);
      const c = Math.max(0, Math.min(100, Number(cvrEl.value) || 0)) / 100;
      const a = Math.max(0, Number(acvEl.value) || 0);
      const s = Math.max(0, Math.min(100, Number(scoreEl.value) || 0));
      const scen = scenEl.value;
      const share = scen === 'conservative' ? 0.12 : scen === 'upside' ? 0.35 : 0.22;
      const gap = (100 - s) / 100;
      const monthly = Math.round(t * c * a * share * gap);
      outMonthly.textContent = `$${monthly.toLocaleString('en-US')}/mo`;
      outAnnual.textContent = `$${(monthly * 12).toLocaleString('en-US')}/yr`;
      outFormula.textContent = `${t.toLocaleString('en-US')} visits × ${(c * 100).toFixed(1)}% CVR × $${a} ACV × ${Math.round(share * 100)}% AI Share × ${Math.round(gap * 100)}% Gap`;
    }

    [trafficEl, cvrEl, acvEl, scoreEl, scenEl].forEach((el) => el && el.addEventListener('input', recompute));
    recompute();
  }

  // Pricing Monthly / Yearly Toggle
  const billingToggle = document.getElementById('billingCycleToggle');
  if (billingToggle) {
    let cycle = 'monthly';
    billingToggle.addEventListener('click', () => {
      cycle = cycle === 'monthly' ? 'yearly' : 'monthly';
      billingToggle.textContent = cycle === 'monthly' ? 'Switch to Yearly (Save 20%)' : 'Viewing Yearly (-20%) · Switch to Monthly';
      document.querySelectorAll('[data-price-monthly]').forEach((el) => {
        el.textContent = cycle === 'yearly' ? el.getAttribute('data-price-yearly') : el.getAttribute('data-price-monthly');
      });
      document.querySelectorAll('[data-checkout]').forEach((btn) => {
        btn.setAttribute('data-cycle', cycle);
      });
    });
  }

  // Checkout / Sandbox Upgrade Buttons
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-checkout]');
    if (!btn) return;
    const plan = btn.getAttribute('data-checkout');
    const cycle = btn.getAttribute('data-cycle') || 'monthly';
    const domain = btn.getAttribute('data-domain') || '';
    const emailInput = document.getElementById('checkoutEmailInput');
    const email = emailInput ? emailInput.value.trim() : '';

    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = 'Preparing...';
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, billingCycle: cycle, domain, email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Checkout error');

      if (data.mode === 'live' && data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
        return;
      }

      const sbRes = await fetch('/api/billing/sandbox-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plan,
          billingCycle: cycle,
          domain,
          email: email || data.suggestedEmail || 'founder@demo.local',
        }),
      });
      const sbData = await sbRes.json();
      if (!sbRes.ok) throw new Error(sbData.error || 'Sandbox activation failed');

      const notice = document.getElementById('checkoutStatusBanner');
      if (notice) {
        notice.innerHTML = `<strong>Plan Activated (${esc(sbData.plan.toUpperCase())})</strong> — License Key: <code>${esc(sbData.licenseKey)}</code> · <a href="/dashboard">Open Console</a>`;
        notice.classList.remove('hidden');
      } else {
        window.location.href = '/dashboard';
      }
    } catch (err) {
      alert(err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });
})();
