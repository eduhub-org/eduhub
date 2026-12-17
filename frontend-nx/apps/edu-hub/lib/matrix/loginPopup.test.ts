import { matrixLoginPopupUrl, openMatrixLoginPopup } from './loginPopup';

describe('matrixLoginPopupUrl', () => {
  it('marks the login page as running in the popup', () => {
    expect(matrixLoginPopupUrl('/matrix/login?returnTo=%2Fcourse%2F7')).toBe('/matrix/login?returnTo=%2Fcourse%2F7&popup=1');
    expect(matrixLoginPopupUrl('/matrix/login')).toBe('/matrix/login?popup=1');
  });
});

describe('openMatrixLoginPopup', () => {
  afterEach(() => jest.restoreAllMocks());

  it('opens the login page in a popup window', () => {
    const focus = jest.fn();
    const open = jest.spyOn(window, 'open').mockReturnValue({ focus } as unknown as Window);
    expect(openMatrixLoginPopup('/matrix/login?returnTo=%2Fcourse%2F7')).toBe(true);
    expect(open).toHaveBeenCalledWith(
      '/matrix/login?returnTo=%2Fcourse%2F7&popup=1',
      'eduhub-matrix-login',
      expect.stringContaining('popup=yes')
    );
    expect(focus).toHaveBeenCalled();
  });

  it('reports a blocked popup, so the caller can log in in the same tab', () => {
    jest.spyOn(window, 'open').mockReturnValue(null);
    expect(openMatrixLoginPopup('/matrix/login')).toBe(false);
  });
});
