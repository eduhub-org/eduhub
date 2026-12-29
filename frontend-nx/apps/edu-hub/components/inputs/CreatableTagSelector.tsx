import React, { useState, useEffect, useId } from 'react';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import { useFlexibleMutation } from '../../hooks/authedMutation';
import { DocumentNode } from 'graphql';
import { useTranslations } from 'next-intl';
import Tooltip from '@mui/material/Tooltip';
import { HelpOutline } from '@mui/icons-material';
import { prioritizeClasses } from '../../helpers/util';
import { ApolloError } from '@apollo/client';

type CreatableTagSelectorProps = {
  // Determines the visual style and behavior of the component
  // 'material' uses Material-UI components, 'eduhub' uses custom styling
  variant: 'material' | 'eduhub';

  // The label text displayed above the input field
  label: string;

  // Placeholder text shown in the input field when it's empty
  placeholder: string;

  // Unique identifier for the item being edited (e.g., organization ID, course ID)
  itemId: number;

  // Array of currently selected tags (strings)
  values: string[];

  // Array of available tag options (strings) to choose from
  options: string[];

  // GraphQL mutation to update the tags
  // This mutation should accept two variables: 'itemId' and 'tags'
  // Example:
  // const UPDATE_TAGS = gql`
  //   mutation UpdateTags($itemId: Int!, $tags: [String!]!) {
  //     updateTags(itemId: $itemId, tags: $tags) {
  //       id
  //       tags
  //     }
  //   }
  // `;
  updateValuesMutation: DocumentNode;

  // Callback function called after successful tag update
  // It receives the data returned by the mutation
  onTagsUpdated?: (data: any) => void;

  // Callback function called when an error occurs during tag update
  // Allows parent component to handle business-specific errors
  onError?: (error: ApolloError, attemptedTags: string[]) => void;

  // List of GraphQL query names to refetch after the mutation
  // This ensures that the UI is updated with the latest data
  refetchQueries?: string[];

  // Text shown in tooltip to provide additional information about the field
  helpText?: string;

  // Indicates if the field is required
  // If true, an error message will be shown if no tags are selected
  isMandatory?: boolean;

  // Delay in milliseconds before triggering the update after input
  // This helps to reduce the number of API calls while typing
  debounceTimeout?: number;

  // Additional CSS classes to apply to the input field
  className?: string;

  // If true, inverts the color scheme (useful for dark mode)
  invertColors?: boolean;

  // Hasura role of the update: 'admin' (default, settings screens) or 'role' (the current session /
  // management role, e.g. an org admin editing an event)
  mutationPreset?: 'admin' | 'role';

  // Turns what was typed into the tag to store; null = not a valid tag. Then nothing is saved and
  // onInvalidTag gets the text.
  normalizeTag?: (text: string) => string | null;
  onInvalidTag?: (text: string) => void;

  // The mutation's `tags` value; the list itself by default (a jsonb column).
  toTagsVariable?: (tags: string[]) => unknown;
};

interface TagOption {
  inputValue?: string;
  value: string;
}

const filter = createFilterOptions<TagOption>();

