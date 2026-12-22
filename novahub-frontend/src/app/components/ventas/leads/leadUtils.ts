import type { LeadSource } from '../../../services/business-leads.service';

/** Mensaje legible de un error de la API para mostrar en un aviso. */
export const failure = (error: unknown): string => {
  const data = (error as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return (Array.isArray(data) ? String(data[0]) : data?.toString?.()) || (error as Error)?.message || 'No se pudo completar la acción.';
};

/** Minúsculas y sin acentos, para reconocer encabezados escritos de varias formas. */
export const plain = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export const SOURCE_WORDS: Record<string, LeadSource> = {
  referido: 'REFERRAL', referencia: 'REFERRAL', recomendado: 'REFERRAL', redes: 'SOCIAL', 'redes sociales': 'SOCIAL', social: 'SOCIAL', instagram: 'SOCIAL', facebook: 'SOCIAL', linkedin: 'SOCIAL',
  evento: 'EVENT', feria: 'EVENT', visita: 'WALK_IN', 'en frio': 'COLD', frio: 'COLD', 'contacto en frio': 'COLD', web: 'WEB', 'sitio web': 'WEB', otro: 'OTHER',
};

export const parseMoney = (raw: string): { amount: number | null; currency?: string } => {
  const text = raw.trim();
  if (!text) return { amount: null };
  const currency = /c\$|nio|c[oó]rdoba/i.test(text) ? 'NIO' : /usd|\$|d[oó]lar/i.test(text) ? 'USD' : undefined;
  const amount = Number(text.replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return { amount: Number.isFinite(amount) ? amount : null, ...(currency ? { currency } : {}) };
};
