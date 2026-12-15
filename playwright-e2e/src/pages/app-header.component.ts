import { BasePage } from '@automationframeworks/playwright-utils';
import { expect, Locator } from '@playwright/test';

/** The shared top navigation bar, including its mobile (≤ 768 px) collapsed menu. */
export class AppHeaderComponent extends BasePage {
  private get btnMobileMenu(): Locator {
    return this.page.locator('#mobile-menu-toggle');
  }

  private get navLinks(): Locator {
    return this.page.locator('header.glass-nav nav.nav-links');
  }

  private navLink(name: string): Locator {
    return this.navLinks.getByRole('link', { name, exact: true });
  }

  public async isMobileMenuButtonVisible(): Promise<boolean> {
    return await this.btnMobileMenu.isVisible();
  }

  public async areNavLinksVisible(): Promise<boolean> {
    return await this.navLinks.isVisible();
  }

  public async isNavLinkVisible(name: string): Promise<boolean> {
    return await this.navLink(name).isVisible();
  }

  public async getMobileMenuExpanded(): Promise<string | null> {
    return await this.btnMobileMenu.getAttribute('aria-expanded');
  }

  public async toggleMobileMenu(): Promise<void> {
    // Not doClick: BasePage.doClick first opens a closed mobile menu itself
    // (ensureNavElementVisible), so clicking the toggle through it would close it again.
    await this.logMessage('INFO', 'Clicking the mobile navigation menu button');
    await this.btnMobileMenu.click();
  }

  /** Waits for React to re-render the button's aria-expanded after a toggle. */
  public async waitForMobileMenuExpanded(expanded: boolean): Promise<void> {
    await expect(this.btnMobileMenu).toHaveAttribute('aria-expanded', String(expanded), {
      timeout: 5000
    });
  }

  /** True when the document is wider than the viewport (sideways scrolling). */
  public async hasHorizontalScroll(): Promise<boolean> {
    return await this.page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
  }
}