const CreatableTagSelector: React.FC<CreatableTagSelectorProps> = ({
  variant,
  label,
  placeholder,
  itemId,
  values,
  options,
  updateValuesMutation,
  onTagsUpdated,
  onError,
  refetchQueries,
  helpText,
  className,
  mutationPreset = 'admin',
  normalizeTag,
  onInvalidTag,
  toTagsVariable,
}) => {
  const [tags, setTags] = useState<TagOption[]>(values.map((tag) => ({ value: tag } as TagOption)));
  const [inputValue, setInputValue] = useState('');
  // Each save sends the whole list, so the next edit waits for it: it would start from the old list.
  const [saving, setSaving] = useState(false);
  const t = useTranslations();
  const tagsAutocompleteId = useId();

  useEffect(() => {
    setTags(values.map((tag) => ({ value: tag })));
  }, [values]);

  const [updateValues] = useFlexibleMutation(updateValuesMutation, mutationPreset, {
    refetchQueries,
  });

  const handleTagChange = async (_event: React.SyntheticEvent, newValue: (TagOption | string)[]) => {
    const updatedTags = newValue
      // Text confirmed with Enter arrives as a plain string.
      .map((option) => (typeof option === 'string' ? option.trim() : option.inputValue?.trim() || option.value?.trim() || ''))
      .filter((tag) => tag !== ''); // Filter out empty strings

    // Only new tags are checked, so one stored before never blocks removing or adding others.
    const normalizedTags = updatedTags.map((tag) => (values.includes(tag) || !normalizeTag ? tag : normalizeTag(tag)));
    const invalidIndex = normalizedTags.indexOf(null);
    if (invalidIndex !== -1) {
      onInvalidTag?.(updatedTags[invalidIndex]);
      return;
    }

    const uniqueTags = Array.from(new Set(normalizedTags as string[])); // Remove duplicates

    setSaving(true);
    try {
      const result = await updateValues({
        variables: {
          id: itemId,
          tags: toTagsVariable ? toTagsVariable(uniqueTags) : uniqueTags,
        },
      });
      setTags(uniqueTags.map((tag) => ({ value: tag })));
      if (onTagsUpdated) {
        onTagsUpdated(result.data);
      }
    } catch (error) {
      // Revert to previous tags on error
      setTags(values.map((tag) => ({ value: tag })));

      // Let parent component handle the error
      if (onError && error instanceof ApolloError) {
        onError(error, uniqueTags);
      } else {
        // Fallback: log error if no error handler provided
        console.error('CreatableTagSelector error:', error);
      }
    } finally {
      setSaving(false);
    }
  };

  const baseClass = 'w-full px-3 py-1 mb-8 text-label-primary rounded bg-fill-primary';
  const finalClassName = prioritizeClasses(baseClass);

  const renderMaterialUI = () => (
    <div className="light">
      <Autocomplete
        multiple
        id={`${tagsAutocompleteId}-tags-autocomplete`}
        options={options.map((tag) => ({ value: tag }))}
        value={tags}
        onChange={(e, v) => handleTagChange(e, v)}
        readOnly={saving}
        inputValue={inputValue}
        onInputChange={(_event, newInputValue) => {
          setInputValue(newInputValue);
        }}
        filterOptions={(options, params) => {
          const normalizedOptions: TagOption[] = options.map((opt) =>
            typeof opt === 'string' ? { value: opt, inputValue: undefined } : opt
          );
          const filtered = filter(normalizedOptions, params);
          const { inputValue } = params;
          const isExisting = normalizedOptions.some((opt) => inputValue === opt.value);
          if (inputValue !== '' && !isExisting) {
            filtered.push({
              inputValue: inputValue,
              value: inputValue,
            });
          }
          return filtered;
        }}
        getOptionLabel={(option: TagOption | string) => typeof option === 'string' ? option : (option.inputValue ?? option.value ?? '')}
        renderOption={(props, option: TagOption | string) => {
          const { key, ...otherProps } = props;
          const opt = typeof option === 'string' ? { value: option, inputValue: undefined } : option;
          return (
            <li key={key} {...otherProps}>
              {opt.inputValue ? t('common.CreatableTagSelector.add_tag', { value: opt.inputValue }) : opt.value}
            </li>
          );
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            variant="standard"
            label={label}
            placeholder={placeholder}
            InputProps={{
              ...params.InputProps,
              endAdornment: (
                <>
                  {helpText && (
                    <Tooltip title={helpText} placement="top">
                      <IconButton
                        size="small"
                        aria-label={label ? `${label} help` : 'Field help'}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                        }}
                        sx={{ width: 44, height: 44, mr: 0.5, color: 'var(--eduhub-label-disabled)' }}
                      >
                        <HelpOutline fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  )}
                  {params.InputProps.endAdornment}
                </>
              ),
            }}
          />
        )}
        sx={{
          '& .MuiChip-root': { color: 'var(--eduhub-label-primary)', backgroundColor: 'var(--eduhub-bg-secondary)' },
          '& .MuiChip-deleteIcon': { color: 'var(--eduhub-label-secondary)', '&:hover': { color: 'var(--eduhub-label-primary)' } },
          '& .MuiInputBase-input': { color: 'var(--eduhub-label-primary)' },
          '& .MuiInputLabel-root': { color: 'var(--eduhub-label-secondary)' },
          '& .MuiInput-underline:before': { borderBottomColor: 'var(--eduhub-border-primary)' },
        }}
        freeSolo
        selectOnFocus
        clearOnBlur
        handleHomeEndKeys
        isOptionEqualToValue={(option, value) => {
          const optStr = typeof option === 'string' ? option : (option.value ?? option.inputValue ?? '');
          const valStr = typeof value === 'string' ? value : (value?.value ?? (value as TagOption & { inputValue?: string })?.inputValue ?? '');
          return optStr === valStr;
        }}
      />
    </div>
  );

  const renderEduhub = () => (
    <div className="px-2">
      <div className="text-label-primary">
        <div className="flex justify-between mb-2">
          <div className="flex items-center">
            {helpText && (
              <Tooltip title={helpText} placement="top">
                <HelpOutline style={{ cursor: 'pointer', marginRight: '5px' }} />
              </Tooltip>
            )}
            {label}
          </div>
        </div>
        <div className="light">
          <Autocomplete
            multiple
            id={`${tagsAutocompleteId}-tags-autocomplete`}
            options={options.map((tag) => ({ value: tag }))}
            value={tags}
            onChange={(e, v) => handleTagChange(e, v)}
            readOnly={saving}
            inputValue={inputValue}
            onInputChange={(_event, newInputValue) => {
              setInputValue(newInputValue);
            }}
            filterOptions={(options, params) => {
              const normalizedOptions: TagOption[] = options.map((opt) =>
                typeof opt === 'string' ? { value: opt, inputValue: undefined } : opt
              );
              const filtered = filter(normalizedOptions, params);
              const { inputValue } = params;
              const isExisting = normalizedOptions.some((opt) => inputValue === opt.value);
              if (inputValue !== '' && !isExisting) {
                filtered.push({
                  inputValue: inputValue,
                  value: inputValue,
                });
              }
              return filtered;
            }}
            getOptionLabel={(option: TagOption | string) => typeof option === 'string' ? option : (option.inputValue ?? option.value ?? '')}
            renderOption={(props, option: TagOption | string) => {
              const { key, ...otherProps } = props;
              const opt = typeof option === 'string' ? { value: option, inputValue: undefined } : option;
              return (
                <li key={key} {...otherProps}>
                  {opt.inputValue
                    ? t('common.CreatableTagSelector.add_tag', { value: opt.inputValue })
                    : opt.value}
                </li>
              );
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                variant="standard"
                placeholder={placeholder}
                className={finalClassName}
                InputProps={{
                  ...params.InputProps,
                  disableUnderline: true,
                }}
              />
            )}
            freeSolo
            selectOnFocus
            clearOnBlur
            handleHomeEndKeys
            isOptionEqualToValue={(option, value) => {
              const optStr = typeof option === 'string' ? option : (option.value ?? option.inputValue ?? '');
              const valStr = typeof value === 'string' ? value : (value?.value ?? (value as TagOption & { inputValue?: string })?.inputValue ?? '');
              return optStr === valStr;
            }}
          />
        </div>
      </div>
    </div>
  );

  const content = variant === 'material' ? renderMaterialUI() : renderEduhub();
  
  return (
    <div className={className || ''}>{content}</div>
  );
};

export default CreatableTagSelector;
