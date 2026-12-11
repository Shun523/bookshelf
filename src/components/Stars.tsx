interface Props {
  value: number
  onChange?: (v: number) => void
  size?: number
}

export function Stars({ value, onChange, size }: Props) {
  const ro = !onChange
  return (
    <span className={`stars${ro ? ' readonly' : ''}`} role={ro ? 'img' : 'radiogroup'} aria-label={`星${value}つ`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={n <= value ? 'on' : ''}
          style={size ? { width: size + 8, height: size + 8, fontSize: size } : undefined}
          aria-label={ro ? undefined : `星${n}つ`}
          role={ro ? undefined : 'radio'}
          aria-checked={ro ? undefined : n === value}
          tabIndex={ro ? -1 : undefined}
          disabled={ro}
          onClick={() => onChange?.(n === value ? 0 : n)}
        >
          ★
        </button>
      ))}
    </span>
  )
}
