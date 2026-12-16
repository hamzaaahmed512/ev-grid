import { Fragment } from 'react';

/** Splits a heading into words that light up on scroll. It stays ordinary text for search engines and screen readers. */
export default function HighlightText({ text, id }: { text: string; id?: string }) {
  const words = text.split(' ');
  return <h2 id={id} data-highlight="">
    {words.map((word, index) => <Fragment key={index}><span data-word="">{word}</span>{index < words.length - 1 && ' '}</Fragment>)}
  </h2>;
}
