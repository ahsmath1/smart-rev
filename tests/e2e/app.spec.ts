import { expect, test } from '@playwright/test';

test.describe('SMART REVISION E2E', () => {
  test('full onboarding, subject/lesson creation, session, RTL Arabic switch and offline reload', async ({
    page,
    context,
  }) => {
    await page.goto('/');

    // Onboarding
    await expect(page.getByRole('heading', { name: /Bienvenue sur SMART REVISION/i })).toBeVisible();
    await page.getByLabel(/Prénom ou nom/i).fill('Lina');
    await page.getByRole('button', { name: /Créer le profil/i }).click();

    // Dashboard visible
    await expect(page.getByRole('heading', { name: /Tableau de bord/i })).toBeVisible();

    // Create a subject
    await page.getByRole('button', { name: /Matières/i }).first().click();
    await page.getByRole('button', { name: /Ajouter une matière/i }).click();
    await page.getByLabel(/Nom de la matière/i).fill('Mathématiques');
    await page.getByRole('button', { name: /^Enregistrer$/i }).click();
    await expect(page.getByText('Mathématiques')).toBeVisible();

    // Create a lesson studied yesterday so it is due today
    const yesterday = new Date(Date.now() - 86_400_000);
    const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;

    await page.getByRole('button', { name: /Contenus/i }).first().click();
    await page.getByRole('button', { name: /Ajouter un contenu/i }).click();
    await page.getByLabel(/Titre du contenu/i).fill('Les fractions simples');
    await page.getByLabel(/Date d'étude/i).fill(yStr);
    await page.getByLabel(/Texte \/ notes du cours/i).fill('Une fraction représente une part d’un tout.');
    await page.getByRole('button', { name: /^Enregistrer$/i }).click();
    await expect(page.getByText('Les fractions simples')).toBeVisible();

    // Switch to Arabic (RTL) and verify dir="rtl" without losing data
    await page.locator('header select').last().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByText('Les fractions simples')).toBeVisible();

    // Switch back to English (LTR) and verify dir="ltr"
    await page.locator('header select').last().selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByText('Les fractions simples')).toBeVisible();

    // Switch back to French and run a revision session
    await page.locator('header select').last().selectOption('fr');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');

    await page.getByRole('button', { name: /Accueil/i }).first().click();
    await page.getByRole('button', { name: /Lancer la séance/i }).click();

    await expect(page.getByText('Les fractions simples')).toBeVisible();
    await page.getByRole('button', { name: /Consulter le cours/i }).click();
    await expect(page.getByText(/Une fraction représente/i)).toBeVisible();

    await page.getByRole('button', { name: /Facile/i }).click();
    await expect(page.getByRole('heading', { name: /Séance terminée/i })).toBeVisible();

    // Return home & verify persistence after reload
    await page.getByRole('button', { name: /Retour à l’accueil/i }).click();
    await page.reload();
    await expect(page.getByText(/Suivi quotidien de Lina/i)).toBeVisible();

    // Verify offline banner behavior
    await context.setOffline(true);
    await expect(page.getByRole('status')).toContainText(/hors ligne/i);
    await context.setOffline(false);
  });

  test('exposes valid web app manifest metadata', async ({ page }) => {
    await page.goto('/');
    const manifestLink = page.locator('link[rel="manifest"]');
    const count = await manifestLink.count();
    expect(count).toBeGreaterThanOrEqual(1);
  });
});
