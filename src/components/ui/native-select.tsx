import * as React from "react"
import { useTypedValue } from "@/components/ui/use-typed-value"

// A <select> that keeps what was just picked through a render, as Input does.
function NativeSelect({ value, ref, onChange, ...props }: React.ComponentProps<"select">) {
  const picked = useTypedValue<HTMLSelectElement>(value, ref)
  return (
    <select
      {...props}
      ref={picked.ref}
      defaultValue={value}
      onChange={(event) => {
        onChange?.(event)
        picked.onTyped()
      }}
    />
  )
}

export { NativeSelect }
