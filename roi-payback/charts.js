'use strict';

function renderRecoveryChart(container, total, horizon) {
  if (!total.cost) {
    container.innerHTML = '<p class="empty">所选日期内没有广告消耗</p>';
    return;
  }
  const width = Math.max(300, container.clientWidth);
  const height = 230, left = 54, right = width - 48, top = 22, bottom = 196;
  const points = checkpoints.filter(day => day <= horizon).map((day, i) => ({
    day, amount: total.values[i], rate: total.values[i] * 100 / total.cost
  }));
  const max = Math.max(100, ...points.map(point => point.rate));
  const step = max <= 160 ? 25 : Math.pow(10, Math.floor(Math.log10(max))) / 2;
  const limit = Math.ceil((max + step * .15) / step) * step;
  const x = day => left + (right - left) * (day - 1) / (horizon - 1);
  const y = rate => bottom - (bottom - top) * rate / limit;
  const grid = [];
  for (let value = 0; value <= limit; value += step) {
    if (value === 100) continue;
    grid.push(`<path d="M${left} ${y(value)} H${right}" stroke="#ebeef5"/><text x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${Math.round(value)}%</text>`);
  }
  const last = points.at(-1);
  const outline = points.map(p => `${x(p.day)},${y(p.rate)}`).join(' ');
  const segments = points.slice(1).map((p, i) => {
    const prev = points[i];
    const dash = p.day - prev.day > 1 ? 'stroke-dasharray="6 4"' : '';
    return `<path d="M${x(prev.day)} ${y(prev.rate)} L${x(p.day)} ${y(p.rate)}" stroke="#2b75fb" stroke-width="2.5" ${dash}/>`;
  });
  const days = horizon === 7 ? [1,2,3,4,5,6,7] : horizon === 14 ? [1,3,5,7,14] : [1,3,7,14,30];
  const ticks = days.map(day => `<text x="${x(day)}" y="218" text-anchor="middle">D${day}</text>`);
  const circles = points.map((p, i) => `<g tabindex="0" role="img" aria-label="D${p.day} 回收率 ${percent(p.amount,total.cost)}" data-point="${i}"><circle cx="${x(p.day)}" cy="${y(p.rate)}" r="4" stroke="#2b75fb" stroke-width="2" fill="white"/><circle cx="${x(p.day)}" cy="${y(p.rate)}" r="10" fill="transparent"/></g>`);
  container.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="D1 到 D${horizon} 累计回收率">
    ${grid.join('')}<polygon points="${left},${bottom} ${outline} ${right},${bottom}" fill="#eaf3ff" opacity=".66"/>
    <path d="M${left} ${y(100)} H${right}" stroke="#9c7836" stroke-dasharray="5 4"/>
    <text x="${left-8}" y="${y(100)+4}" text-anchor="end">100%</text>
    ${segments.join('')}${ticks.join('')}${circles.join('')}
    <text x="${right}" y="${Math.max(13, y(last.rate)-12)}" text-anchor="middle">${percent(last.amount,total.cost)}</text>
    </svg><div class="chart-tip" hidden></div>`;
  const tip = container.querySelector('.chart-tip');
  for (const mark of container.querySelectorAll('[data-point]')) {
    function show() {
      const p = points[Number(mark.dataset.point)];
      tip.textContent = `D${p.day} · ${currency(p.amount)} · ${percent(p.amount,total.cost)}`;
      tip.hidden = false;
      tip.style.left = Math.max(3, Math.min(x(p.day) - 65, width - tip.offsetWidth - 3)) + 'px';
      tip.style.top = (y(p.rate) > 65 ? y(p.rate) - 38 : y(p.rate) + 12) + 'px';
    }
    mark.onpointerenter = mark.onfocus = mark.onclick = show;
    mark.onpointerleave = mark.onblur = () => { tip.hidden = true; };
  }
}
