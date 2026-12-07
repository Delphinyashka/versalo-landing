import type { Page } from '@playwright/test';

export const VALID = { name: 'Ana Silva', email: 'ana@example.com' };

/** A unique address per call, so tests never collide in the shared test database. */
export function uniqueEmail(tag: string): string {
  return `${tag}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@example.com`;
}

export async function fillAndSubmit(page: Page, name: string, email: string): Promise<void> {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Start free trial' }).click();
}

export async function generateLeadPushes(page: Page): Promise<unknown[]> {
  return page.evaluate(() =>
    ((window as unknown as { dataLayer?: Array<Record<string, unknown>> }).dataLayer ?? []).filter(
      (entry) => entry && entry.event === 'generate_lead',
    ),
  );
}
