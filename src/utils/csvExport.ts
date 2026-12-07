/**
 * Safe CSV export utility with UTF-8 BOM and formula-injection neutralization.
 * Neutralizes cells starting with =, +, -, @, \t, or \r to prevent spreadsheet execution.
 */
function sanitizeCsvCell(raw: unknown): string {
  if (raw === null || raw === undefined) return '""';
  let str = String(raw);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  const escaped = str.replace(/"/g, '""').replace(/\r\n|\r|\n/g, ' ');
  return `"${escaped}"`;
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: unknown[][]
): void {
  const safeName = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  const lines = [
    headers.map(sanitizeCsvCell).join(';'),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(';')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', safeName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatFirestoreDate(val: unknown): string {
  if (!val) return '—';
  if (typeof val === 'string') return val.slice(0, 10);
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toLocaleDateString('fr-FR');
  }
  if (val instanceof Date) return val.toLocaleDateString('fr-FR');
  return '—';
}
