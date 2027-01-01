import { ComponentProps, FC, useState } from 'react';
import { DocumentNode } from '@apollo/client';
import { useTranslations } from 'next-intl';

import { useManageMutation } from '../../../../hooks/authedMutation';
import TagSelector from '../../../inputs/TagSelector';
import AddOn from '../AddOn';
import FieldHint from '../FieldHint';
import settleAll from '../settleAll';

interface TagsAddOnProps extends Omit<ComponentProps<typeof TagSelector>, 'variant' | 'refetchQueries'> {
  description: string;
  hint?: string;
  discardQuestion: string;
  insertValueMutation: DocumentNode;
  deleteValueMutation: DocumentNode;
  /** Names of further tags the course has, which this person may not remove. */
  lockedNames?: string[];
}

/** An add-on that is a list of tags. Switching it off removes all of them. */
const TagsAddOn: FC<TagsAddOnProps> = ({ description, hint, discardQuestion, lockedNames = [], ...tagSelector }) => {
  const t = useTranslations('manageCourses');
  const { label, itemId, values, options, deleteValueMutation } = tagSelector;
  const [deleteTag] = useManageMutation(deleteValueMutation, {
    refetchQueries: ['AdminCourseList'],
    awaitRefetchQueries: true,
  });
  // The selector keeps its own copy of the tags. When only some could be removed, it has to start
  // again from the saved ones, or the next edit would add the removed ones back.
  const [attempts, setAttempts] = useState(0);

  const handleSwitchOff = async () => {
    try {
      await settleAll(values.map((tag) => deleteTag({ variables: { itemId, tagId: tag.id } })));
    } finally {
      setAttempts((count) => count + 1);
    }
  };

  const isLocked = lockedNames.length > 0;

  return (
    <AddOn
      label={label}
      description={description}
      inUse={values.length > 0 || isLocked}
      disabled={isLocked}
      discardQuestion={discardQuestion}
      onSwitchOff={handleSwitchOff}
    >
      <div>
        {(!isLocked || values.length > 0 || options.length > 0) && (
          <TagSelector key={attempts} {...tagSelector} variant="material" refetchQueries={['AdminCourseList']} />
        )}
        {hint && <FieldHint>{hint}</FieldHint>}
        {isLocked && <FieldHint>{t('add_ons.locked', { names: lockedNames.join(', ') })}</FieldHint>}
      </div>
    </AddOn>
  );
};

export default TagsAddOn;
