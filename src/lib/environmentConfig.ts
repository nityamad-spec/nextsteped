import type { Json } from '@/integrations/supabase/types';
const sensitive = /^(password|secret|api_key|apikey|access_token|refresh_token|token|authorization|client_secret|private_key|x-api-key)$/i;
export function assertSafeConfig(value: unknown): void {
 if (Array.isArray(value)) { value.forEach(assertSafeConfig); return; }
 if (value && typeof value === 'object') for (const [key,item] of Object.entries(value)) {
  if (sensitive.test(key) && item != null) throw new Error('Use secret references, not credential values, in configuration.');
  assertSafeConfig(item);
 }
}
export function parseConfig(text: string): Json | null {
 if (!text.trim()) return null;
 const value: unknown = JSON.parse(text);
 if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Configuration must be a JSON object.');
 assertSafeConfig(value); return value as Json;
}
export function externalTemplateAvailable(category: string, templateId: string, scopeKey: string, existing: {template_id: string; scopeKey: string; id: string}[], editingId?: string): boolean {
 return category !== 'external' || !existing.some(e => e.id !== editingId && e.template_id === templateId && e.scopeKey === scopeKey);
}
export function optionalPositiveInteger(value: string, maximum?: number): number | null {
 if (!value.trim()) return null;
 const number = Number(value);
 if (!Number.isInteger(number) || number <= 0 || (maximum !== undefined && number > maximum)) throw new Error(maximum ? `Enter a whole number between 1 and ${maximum}.` : 'Enter a positive whole number.');
 return number;
}
