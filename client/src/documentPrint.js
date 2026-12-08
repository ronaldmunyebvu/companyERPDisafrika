import { formatDate, formatMoney } from './format.js';
import { statusLabel } from './documents.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function multiline(value) {
  return escapeHtml(value).replace(/\r?\n/g, '<br />');
}

export function documentHtml(document, settings = {}) {
  const isQuotation = document.type === 'quotation';
  const title = isQuotation ? 'Quotation' : 'Invoice';
  const currency = document.currency || settings.currency || 'KES';

  const company = settings.company_name || 'Disafrika';
  const contactLines = [
    settings.address,
    settings.phone,
    settings.email,
    settings.tax_id ? `Tax ID: ${settings.tax_id}` : '',
  ].filter(Boolean);

  const rows = (document.items || [])
    .map((item, index) => {
      const quantity = Number(item.quantity).toLocaleString(undefined, {
        maximumFractionDigits: 2,
      });
      return `
        <tr>
          <td class="index">${index + 1}</td>
          <td>${multiline(item.description)}</td>
          <td class="num">${quantity}</td>
          <td class="num">${escapeHtml(formatMoney(item.unit_price_cents, currency))}</td>
          <td class="num">${escapeHtml(formatMoney(item.amount_cents, currency))}</td>
        </tr>`;
    })
    .join('');

  const totals = [
    `<div class="total-row"><span>Subtotal</span><strong>${escapeHtml(
      formatMoney(document.subtotal_cents, currency)
    )}</strong></div>`,
    Number(document.discount_cents) > 0
      ? `<div class="total-row"><span>Discount</span><strong>−${escapeHtml(
          formatMoney(document.discount_cents, currency)
        )}</strong></div>`
      : '',
    Number(document.tax_cents) > 0
      ? `<div class="total-row"><span>Tax (${Number(document.tax_rate)}%)</span><strong>${escapeHtml(
          formatMoney(document.tax_cents, currency)
        )}</strong></div>`
      : '',
    `<div class="total-row grand"><span>Total</span><strong>${escapeHtml(
      formatMoney(document.total_cents, currency)
    )}</strong></div>`,
  ].join('');

  const clientDetails = [
    document.client_address,
    document.client_phone,
    document.client_email,
  ].filter(Boolean);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} ${escapeHtml(document.number)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 48px;
      color: #0f172a;
      background: #fff;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { max-width: 820px; margin: 0 auto; }
    .top { display: flex; justify-content: space-between; gap: 32px; align-items: flex-start; padding-bottom: 26px; border-bottom: 2px solid #0f766e; }
    .brand-name { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; margin: 0 0 6px; }
    .brand-meta { color: #475569; font-size: 12px; line-height: 1.65; }
    .doc-title { text-align: right; }
    .doc-title h1 { margin: 0; font-size: 28px; letter-spacing: 0.02em; text-transform: uppercase; color: #0f766e; }
    .doc-number { margin-top: 4px; font-size: 15px; font-weight: 700; }
    .status { display: inline-block; margin-top: 8px; padding: 3px 10px; border-radius: 999px; background: #f1f5f9; color: #475569; font-size: 10px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .meta { display: flex; justify-content: space-between; gap: 40px; padding: 26px 0 22px; }
    .block-label { margin: 0 0 6px; color: #64748b; font-size: 10px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase; }
    .client-name { margin: 0 0 4px; font-size: 15px; font-weight: 700; }
    .meta-lines { color: #475569; font-size: 12px; line-height: 1.6; }
    .dates { min-width: 220px; }
    .date-row { display: flex; justify-content: space-between; gap: 20px; padding: 5px 0; border-bottom: 1px solid #e2e8f0; }
    .date-row:last-child { border-bottom: 0; }
    .date-row span { color: #64748b; }
    .date-row strong { font-weight: 600; }
    table.items { width: 100%; border-collapse: collapse; margin: 6px 0 20px; }
    table.items th { padding: 9px 10px; background: #f8fafc; border-bottom: 1px solid #cbd5e1; text-align: left; color: #475569; font-size: 10px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; }
    table.items td { padding: 11px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    table.items .index { width: 34px; color: #94a3b8; }
    .num { text-align: right; white-space: nowrap; }
    .totals { display: flex; justify-content: flex-end; margin-bottom: 26px; }
    .totals-box { width: 300px; }
    .total-row { display: flex; justify-content: space-between; gap: 20px; padding: 6px 0; color: #475569; }
    .total-row strong { color: #0f172a; font-weight: 600; }
    .total-row.grand { margin-top: 6px; padding-top: 12px; border-top: 2px solid #0f172a; color: #0f172a; font-size: 16px; font-weight: 800; }
    .total-row.grand strong { font-size: 18px; }
    .notes { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; padding-top: 20px; border-top: 1px solid #e2e8f0; }
    .notes h3 { margin: 0 0 5px; font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: #64748b; }
    .notes p { margin: 0; color: #475569; font-size: 12px; line-height: 1.6; }
    .foot { margin-top: 34px; padding-top: 14px; border-top: 1px solid #e2e8f0; text-align: center; color: #94a3b8; font-size: 10.5px; }
    @media print {
      body { padding: 0; }
      .sheet { max-width: none; }
      .foot { position: running(footer); }
    }
    @page { size: A4; margin: 16mm; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div>
        <div class="brand-name">${escapeHtml(company)}</div>
        <div class="brand-meta">${contactLines.map(multiline).join('<br />')}</div>
      </div>
      <div class="doc-title">
        <h1>${escapeHtml(title)}</h1>
        <div class="doc-number">${escapeHtml(document.number)}</div>
        <span class="status">${escapeHtml(statusLabel(document.status))}</span>
      </div>
    </div>

    <div class="meta">
      <div>
        <p class="block-label">${isQuotation ? 'Prepared for' : 'Billed to'}</p>
        <p class="client-name">${escapeHtml(document.client_name)}</p>
        <div class="meta-lines">${clientDetails.map(multiline).join('<br />')}</div>
      </div>
      <div class="dates">
        <div class="date-row"><span>Issue date</span><strong>${escapeHtml(
          formatDate(document.issue_date)
        )}</strong></div>
        ${
          document.valid_until
            ? `<div class="date-row"><span>${isQuotation ? 'Valid until' : 'Due date'}</span><strong>${escapeHtml(
                formatDate(document.valid_until)
              )}</strong></div>`
            : ''
        }
        <div class="date-row"><span>Currency</span><strong>${escapeHtml(currency)}</strong></div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th class="index">#</th>
          <th>Description</th>
          <th class="num">Qty</th>
          <th class="num">Unit price</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals">
      <div class="totals-box">${totals}</div>
    </div>

    ${
      document.notes || document.terms
        ? `<div class="notes">
            <div><h3>Notes</h3><p>${multiline(document.notes) || '—'}</p></div>
            <div><h3>Terms &amp; conditions</h3><p>${multiline(document.terms) || '—'}</p></div>
          </div>`
        : ''
    }

    <div class="foot">
      ${escapeHtml(company)} · Generated by Disafrika Accounts
    </div>
  </div>
</body>
</html>`;
}

export function printDocument(document, settings) {
  const win = window.open('', '_blank', 'width=900,height=760');
  if (!win) {
    window.alert('Please allow pop-ups for this site to print.');
    return;
  }
  win.document.open();
  win.document.write(documentHtml(document, settings));
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

export function downloadDocument(document, settings) {
  const blob = new Blob([documentHtml(document, settings)], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = `${document.number}.html`;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
