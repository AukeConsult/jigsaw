/** What a price in cents is, written for the language and the currency (`4900` and `NOK` in Norwegian: kr 49,00). */
export function priceText(cents: number, currency: string, language: string): string {
  try {
    return new Intl.NumberFormat(language, { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}
