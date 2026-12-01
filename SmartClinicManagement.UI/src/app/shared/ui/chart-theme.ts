import { ChartOptions } from 'chart.js';

// Shared Chart.js styling: thin marks, recessive grid/axes, text in text inks
// (never series colours), hover tooltips on by default.
//
// Categorical order (validated: lightness band, chroma, CVD separation):
//   1 teal #0d9488 · 2 violet #7c3aed · 3 amber #f59e0b
// Amber is below 3:1 contrast on white, so any chart using it also ships
// a table view with the same numbers.
export const SERIES = ['#0d9488', '#7c3aed', '#f59e0b'] as const;
export const PRIMARY = '#0d9488';
export const PRIMARY_FILL = 'rgba(13, 148, 136, .12)';

const INK = '#334155';
const MUTED = '#64748b';
const GRID = '#eef2f6';

const tooltip = {
  backgroundColor: '#0f172a',
  titleColor: '#fff',
  bodyColor: '#e2e8f0',
  padding: 10,
  cornerRadius: 10,
  boxPadding: 4,
  titleFont: { family: 'Inter', weight: 600 as const, size: 12 },
  bodyFont: { family: 'Inter', size: 12 },
  displayColors: true
};

const axisTicks = { color: MUTED, font: { family: 'Inter', size: 11 } };

export function barOptions(opts: { horizontal?: boolean; stacked?: boolean; legend?: boolean; money?: boolean } = {}): ChartOptions<'bar'> {
  const valueAxis = {
    beginAtZero: true,
    stacked: !!opts.stacked,
    grid: { color: GRID },
    border: { display: false },
    ticks: { ...axisTicks, precision: 0, callback: opts.money ? (v: any) => compactNumber(+v) : undefined }
  };
  const catAxis = {
    stacked: !!opts.stacked,
    grid: { display: false },
    border: { color: '#e2e8f0' },
    ticks: { ...axisTicks, autoSkip: true, maxRotation: 0 }
  };

  return {
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: opts.horizontal ? 'y' : 'x',
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 700, easing: 'easeOutQuart' },
    plugins: {
      legend: {
        display: !!opts.legend,
        position: 'top',
        align: 'end',
        labels: { color: INK, usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, font: { family: 'Inter', size: 12 } }
      },
      tooltip
    },
    scales: opts.horizontal ? { x: valueAxis, y: catAxis } as any : { x: catAxis, y: valueAxis } as any
  };
}

export function lineOptions(money = false): ChartOptions<'line'> {
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 800, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...tooltip,
        callbacks: money ? { label: ctx => ` ${Number(ctx.parsed.y).toLocaleString()}` } : {}
      }
    },
    elements: {
      line: { borderWidth: 2, cubicInterpolationMode: 'monotone' },
      point: { radius: 0, hoverRadius: 5, hitRadius: 12, hoverBorderWidth: 2, hoverBackgroundColor: '#fff' }
    },
    scales: {
      x: { grid: { display: false }, border: { color: '#e2e8f0' }, ticks: { ...axisTicks, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
      y: { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: { ...axisTicks, callback: (v: any) => compactNumber(+v) } }
    }
  };
}

// Bar dataset with 4px rounded data-ends and a 2px gap between bars.
export function barDataset(label: string, data: number[], color: string, stacked = false) {
  return {
    label,
    data,
    backgroundColor: color,
    hoverBackgroundColor: color,
    borderRadius: stacked ? 0 : 4,
    borderSkipped: 'start' as const,
    borderColor: '#fff',
    borderWidth: stacked ? { right: 2, top: 2 } as any : 0,
    maxBarThickness: 28,
    categoryPercentage: .8,
    barPercentage: .9
  };
}

export function compactNumber(v: number): string {
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(1).replace(/\.0$/, '') + 'k';
  return `${v}`;
}
