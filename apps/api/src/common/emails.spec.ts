import { parseEmails } from './emails';

describe('parseEmails', () => {
  it('parses space-separated emails on the same line', () => {
    const res = parseEmails('student1@gmail.com student2@gmail.com student3@gmail.com');
    expect(res.totalTokens).toBe(3);
    expect(res.valid).toEqual(['student1@gmail.com', 'student2@gmail.com', 'student3@gmail.com']);
    expect(res.invalid).toHaveLength(0);
    expect(res.duplicates).toHaveLength(0);
  });

  it('parses multiline and tab-separated emails and normalizes to lowercase', () => {
    const res = parseEmails(
      '  ALICE@Example.COM\n\tBob@Domain.org\r\n   charlie@uni.edu  ',
    );
    expect(res.valid).toEqual(['alice@example.com', 'bob@domain.org', 'charlie@uni.edu']);
    expect(res.invalid).toHaveLength(0);
  });

  it('detects duplicates and counts occurrences', () => {
    const res = parseEmails('A@test.com b@test.com a@test.com A@TEST.COM');
    expect(res.valid).toEqual(['a@test.com', 'b@test.com']);
    expect(res.duplicates).toEqual([{ email: 'a@test.com', count: 3 }]);
  });

  it('treats comma-separated or semicolon-separated emails as invalid tokens', () => {
    const res = parseEmails('a@x.com,b@y.com c@z.com;d@w.com not-an-email');
    expect(res.valid).toEqual([]);
    expect(res.invalid).toHaveLength(3);
  });

  it('handles empty input', () => {
    const res = parseEmails('   \n\t  ');
    expect(res).toEqual({ totalTokens: 0, valid: [], invalid: [], duplicates: [] });
  });
});
