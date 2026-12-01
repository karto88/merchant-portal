/**
 * 📊 Custom Playwright Reporter — Payments-ის რეპორტის მსგავსი (GitHub Pages)
 *
 *   docs/report/index.html           ← ბოლო გაშვება + ისტორიის ცხრილი (ბოლო 10)
 *   docs/report/runs/<id>.html       ← თითო გაშვების გვერდი
 *   docs/report/runs/history.json    ← ისტორია (Total / ✅ / ❌ / ⏭️ / დრო / ჩავარდნილები)
 *
 *   რეპორტში: ტესტის სახელი · სტატუსი · დრო · ტესტის console.log-ები · ჩავარდნის მიზეზი
 *   რეპო public-ია → ლოგებში IBAN და ტელეფონი იფარება (ბოლო ციფრები რჩება)
 *
 *   REPORT_LABEL="რაც გაეშვა"  → ისტორიაში "რა გაეშვა" სვეტი (თორემ — ბრძანების არგუმენტები)
 *   NO_PUSH=1                 → GitHub-ზე ავტომატური ატვირთვა გამორთულია
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const MAX_HISTORY = 10;
const REPORT_URL = 'https://karto88.github.io/merchant-portal/report/';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// IBAN (GE29TB...1234) და ტელეფონი (5XXXXXXXX) — public რეპორტში არ უნდა ჩანდეს სრულად
const mask = (s) =>
  String(s)
    .replace(/\b([A-Z]{2}\d{2})[A-Z0-9]{8,26}([A-Z0-9]{4})\b/g, '$1••••$2')
    .replace(/\b5\d{5}(\d{3})\b/g, '5•••••$1');
const isFail = (s) => s === 'failed' || s === 'timedOut' || s === 'interrupted';
const cls = (s) => (s === 'passed' ? 'pass' : s === 'skipped' ? 'skip' : 'fail');
const icon = (s) => (s === 'passed' ? '✅' : s === 'skipped' ? '⏭️' : '❌');
const color = (s) => (s === 'passed' ? '#3fb950' : s === 'skipped' ? '#7d8590' : '#f85149');
const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`);
const fmtLong = (ms) => (ms < 60_000 ? `${Math.round(ms / 1000)} წმ` : `${Math.round(ms / 60_000)} წთ`);
const pad = (n) => String(n).padStart(2, '0');
const shortDate = (iso) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

class SummaryReporter {
  constructor(options = {}) {
    this.outDir = path.resolve(process.cwd(), options.outputDir || 'docs/report');
    this.results = [];
  }

  onBegin() {
    this.startedAt = new Date();
  }

  onTestEnd(test, result) {
    if (test.parent?.project()?.name === 'setup') return; // 🔐 შესვლა — რეპორტში არ გვჭირდება
    const err = (result.errors && result.errors[0]) || result.error;
    const stdout = (result.stdout || []).map((c) => (typeof c === 'string' ? c : c.toString('utf8'))).join('').trim();
    const chain = [];
    for (let s = test.parent; s; s = s.parent) {
      if (!s.title || s.title.includes('.spec') || s.title.includes('.setup')) break;
      chain.unshift(s.title);
    }
    this.results.push({
      title: test.title,
      file: path.relative(path.resolve(process.cwd(), 'tests'), test.location.file).replace(/\\/g, '/'),
      suite: chain.join(' › '),
      status: result.status,
      durationMs: result.duration,
      error: err ? (err.message || String(err)).replace(/\u001b\[[0-9;]*m/g, '') : null,
      stdout,
    });
  }

  async onEnd() {
    if (!this.results.length) return;
    const r = this.results;
    const stats = {
      total: r.length,
      passed: r.filter((x) => x.status === 'passed').length,
      failed: r.filter((x) => isFail(x.status)).length,
      skipped: r.filter((x) => x.status === 'skipped').length,
    };
    const id = this.startedAt.toISOString().replace(/[:.]/g, '-');
    const entry = {
      id,
      startedAt: this.startedAt.toISOString(),
      durationMs: Date.now() - this.startedAt.getTime(),
      label: process.env.REPORT_LABEL || this.label(),
      ...stats,
      failedTitles: r.filter((x) => isFail(x.status)).map((x) => x.title),
    };

    // ისტორია (ახალი თავში, ბოლო MAX_HISTORY) — ძველი გვერდები იშლება
    const runsDir = path.join(this.outDir, 'runs');
    fs.mkdirSync(runsDir, { recursive: true });
    const historyPath = path.join(runsDir, 'history.json');
    let history = [];
    try { history = JSON.parse(fs.readFileSync(historyPath, 'utf8')); } catch { history = []; }
    history.unshift(entry);
    for (const old of history.splice(MAX_HISTORY)) fs.rmSync(path.join(runsDir, `${old.id}.html`), { force: true });
    fs.writeFileSync(historyPath, JSON.stringify(history, null, 2));

    const body = this.renderRun(entry);
    fs.writeFileSync(path.join(runsDir, `${id}.html`), this.page(`<a class="back" href="../index.html">← ისტორია / ბოლო გაშვება</a>\n${body}`));
    fs.writeFileSync(path.join(this.outDir, 'index.html'), this.page(`${this.renderHistory(history, id)}\n${body}`));
    console.log(`\n📄 Report: docs/report/index.html (${stats.passed}/${stats.total} passed) · ისტორია ${history.length}/${MAX_HISTORY}`);

    if (!process.env.NO_PUSH) this.push(entry);
  }

  /** "რა გაეშვა" — ბრძანების არგუმენტები (ფაილები / --grep), თორემ "ყველა ტესტი" */
  label() {
    const a = process.argv.slice(2).filter((x) => x !== 'test');
    const parts = [];
    const withValue = ['-c', '--config', '--project', '-j', '--workers', '--reporter', '--timeout', '--retries', '--repeat-each', '--output'];
    for (let i = 0; i < a.length; i++) {
      if (a[i] === '--grep' || a[i] === '-g') parts.push(`--grep "${a[++i]}"`);
      else if (a[i].startsWith('--grep=')) parts.push(`--grep "${a[i].slice(7)}"`);
      else if (withValue.includes(a[i])) i++; // ამ ფლაგის მნიშვნელობა "რა გაეშვა"-ში არ გვჭირდება
      else if (!a[i].startsWith('-')) parts.push(a[i]);
    }
    return parts.join(' ') || 'ყველა ტესტი';
  }

  renderRun(e) {
    const byFile = {};
    for (const t of this.results) ((byFile[t.file] ||= {})[t.suite] ||= []).push(t);
    const counts = (ts) => {
      const p = ts.filter((x) => x.status === 'passed').length;
      return { p, bad: ts.some((x) => isFail(x.status)), txt: `✅ ${p}/${ts.length}` };
    };
    const test = (t) => `<details class="test-item" data-status="${cls(t.status)}"${isFail(t.status) ? ' open' : ''}>
          <summary class="test">
            <span class="chev">${t.stdout || t.error ? '▶' : ''}</span>
            <span class="st" style="color:${color(t.status)}">${icon(t.status)} ${t.status}</span>
            <span class="name">${esc(t.title)}</span>
            <span class="dur">${fmt(t.durationMs)}</span>
          </summary>${t.stdout ? `<pre class="log">${esc(mask(t.stdout))}</pre>` : ''}${isFail(t.status) && t.error ? `<pre class="err">${esc(mask(t.error))}</pre>` : ''}</details>`;

    let rows = '';
    for (const [file, suites] of Object.entries(byFile)) {
      const all = Object.values(suites).flat();
      const c = counts(all);
      rows += `<div class="file-group"><div class="suite-group lvl1"><div class="suite${c.bad ? ' bad' : ''}">${esc(file)} <span class="cnt">${c.txt}</span></div>`;
      for (const [suite, ts] of Object.entries(suites)) {
        if (suite) {
          const sc = counts(ts);
          rows += `<div class="suite-group lvl2"><div class="suite${sc.bad ? ' bad' : ''}">${esc(suite)} <span class="cnt">${sc.txt}</span></div>${ts.map(test).join('')}</div>`;
        } else rows += ts.map(test).join('');
      }
      rows += `</div></div>`;
    }

    return `<h1>🎭 Merchant Portal (dev) — Test Report</h1>
  <div class="meta">${this.startedAt.toLocaleString()} · ${esc(e.label)} · ${fmtLong(e.durationMs)}</div>
  <div class="summary">
    <button type="button" class="card active" data-filter="all">Total: ${e.total}</button>
    <button type="button" class="card pass" data-filter="pass">✅ Passed: ${e.passed}</button>
    <button type="button" class="card fail" data-filter="fail">❌ Failed: ${e.failed}</button>
    <button type="button" class="card skip" data-filter="skip">⏭️ Skipped: ${e.skipped}</button>
  </div>
  ${rows}`;
  }

  renderHistory(history, currentId) {
    const max = Math.max(...history.map((h) => h.total), 1);
    const rows = history
      .map((h) => {
        const w = (n) => `${(n / max) * 100}%`;
        const failed = h.failedTitles.length
          ? `<details class="hf"><summary>${h.failedTitles.length} ჩავარდნილი</summary><ul>${h.failedTitles.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>`
          : '—';
        return `<tr${h.id === currentId ? ' class="cur"' : ''}>
<td><a href="runs/${h.id}.html">${shortDate(h.startedAt)}</a>${h.id === currentId ? ' <span class="now">ახლა</span>' : ''}</td>
<td class="lbl">${esc(h.label)}</td><td>${h.total}</td><td class="p">${h.passed}</td><td class="f">${h.failed}</td><td class="s">${h.skipped}</td>
<td>${h.total ? Math.round((h.passed / h.total) * 100) : 0}%</td><td>${fmtLong(h.durationMs)}</td>
<td class="barc"><div class="bar"><span style="width:${w(h.passed)};background:#3fb950"></span><span style="width:${w(h.failed)};background:#f85149"></span><span style="width:${w(h.skipped)};background:#7d8590"></span></div></td>
<td>${failed}</td></tr>`;
      })
      .join('\n');
    return `<details class="history" open>
<summary>📚 ისტორია — ბოლო ${history.length} გაშვება (მაქს. ${MAX_HISTORY})</summary>
<div class="hwrap"><table>
<thead><tr><th>თარიღი</th><th>რა გაეშვა</th><th>Total</th><th>✅</th><th>❌</th><th>⏭️</th><th>Pass %</th><th>დრო</th><th></th><th>ჩავარდნილი</th></tr></thead>
<tbody>
${rows}
</tbody></table></div></details>`;
  }

  page(content) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Merchant Portal Report</title>
  <style>
    .history { background:#161b22; border:1px solid #30363d; border-radius:8px; padding:12px 16px; margin-bottom:24px; }
    .history > summary { cursor:pointer; font-weight:600; font-size:14px; }
    .hwrap { overflow-x:auto; margin-top:10px; }
    .history table { border-collapse:collapse; width:100%; font-size:13px; }
    .history th, .history td { text-align:left; padding:6px 10px; border-top:1px solid #30363d; vertical-align:top; white-space:nowrap; }
    .history th { color:#7d8590; font-weight:600; border-top:none; }
    .history td.lbl { white-space:normal; max-width:260px; color:#adbac7; }
    .history a { color:#58a6ff; text-decoration:none; } .history a:hover { text-decoration:underline; }
    .history tr.cur td { background:#1c2330; }
    .history .p { color:#3fb950; } .history .f { color:#f85149; } .history .s { color:#7d8590; }
    .now { background:#1f6feb; color:#fff; border-radius:10px; padding:1px 7px; font-size:11px; }
    .barc { min-width:140px; } .bar { display:flex; height:8px; border-radius:4px; overflow:hidden; background:#0d1117; margin-top:5px; }
    .hf summary { cursor:pointer; color:#f85149; } .hf ul { margin:6px 0 0; padding-left:18px; white-space:normal; color:#ffa198; max-width:520px; }
    .back { color:#58a6ff; font-size:13px; text-decoration:none; display:inline-block; margin-bottom:12px; }
    body { font-family: system-ui, sans-serif; background:#0d1117; color:#e6edf3; margin:0; padding:32px; }
    h1 { font-size:20px; margin:0 0 4px; }
    .meta { color:#7d8590; font-size:13px; margin-bottom:20px; }
    .summary { display:flex; flex-wrap:wrap; gap:12px; margin-bottom:24px; }
    .card { background:#161b22; border:1px solid #30363d; border-radius:8px; padding:12px 18px;
            font-family:inherit; font-size:14px; font-weight:600; color:#e6edf3; cursor:pointer;
            transition:border-color .15s, box-shadow .15s; }
    .card:hover { border-color:#484f58; }
    .card.active { border-color:#58a6ff; box-shadow:0 0 0 1px #58a6ff; }
    .card.pass { color:#3fb950; } .card.fail { color:#f85149; } .card.skip { color:#7d8590; }
    .suite-group.lvl1 { margin:18px 0 10px; }
    .suite-group.lvl1 > .suite { font-size:16px; color:#e6edf3; padding-bottom:6px; border-bottom:1px solid #30363d; margin-bottom:10px; }
    .suite-group.lvl2 { margin:8px 0 14px 14px; padding-left:12px; border-left:2px solid #30363d; }
    .suite-group.lvl2 > .suite { font-size:14px; color:#adbac7; margin:4px 0 8px; }
    .suite { font-weight:600; }
    .suite .cnt { color:#3fb950; font-size:12px; font-weight:500; margin-left:8px; }
    .suite.bad .cnt { color:#f85149; }
    .test-item { margin-bottom:6px; }
    .test { display:flex; align-items:center; gap:16px; background:#161b22; border:1px solid #30363d;
            border-radius:6px; padding:12px 16px; cursor:pointer; list-style:none; user-select:none; }
    .test::-webkit-details-marker { display:none; }
    .test:hover { border-color:#484f58; }
    .chev { color:#7d8590; font-size:11px; width:12px; transition:transform .15s; }
    details[open] > .test .chev { transform:rotate(90deg); }
    .st { min-width:110px; font-weight:600; font-size:13px; }
    .name { flex:1; }
    .dur { color:#7d8590; font-size:13px; }
    .err { background:#161b22; border:1px solid #f85149; border-left:3px solid #f85149; border-radius:6px;
           padding:12px 16px; margin:-2px 0 10px; color:#ffa198; font-size:12px; white-space:pre-wrap;
           overflow-x:auto; font-family:monospace; }
    .log { background:#0b0f14; border:1px solid #30363d; border-left:3px solid #3fb950; border-radius:6px;
           padding:12px 16px; margin:-2px 0 10px; color:#adbac7; font-size:12px; white-space:pre-wrap;
           overflow-x:auto; font-family:monospace; line-height:1.5; }
    @media (max-width:600px) { body { padding:16px; } .test { gap:10px; } .st { min-width:auto; } }
  </style>
</head>
<body>
  ${content}
  <script>
    (function () {
      const cards = document.querySelectorAll('.card');
      const items = document.querySelectorAll('.test-item');
      const groups = document.querySelectorAll('.file-group, .suite-group');
      cards.forEach((c) => c.addEventListener('click', () => {
        const f = c.dataset.filter;
        items.forEach((it) => { it.style.display = (f === 'all' || it.dataset.status === f) ? '' : 'none'; });
        groups.forEach((g) => {
          g.style.display = [...g.querySelectorAll('.test-item')].some((it) => it.style.display !== 'none') ? '' : 'none';
        });
        cards.forEach((x) => x.classList.toggle('active', x === c));
      }));
    })();
  </script>
</body>
</html>`;
  }

  /** მხოლოდ docs/report → commit + push (სხვა ფაილებს არ ეხება). ჩავარდნა ტესტებს არ აფუჭებს */
  push(e) {
    try {
      const cwd = process.cwd();
      spawnSync('git', ['add', 'docs/report'], { cwd, stdio: 'ignore' });
      if (spawnSync('git', ['diff', '--cached', '--quiet', '--', 'docs/report'], { cwd }).status === 0) return;
      spawnSync('git', ['commit', '-m', `report: ${e.passed}/${e.total} ✅ · ${e.label}`, '--', 'docs/report'], { cwd, stdio: 'ignore' });
      const push = spawnSync('git', ['push'], { cwd, stdio: 'ignore' });
      console.log(push.status === 0 ? `🚀 Report → ${REPORT_URL}` : '⚠️ push ვერ მოხერხდა (ინტერნეტი? / git) — მერე: git push');
    } catch (err) {
      console.log('⚠️ push გამოტოვდა:', err.message);
    }
  }
}

module.exports = SummaryReporter;
