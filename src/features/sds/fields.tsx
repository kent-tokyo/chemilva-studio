import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

export function Choice(props: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options: (readonly [string, string])[]
  disabled?: boolean
}) {
  return (
    <Field>
      <FieldLabel htmlFor={props.id}>{props.label}</FieldLabel>
      <Select value={props.value} onValueChange={props.onChange} disabled={props.disabled}>
        <SelectTrigger id={props.id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {props.options.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

export function Text(props: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  help?: string
  multiline?: boolean
  type?: string
}) {
  const Control = props.multiline ? Textarea : Input
  return (
    <Field>
      <FieldLabel htmlFor={props.id}>{props.label}</FieldLabel>
      <Control
        id={props.id}
        type={props.type}
        value={props.value}
        className={props.multiline ? 'min-h-40' : undefined}
        onChange={(e: { target: { value: string } }) => props.onChange(e.target.value)}
      />
      {props.help && <FieldDescription>{props.help}</FieldDescription>}
    </Field>
  )
}
