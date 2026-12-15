import type { ChangeEventHandler, KeyboardEventHandler, RefObject } from "react";
import { LineIcon } from "./LineIcon";

type SearchFieldProps = {
  label: string;
  placeholder: string;
  value?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  onClear?: () => void;
  clearLabel?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
};

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  onKeyDown,
  onClear,
  clearLabel,
  inputRef
}: SearchFieldProps) {
  return (
    <label className="search-field">
      <LineIcon name="search" className="search-field__icon line-icon" />
      <span className="sr-only">{label}</span>
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      {value && onClear && (
        <button
          type="button"
          className="search-field__clear"
          onClick={onClear}
          aria-label={clearLabel ?? label}
        >
          <LineIcon name="x" className="line-icon" />
        </button>
      )}
    </label>
  );
}
