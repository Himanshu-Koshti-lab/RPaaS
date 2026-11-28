import { describe, expect, it } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { parse, matches, sort } = require('../src/query');

const rows = [
  { number: 'INC1', state: '1', priority: '3', short_description: 'Printer jam' },
  { number: 'INC2', state: '2', priority: '1', short_description: 'Email down' },
  { number: 'INC3', state: '6', priority: '2', short_description: 'VPN slow' },
];
const run = (q: string) => {
  const p = parse(q);
  return sort(rows.filter((r) => matches(r, p)), p.orderBy).map((r: any) => r.number);
};

describe('encoded query engine', () => {
  it('handles =, !=, IN and LIKE', () => {
    expect(run('state=1')).toEqual(['INC1']);
    expect(run('state!=6')).toEqual(['INC1', 'INC2']);
    expect(run('stateIN1,6')).toEqual(['INC1', 'INC3']);
    expect(run('short_descriptionLIKEemail')).toEqual(['INC2']);
  });
  it('handles ^OR, ^NQ and ordering', () => {
    expect(run('state=1^ORstate=2^ORDERBYpriority')).toEqual(['INC2', 'INC1']);
    expect(run('state=6^NQpriority=1')).toEqual(['INC2', 'INC3']);
    expect(run('ORDERBYDESCnumber')).toEqual(['INC3', 'INC2', 'INC1']);
  });
});
