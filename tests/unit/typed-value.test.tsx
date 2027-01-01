// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';

afterEach(cleanup);

// What the browser does before React hears of it: the box changes, and no event has been handled.
function type(box: HTMLElement, text: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')!.set!.call(box, text);
}

function Box({ as, other, seen }: { as: typeof Input | typeof Textarea | typeof NativeSelect; other: number; seen: string[] }) {
  const As = as as unknown as 'input';
  const [value, setValue] = useState('30');
  return (
    <As aria-label="box" data-other={other} value={value} onChange={(e) => (seen.push(e.target.value), setValue(e.target.value))}>
      {as === NativeSelect ? ['30', '55'].map((v) => <option key={v}>{v}</option>) : undefined}
    </As>
  );
}

it.each([['input', Input], ['textarea', Textarea], ['select', NativeSelect]])('%s keeps what was typed through another render', (_, as) => {
  const seen: string[] = [];
  const view = render(<Box as={as} other={1} seen={seen} />);
  const box = view.getByLabelText('box') as HTMLInputElement;
  type(box, '55');
  view.rerender(<Box as={as} other={2} seen={seen} />);
  expect(box.value).toBe('55');
  fireEvent.input(box);
  if (as === NativeSelect) fireEvent.change(box);
  expect(seen).toContain('55');
  expect(box.value).toBe('55');
});

it('shows what the handler made of the input, and a value set from outside', () => {
  function Digits({ start }: { start: string }) {
    const [value, setValue] = useState(start);
    return (
      <>
        <Input aria-label="digits" value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} />
        <button onClick={() => setValue('7')}>seven</button>
      </>
    );
  }
  const view = render(<Digits start="1" />);
  const box = view.getByLabelText('digits') as HTMLInputElement;
  fireEvent.change(box, { target: { value: '1a' } });
  expect(box.value).toBe('1');
  fireEvent.click(view.getByText('seven'));
  expect(box.value).toBe('7');
});
