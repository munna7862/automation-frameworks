import { BasePage } from '@automationframeworks/playwright-utils';
import { Locator } from '@playwright/test';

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
    await this.doClick(this.btnMobileMenu, 'Clicking the mobile navigation menu button');
  }

  /** True when the document is wider than the viewport (sideways scrolling). */
  public async hasHorizontalScroll(): Promise<boolean> {
    return await this.page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
  }
}
