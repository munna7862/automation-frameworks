import { By } from 'selenium-webdriver';
import { BasePage } from '@core/base/base.page';

export class BookDetailPage extends BasePage {
  public async getTitle(): Promise<string> {
    return this.doGetText(By.id('book-detail-title'), 'Reading book title');
  }

  public async getAuthor(): Promise<string> {
    return this.doGetText(By.id('book-detail-author'), 'Reading book author');
  }

  public async getPrice(): Promise<string> {
    return this.doGetText(By.id('book-detail-price'), 'Reading book price');
  }

  public async getDescription(): Promise<string> {
    return this.doGetText(By.id('book-detail-description'), 'Reading book description');
  }
}
