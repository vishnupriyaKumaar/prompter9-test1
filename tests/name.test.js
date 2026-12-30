import { expect, it } from 'vitest';
import { friendlyName } from '../src/modules/name.js';

it('greets with a first name, never an email address', () => {
  expect(friendlyName('vishnupriyakumaar@gmail.com')).toBe('Vishnupriyakumaar');
  expect(friendlyName('sam.k_7mps@x.in')).toBe('Sam');
  expect(friendlyName('2024priya@x.com')).toBe('Priya');
  expect(friendlyName('Vishnu Priya')).toBe('Vishnu');
  expect(friendlyName('vishnu priya')).toBe('Vishnu');
  expect(friendlyName('விஷ்ணு பிரியா')).toBe('விஷ்ணு');
  expect(friendlyName('')).toBe('');
  expect(friendlyName('12345@x.com')).toBe('');
});
