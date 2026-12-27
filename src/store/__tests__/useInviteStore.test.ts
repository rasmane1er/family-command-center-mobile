import { inviteCodeFromUrl } from '../useInviteStore';

describe('inviteCodeFromUrl', () => {
  it('reads the code from an invite link', () => {
    expect(inviteCodeFromUrl('familycommandcenter://invite?code=ab12cd34')).toBe('AB12CD34');
    expect(inviteCodeFromUrl('familycommandcenter://invite/?x=1&code=AB12CD34')).toBe('AB12CD34');
  });

  it('ignores other links and malformed codes', () => {
    expect(inviteCodeFromUrl(null)).toBeNull();
    expect(inviteCodeFromUrl('familycommandcenter://apple-auth?code=AB12CD34')).toBeNull();
    expect(inviteCodeFromUrl('familycommandcenter://invite?code=AB12CD345')).toBeNull();
    expect(inviteCodeFromUrl('exp+app://expo-development-client/?url=http%3A%2F%2Flocalhost')).toBeNull();
  });
});
