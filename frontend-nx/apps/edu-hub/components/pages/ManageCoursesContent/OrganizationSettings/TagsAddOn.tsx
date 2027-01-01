import { ComponentProps, FC } from 'react';
import { DocumentNode } from '@apollo/client';

import { useManageMutation } from '../../../../hooks/authedMutation';
import TagSelector from '../../../inputs/TagSelector';
import AddOn from '../AddOn';
import FieldHint from '../FieldHint';

interface TagsAddOnProps extends Omit<ComponentProps<typeof TagSelector>, 'variant' | 'refetchQueries'> {
  description: string;
  hint?: string;
  discardQuestion: string;
  insertValueMutation: DocumentNode;
  deleteValueMutation: DocumentNode;
}

/** An add-on that is a list of tags. Switching it off removes all of them. */
const TagsAddOn: FC<TagsAddOnProps> = ({ description, hint, discardQuestion, ...tagSelector }) => {
  const { label, itemId, values, deleteValueMutation } = tagSelector;
  const [deleteTag] = useManageMutation(deleteValueMutation, {
    refetchQueries: ['AdminCourseList'],
    awaitRefetchQueries: true,
  });

  return (
    <AddOn
      label={label}
      description={description}
      inUse={values.length > 0}
      discardQuestion={discardQuestion}
      onSwitchOff={() => Promise.all(values.map((tag) => deleteTag({ variables: { itemId, tagId: tag.id } })))}
    >
      <div>
        <TagSelector {...tagSelector} variant="material" refetchQueries={['AdminCourseList']} />
        {hint && <FieldHint>{hint}</FieldHint>}
      </div>
    </AddOn>
  );
};

export default TagsAddOn;
