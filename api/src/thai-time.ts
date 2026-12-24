const zone = { timeZone: 'Asia/Bangkok' } as const;

export const thaiDate = (day: string) => new Date(`${day}T00:00:00+07:00`).toLocaleDateString('th-TH', { ...zone, dateStyle: 'medium' });
export const thaiDateTime = (at: Date | string) => `${new Date(at).toLocaleString('th-TH', { ...zone, dateStyle: 'medium', timeStyle: 'short' })} น.`;
export const bangkokDay = (at: Date) => at.toLocaleDateString('sv-SE', zone); // YYYY-MM-DD
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
