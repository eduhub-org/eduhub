import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { gql } from '@apollo/client';

import TagSelector from '../TagSelector';

const mockMutate = jest.fn();
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
jest.mock('../../../hooks/authedMutation', () => ({ useRoleMutation: () => [mockMutate] }));

const MUTATION = gql`
  mutation Tag {
    __typename
  }
`;
const removeTag = (lockedMessage?: string) => {
  render(
    <TagSelector
      variant="material"
      label="Degrees"
      placeholder=""
      itemId={7}
      values={[{ id: 1, name: 'Data Science' }]}
      options={[{ id: 1, name: 'Data Science' }]}
      insertValueMutation={MUTATION}
      deleteValueMutation={MUTATION}
      lockedMessage={lockedMessage}
    />
  );
  fireEvent.click(screen.getByTestId('CancelOutlinedIcon'));
  act(() => {
    jest.advanceTimersByTime(1000);
  });
};

describe('TagSelector', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockMutate.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it('saves a removed tag', () => {
    removeTag();
    expect(mockMutate).toHaveBeenCalledWith({ variables: { itemId: 7, tagId: 1 } });
    expect(screen.queryByText('Data Science')).not.toBeInTheDocument();
  });

  it('refuses the change with the locked message and keeps the tag', () => {
    removeTag('Only Admins can change this.');
    expect(screen.getByText('Only Admins can change this.')).toBeInTheDocument();
    expect(screen.getByText('Data Science')).toBeInTheDocument();
    expect(mockMutate).not.toHaveBeenCalled();
  });
});
