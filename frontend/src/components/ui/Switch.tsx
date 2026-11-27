import './switch.css'

interface SwitchProps {
  checked: boolean
  label: string
  disabled?: boolean
  state?: 'default' | 'loading' | 'error' | 'success'
  onToggle: () => void
}

export function Switch({ checked, label, disabled, state = 'default', onToggle }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-state={state}
      onClick={onToggle}
      className="ui-switch"
    >
      <span className="ui-switch__knob" />
    </button>
  )
}
