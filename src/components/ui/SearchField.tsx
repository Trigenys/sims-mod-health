import type { ChangeEventHandler } from "react";
import { LineIcon } from "./LineIcon";

type SearchFieldProps = {
  label: string;
  placeholder: string;
  value?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
};

export function SearchField({ label, placeholder, value, onChange }: SearchFieldProps) {
  return (
    <label className="search-field">
      <LineIcon name="search" className="search-field__icon line-icon" />
      <span className="sr-only">{label}</span>
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
      />
    </label>
  );
}
