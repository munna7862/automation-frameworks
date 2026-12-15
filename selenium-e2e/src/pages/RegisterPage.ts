import { By } from 'selenium-webdriver';
import { BasePage } from '@core/base/base.page';
import { envConfig } from '@config/env.config';

export class RegisterPage extends BasePage {
  public async open(): Promise<void> {
    await this.driver.get(new URL('/register', envConfig.baseUrl).href);
  }

  public async register(fullName: string, username: string, password: string): Promise<void> {
    await this.doEnterText(
      By.xpath('//label[normalize-space()="Full Name"]/following-sibling::input'),
      fullName,
      'Entering full name'
    );
    await this.doEnterText(
      By.xpath('//label[normalize-space()="Username"]/following-sibling::input'),
      username,
      'Entering username'
    );
    await this.doEnterText(
      By.xpath('//label[normalize-space()="Password"]/following-sibling::input'),
      password,
      'Entering test password'
    );
    await this.doEnterText(
      By.xpath('//label[normalize-space()="Confirm Password"]/following-sibling::input'),
      password,
      'Confirming test password'
    );
    await this.doClick(By.css('form.auth-form button[type="submit"]'), 'Creating test account');
  }
}
