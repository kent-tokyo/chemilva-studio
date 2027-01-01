import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react"

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
type Value = string | number | readonly string[] | undefined

// A box that shows `value` without losing what is being typed. A controlled box is written to on
// every render, so a render that is applied between the keystroke and its handler puts the old value
// back and the change is lost. Here the box is written to only when `value` changes, and after each
// input, so that a value the handler trims or refuses still shows.
export function useTypedValue<E extends Box>(value: Value, ref: Ref<E> | undefined) {
  const box = useRef<E>(null)
  const [inputs, setInputs] = useState(0)
  useImperativeHandle(ref, () => box.current!, [])
  useLayoutEffect(() => {
    const node = box.current
    if (!node || value === undefined) return
    // As React does for a number box: "1.50" already shows 1.5.
    const differs =
      node.type === "number" && typeof value === "number"
        ? (value === 0 && node.value === "") || Number(node.value) !== value
        : node.value !== String(value)
    if (differs) node.value = String(value)
  }, [value, inputs])
  return { ref: box, onTyped: () => setInputs((n) => n + 1) }
}
