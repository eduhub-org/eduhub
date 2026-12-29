import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';

import ManageEmailTemplatesContent from '../index';
import { useRoleQuery } from '../../../../hooks/authedQuery';
import { MailTemplateType_enum } from '../../../../__generated__/globalTypes';

jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('next/router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../../../hooks/authedQuery', () => ({ useRoleQuery: jest.fn() }));
jest.mock('../../../common/TableGrid', () => ({
  __esModule: true,
  default: ({ data }: { data: { id: number; type: string }[] }) => (
    <ul>
      {data.map((row) => (
        <li key={row.id}>{row.type}</li>
      ))}
    </ul>
  ),
}));

const templates = Object.values(MailTemplateType_enum).map((type, index) => ({
  id: index + 1,
  type,
  subject: type,
  updated_at: '2026-12-29T00:00:00Z',
}));

describe('ManageEmailTemplatesContent', () => {
  beforeEach(() => {
    // Answers like the server: at most `limit` rows, all of them without one.
    (useRoleQuery as jest.Mock).mockImplementation((_query, { variables }) => ({
      data: { MailTemplate: templates.slice(0, variables.limit ?? undefined) },
      loading: false,
    }));
  });

  it('starts on the "all" tab and lists every template, with no upper limit', () => {
    render(<ManageEmailTemplatesContent grouped inSettingsLayout />);

    expect(templates.length).toBeGreaterThan(50);
    expect(screen.getByRole('tab', { selected: true })).toHaveTextContent(`all${templates.length}`);
    expect(screen.getAllByRole('listitem')).toHaveLength(templates.length);
  });
});
