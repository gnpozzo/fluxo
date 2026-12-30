const PREVIEW_COUNT = 4;
const COLORS = ['#1d195d', '#4338ca', '#197354', '#565a75', '#b80d3f', '#2563eb', '#8b5cf6'];

export function renderCategoryBreakdown(legend, categories, { formatMoney, empty, filters }) {
  const escape = App.Utils.escapeHtml;
  const ranked = Array.from(categories, ([name, total]) => ({ name, total }))
    .filter(category => category.total > 0)
    .sort((a, b) => b.total - a.total);
  const total = ranked.reduce((sum, category) => sum + category.total, 0);
  const hasMore = ranked.length > PREVIEW_COUNT;
  legend.dataset.expanded = String(hasMore && legend.dataset.expanded === 'true');

  if (!total) {
    legend.innerHTML = `<p class="category-breakdown-empty">${escape(empty)}</p>`;
    return;
  }

  const rows = ranked.map((category, index) => ({
    name: category.name,
    share: category.total / total * 100,
    amount: formatMoney(category.total),
    color: COLORS[index % COLORS.length]
  }));
  const segments = rows.slice(0, PREVIEW_COUNT);
  if (hasMore) {
    segments.push({ share: rows.slice(PREVIEW_COUNT).reduce((sum, row) => sum + row.share, 0), color: '#b80d3f' });
  }

  legend.innerHTML = `
    <div class="category-breakdown-strip" aria-hidden="true">
      ${segments.map(({ share, color }) => `<span style="flex-grow:${share};background:${color}"></span>`).join('')}
    </div>
    ${rows.map(({ name, share, amount, color }, index) => {
      const percent = share.toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
      return `
        <div class="fintech-legend-item category-breakdown-row${index >= PREVIEW_COUNT ? ' category-breakdown-extra' : ''}"
             aria-description="${escape(percent + ' · ' + amount)}">
          <span class="category-breakdown-label">
            <span class="fintech-legend-dot" style="background:${color}"></span>
            <span>${escape(name)} <span class="category-breakdown-percent">· ${percent}</span></span>
          </span>
          <span class="category-breakdown-amount">${escape(amount)}</span>
          <span class="category-breakdown-track" aria-hidden="true"><span style="width:${share}%;background:${color}"></span></span>
        </div>`;
    }).join('')}
    ${hasMore ? '<button type="button" class="btn btn-outline btn-sm category-breakdown-toggle"></button>' : ''}`;
  filters.legend(legend, rows.map(row => row.name), 'categoria');

  const toggle = legend.querySelector('.category-breakdown-toggle');
  if (toggle) {
    const sync = () => {
      const expanded = legend.dataset.expanded === 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      toggle.textContent = expanded ? 'Mostrar menos' : 'Ver todas las categorías';
    };
    toggle.onclick = () => {
      legend.dataset.expanded = String(legend.dataset.expanded !== 'true');
      sync();
    };
    sync();
  }
}
