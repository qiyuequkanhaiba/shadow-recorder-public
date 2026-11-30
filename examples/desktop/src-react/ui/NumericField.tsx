import {
  forwardRef,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';

import { Field, type FieldProps } from './Field';

export type NumericFieldProps = Omit<
  FieldProps,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'onBlur' | 'onFocus' | 'onKeyDown'
> & {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Receives each raw edit without committing it to the numeric model. */
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  onFocus?: (event: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
};

function formatValue(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

/**
 * A number input which keeps an independent text draft while it is being edited.
 * The model is updated only after a valid value is committed (blur or Enter), so
 * users can clear or replace the existing value without intermediate clamping.
 */
export const NumericField = forwardRef<HTMLInputElement, NumericFieldProps>(function NumericField(
  { value, onValueChange, min, max, step = 1, onChange, onBlur, onFocus, onKeyDown, ...props },
  ref,
) {
  const [draft, setDraft] = useState(() => formatValue(value));
  const isEditingRef = useRef(false);

  useEffect(() => {
    if (!isEditingRef.current) {
      setDraft(formatValue(value));
    }
  }, [value]);

  const commit = () => {
    if (draft.trim() === '') {
      setDraft(formatValue(value));
      return;
    }
    const next = Number(draft);
    if (!Number.isFinite(next)) {
      setDraft(formatValue(value));
      return;
    }
    const bounded = Math.min(
      max ?? Number.POSITIVE_INFINITY,
      Math.max(min ?? Number.NEGATIVE_INFINITY, next),
    );
    onValueChange(bounded);
    setDraft(formatValue(bounded));
  };

  return (
    <Field
      {...props}
      ref={ref}
      type="number"
      inputMode="decimal"
      value={draft}
      min={min}
      max={max}
      step={step}
      onFocus={(event) => {
        isEditingRef.current = true;
        onFocus?.(event);
      }}
      onChange={(event) => {
        setDraft(event.currentTarget.value);
        onChange?.(event);
      }}
      onBlur={(event) => {
        isEditingRef.current = false;
        commit();
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          // Blur commits exactly once through the shared validation path.
          event.currentTarget.blur();
        }
        onKeyDown?.(event);
      }}
    />
  );
});
