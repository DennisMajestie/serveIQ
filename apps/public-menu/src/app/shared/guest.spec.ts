import { friendlyError, parseTrackingCode } from './guest';

describe('guest helpers', () => {
  it.each([
    [' a7km3 ', 'A7KM3'],
    ['svq-a7km-3px', 'SVQ-A7KM-3PX'],
    ['A7KM', null],
    ['A7KM0', null],
    ['', null],
  ])('reads tracking code %j as %j', (input, expected) => {
    expect(parseTrackingCode(input)).toBe(expected);
  });

  it('explains connection and rate-limit failures, and passes other errors through', () => {
    expect(friendlyError({ status: 0 })).toMatchObject({ message: expect.stringContaining('No connection') });
    expect(friendlyError({ status: 429 })).toMatchObject({ message: expect.stringContaining('Wait a minute') });
    const refusal = { status: 400, error: { meta: { message: ['"Fish" is finished for now'] } } };
    expect(friendlyError(refusal)).toBe(refusal);
  });
});
