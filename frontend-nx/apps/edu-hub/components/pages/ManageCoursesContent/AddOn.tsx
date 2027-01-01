import { FC, ReactNode, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import useErrorHandler from '../../../hooks/useErrorHandler';
import { ErrorMessageDialog } from '../../common/dialogs/ErrorMessageDialog';
import { QuestionConfirmationDialog } from '../../common/dialogs/QuestionConfirmationDialog';
import CheckboxSelector from '../../inputs/CheckboxSelector';
import FieldHint from './FieldHint';

interface AddOnProps {
  label: string;
  description: string;
  /** Whether a value differs from the default. An add-on in use is always on. */
  inUse: boolean;
  /** Asked before switching off. Leave it out when switching off discards nothing. */
  discardQuestion?: string;
  onSwitchOn?: () => unknown;
  /** Brings the values back to the default. Only called while the add-on is in use. */
  onSwitchOff?: () => unknown;
  disabled?: boolean;
  /** The fields, shown while the add-on is on. */
  children?: ReactNode;
  /** Shown instead of the fields while the add-on is off. */
  offContent?: ReactNode;
}

/**
 * An advanced setting behind a switch. Switching it on opens its fields; whether it stays on is
 * only decided by its values, so nothing has to be stored for the switch itself.
 */
const AddOn: FC<AddOnProps> = ({
  label,
  description,
  inUse,
  discardQuestion,
  onSwitchOn,
  onSwitchOff,
  disabled = false,
  children,
  offContent,
}) => {
  const t = useTranslations('manageCourses');
  const { error, handleError, resetError } = useErrorHandler();
  const [opened, setOpened] = useState(inUse);
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  // One that gets locked while it is empty goes off, or it could not be switched off any more.
  const isOn = inUse || (opened && !disabled);

  // Stays open when the last value is removed in its fields, so that another one can be added.
  useEffect(() => {
    if (inUse) setOpened(true);
  }, [inUse]);

  const switchTo = async (on: boolean) => {
    setAsking(false);
    setSaving(true);
    try {
      if (on) {
        setOpened(true);
        await onSwitchOn?.();
      } else {
        if (inUse) await onSwitchOff?.();
        setOpened(false);
      }
    } catch (err) {
      console.error('Error switching an add-on:', err);
      setOpened(inUse);
      handleError(t('save_failed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-t border-border-primary py-2 first:border-t-0 first:pt-0 last:pb-0">
      <CheckboxSelector
        variant="switch"
        labelPlacement="end"
        label={label}
        checked={isOn}
        disabled={disabled || saving}
        onValueUpdated={(on: boolean) => (!on && inUse && discardQuestion ? setAsking(true) : switchTo(on))}
      />
      <FieldHint className="!-mt-1 ml-11">{description}</FieldHint>
      {isOn
        ? children && <div className="mt-3 mb-2 space-y-4 sm:ml-11">{children}</div>
        : offContent && <div className="mt-3 mb-2 sm:ml-11">{offContent}</div>}

      <QuestionConfirmationDialog
        open={asking}
        title={label}
        question={discardQuestion ?? ''}
        confirmationText={t('add_ons.switch_off')}
        onClose={() => setAsking(false)}
        onConfirm={() => switchTo(false)}
      />
      {error && <ErrorMessageDialog errorMessage={error} open={!!error} onClose={resetError} />}
    </div>
  );
};

export default AddOn;
