import { Locator, Page } from '@playwright/test';

/** What the focused element looked like after one key press. */
export interface FocusStop {
  /** Tag, id and visible text, for readable failure messages. */
  label: string;
  /** Outline or box-shadow is drawn while the element has keyboard focus. */
  hasVisibleIndicator: boolean;
  /** The element follows the previous stop in document order (or precedes it for Shift+Tab). */
  inDocumentOrder: boolean;
  /** Focus did not move: the same element still has it after the press. */
  sameAsPrevious: boolean;
}

export interface TabOptions {
  /** Use Shift+Tab instead of Tab. */
  reverse?: boolean;
  /** Give up after this many presses. */
  maxPresses?: number;
}

/**
 * Moves focus with the keyboard only (Sprint 10.2, US-AF-1021) and records each stop, so a
 * test can assert the target is reachable, the tab order is logical and focus is visible.
 */
export class KeyboardNavigator {
  constructor(private readonly page: Page) {}

  /** Presses Tab (or Shift+Tab) until `target` has focus and returns every stop on the way. */
  public async tabTo(target: Locator, options: TabOptions = {}): Promise<FocusStop[]> {
    const { reverse = false, maxPresses = 40 } = options;
    const stops: FocusStop[] = [];
    for (let i = 0; i < maxPresses; i++) {
      stops.push(await this.press(reverse));
      if (await this.isFocused(target)) return stops;
    }
    throw new Error(
      `Keyboard focus never reached the target after ${maxPresses} ${
        reverse ? 'Shift+Tab' : 'Tab'
      } presses. Stops: ${stops.map((s) => s.label).join(' > ')}`
    );
  }

  /** Presses Tab once and returns where focus landed. */
  public async press(reverse = false): Promise<FocusStop> {
    await this.page.evaluate(() => {
      (window as unknown as { __kbPrev?: Element | null }).__kbPrev = document.activeElement;
    });
    await this.page.keyboard.press(reverse ? 'Shift+Tab' : 'Tab');
    return await this.page.evaluate((isReverse) => {
      const el = document.activeElement as HTMLElement | null;
      const prev = (window as unknown as { __kbPrev?: Element | null }).__kbPrev ?? null;
      if (!el || el === document.body) {
        return {
          label: 'body',
          hasVisibleIndicator: false,
          inDocumentOrder: true,
          sameAsPrevious: false
        };
      }
      const style = getComputedStyle(el);
      const outline = style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
      const auto = style.outlineStyle === 'auto';
      const shadow = style.boxShadow !== 'none' && style.boxShadow !== '';
      let inDocumentOrder = true;
      if (prev && prev !== document.body && prev !== el) {
        const pos = prev.compareDocumentPosition(el);
        inDocumentOrder = isReverse
          ? Boolean(pos & Node.DOCUMENT_POSITION_PRECEDING)
          : Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING);
      }
      const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('name') || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 30);
      return {
        label: `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${text ? ` "${text}"` : ''}`,
        hasVisibleIndicator: outline || auto || shadow,
        inDocumentOrder,
        sameAsPrevious: prev === el
      };
    }, reverse);
  }

  /** Types into whatever has focus, one key at a time, like a person would. */
  public async type(text: string): Promise<void> {
    await this.page.keyboard.type(text);
  }

  public async activate(key: 'Enter' | 'Space'): Promise<void> {
    await this.page.keyboard.press(key === 'Space' ? ' ' : 'Enter');
  }

  public async isFocused(target: Locator): Promise<boolean> {
    return await target
      .first()
      .evaluate((el) => el === document.activeElement)
      .catch(() => false);
  }

  /**
   * Tabs forward `presses` times from the current element and returns the element that
   * kept focus after a Tab press (a keyboard trap), or null when focus always moved on.
   */
  public async findTrap(presses: number): Promise<string | null> {
    for (let i = 0; i < presses; i++) {
      const stop = await this.press();
      if (stop.sameAsPrevious) return stop.label;
    }
    return null;
  }
}
