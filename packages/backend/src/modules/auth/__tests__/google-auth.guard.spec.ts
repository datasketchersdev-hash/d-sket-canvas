import { ServiceUnavailableException, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleAuthGuard } from '../guards/google-auth.guard';
import { GoogleOAuthStateService } from '../google-oauth-state.service';

describe('Google OAuth configuration guard', () => {
  it.each([{}, { 'oauth.google.clientId': 'test-client' }])(
    'fails clearly before redirecting with incomplete configuration',
    async values => {
      const config = new ConfigService(values);
      const guard = new GoogleAuthGuard(config, {} as GoogleOAuthStateService);
      await expect(guard.canActivate({} as ExecutionContext)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    },
  );
});
