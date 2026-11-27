import { test, expect } from '@playwright/test';

test('extension attributes on html do not break hydration or demo interaction', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /hydrat/i.test(message.text())) errors.push(message.text());
  });
  await page.addInitScript(() => {
    const addExtensionAttributes = () => {
      if (!document.documentElement) return false;
      document.documentElement.setAttribute('crxlauncher', '');
      document.documentElement.setAttribute('crxlauncher-bridged', '');
      return true;
    };
    if (!addExtensionAttributes()) {
      const observer = new MutationObserver(() => {
        if (addExtensionAttributes()) observer.disconnect();
      });
      observer.observe(document, { childList: true });
    }
  });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  await expect(page.locator('html')).toHaveAttribute('crxlauncher', '');
  await expect(page.locator('html')).toHaveAttribute('crxlauncher-bridged', '');
  await page.getByRole('button', { name: 'اكتشف عيادتك مع وصال' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'إغلاق المعاينة' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(errors).toEqual([]);
});

async function settlePageMotion(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const section of document.querySelectorAll('main > section')) {
      section.scrollIntoView({ behavior: 'instant' });
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await expect(page.locator('.hero-copy')).toBeInViewport();
}

test('Arabic landing and demo support the appointment workflow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && /hydrat/i.test(message.text())) errors.push(message.text()); });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('اهتمامك للمريض');
  await page.getByRole('button', { name: 'اكتشف عيادتك مع وصال' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'المرضى', exact: true }).click();
  const search = dialog.getByRole('textbox', { name: 'ابحث عن مريض' });
  await search.pressSequentially('سارة', { delay: 60 });
  await expect(search).toHaveValue('سارة');
  await expect(dialog.locator('.patient-row')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'موعد جديد', exact: true }).click();
  await dialog.getByLabel('اسم المريض').fill('عمر تجربة');
  await dialog.getByLabel('وقت الموعد').fill('11:15');
  await dialog.getByRole('button', { name: 'إضافة الموعد', exact: true }).click();
  await expect(dialog.locator('.patient-row')).toHaveCount(5);
  await expect(dialog.getByRole('status')).toContainText('تمت إضافة الموعد');
  await dialog.getByRole('button', { name: 'السجلات الطبية', exact: true }).click();
  await expect(dialog.locator('.record-item')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await page.getByRole('button', { name: 'هل النظام جاهز لاستخدام بيانات مرضى حقيقية؟' }).click();
  await expect(page.locator('#faq-3')).toBeVisible();
  expect(errors).toEqual([]);
});

test('mobile navigation, dialog and page fit a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  await page.getByRole('button', { name: 'فتح القائمة' }).click();
  await page.getByRole('navigation', { name: 'القائمة الرئيسية' }).getByRole('link', { name: 'المميزات', exact: true }).click();
  await expect(page.getByRole('button', { name: 'فتح القائمة' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await settlePageMotion(page);
  await page.screenshot({ path: 'artifacts/mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'جرّب وصال', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/mobile-demo.png' });
});

test('desktop presentation fits the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  await settlePageMotion(page);
  await expect(page.locator('.skull-image')).toBeVisible();
  expect(await page.locator('.skull-image').evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  const badge = await page.locator('.hero-badge').boundingBox();
  const headline = await page.getByRole('heading', { level: 1 }).boundingBox();
  expect(badge && headline && badge.y + badge.height < headline.y).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/desktop.png', fullPage: true });
});

test('anatomical visual supports pointer, pause and scan controls', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  const scene = page.locator('.clinical-visual');
  await scene.hover({ position: { x: 80, y: 110 } });
  await expect(scene).not.toHaveCSS('--tilt-x', '0deg');
  await page.getByRole('button', { name: 'إيقاف حركة الجمجمة' }).click();
  await expect(scene).toHaveClass(/is-paused/);
  await expect(page.locator('.skull-image')).toHaveCSS('animation-play-state', 'paused');
  await page.getByRole('button', { name: 'تبديل تأثير الأشعة' }).click();
  await expect(scene).toHaveClass(/is-scan/);
  await page.getByRole('button', { name: 'تشغيل حركة الجمجمة' }).click();
  await expect(scene).not.toHaveClass(/is-paused/);
  const heartImage = page.locator('.heart-art-image img');
  await expect(heartImage).toHaveCSS('animation-play-state', 'paused');
  await page.locator('.heart-art').scrollIntoViewIfNeeded();
  await expect(heartImage).toHaveCSS('animation-play-state', 'running');
  await page.getByRole('button', { name: 'إيقاف حركة القلب' }).click();
  await expect(heartImage).toHaveCSS('animation-play-state', 'paused');
  await page.getByRole('button', { name: 'تشغيل حركة القلب' }).click();
  await expect(heartImage).toHaveCSS('animation-play-state', 'running');
  expect(await heartImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  await page.locator('#how').screenshot({ path: 'artifacts/medical-workflow.png', animations: 'disabled' });
  await page.locator('.cta-section').scrollIntoViewIfNeeded();
  await expect(heartImage).toHaveCSS('animation-play-state', 'paused');
  await expect(page.locator('.cta-medical-art')).toHaveAttribute('data-art-in-view', 'true');
  await expect(page.locator('.stethoscope-image')).toBeVisible();
  await page.locator('.cta-section').screenshot({ path: 'artifacts/medical-cta.png', animations: 'disabled' });
});

test('reduced motion preference keeps content visible and disables movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--scroll-progress') !== '');
  await expect(page.locator('.skull-image')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.hero-copy h1')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.feature-card').first()).toHaveCSS('opacity', '1');
  await expect(page.locator('.heart-art-image img')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.molecule-structure')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.stethoscope-image')).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'اكتشف عيادتك مع وصال' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'إغلاق المعاينة' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
});
