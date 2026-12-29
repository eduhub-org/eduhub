import { FC, useState } from 'react';
import { useTranslations } from 'next-intl';

import CreatableTagSelector from '../../inputs/CreatableTagSelector';
import { originsLiteral, websiteOrigin } from '../../../helpers/websiteButton';
import { UPDATE_PROGRAM_ALLOWED_RETURN_ORIGINS } from '../../../queries/updateProgram';

const NONE: string[] = [];

interface Props {
  programId: number;
  /** null where Hasura hides them, e.g. from an org admin of another organization. */
  origins: string[] | null;
}

/** The websites buyers may return to after a Ticket checkout; buyTicket ignores any other. */
export const ReturnWebsitesCard: FC<Props> = ({ programId, origins }) => {
  const t = useTranslations('managePrograms.ReturnWebsites');
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="bg-fill-primary border border-border-primary rounded-lg p-4 space-y-3 md:col-span-2 min-w-0">
      <div>
        <h4 className="text-sm font-medium text-label-primary">{t('title')}</h4>
        <p className="text-xs text-label-secondary mt-1">{t('help_text')}</p>
      </div>
      <CreatableTagSelector
        variant="material"
        label={t('label')}
        placeholder="https://example.org"
        itemId={programId}
        values={origins ?? NONE}
        options={NONE}
        updateValuesMutation={UPDATE_PROGRAM_ALLOWED_RETURN_ORIGINS}
        refetchQueries={['ProgramList']}
        mutationPreset="role"
        normalizeTag={websiteOrigin}
        toTagsVariable={originsLiteral}
        onInvalidTag={(text) => setError(t('invalid', { text }))}
        onTagsUpdated={() => setError(null)}
        onError={() => setError(t('save_failed'))}
      />
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
};
