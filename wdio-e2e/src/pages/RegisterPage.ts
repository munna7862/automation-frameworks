import { BasePage } from '@core/base/base.page';
import { envConfig } from '@config/env.config';

export class RegisterPage extends BasePage {
  public async open(): Promise<void> {
    await browser.url(new URL('/register', envConfig.baseUrl).href);
  }

  public async register(fullName: string, username: string, password: string): Promise<void> {
    await this.doEnterText(
      $('//label[normalize-space()="Full Name"]/following-sibling::input'),
      fullName,
      'Entering full name'
    );
    await this.doEnterText(
      $('//label[normalize-space()="Username"]/following-sibling::input'),
      username,
      'Entering username'
    );
    await this.doEnterText(
      $('//label[normalize-space()="Password"]/following-sibling::input'),
      password,
      'Entering test password'
    );
    await this.doEnterText(
      $('//label[normalize-space()="Confirm Password"]/following-sibling::input'),
      password,
      'Confirming test password'
    );
    await this.doClick($('form.auth-form button[type="submit"]'), 'Creating test account');
  }
}
