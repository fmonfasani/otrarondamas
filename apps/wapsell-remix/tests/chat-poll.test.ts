import { describe, expect, it } from 'vitest';
import { nextChoice } from '~/components/chat/PollCard';

describe('voting in a chat poll', () => {
  it('a single-choice poll keeps one option, and tapping it again takes the vote back', () => {
    expect(nextChoice({ multiple: false, misVotos: [] }, 'a')).toEqual(['a']);
    expect(nextChoice({ multiple: false, misVotos: ['a'] }, 'b')).toEqual(['b']);
    expect(nextChoice({ multiple: false, misVotos: ['a'] }, 'a')).toEqual([]);
  });

  it('a multiple-choice poll adds and removes options', () => {
    expect(nextChoice({ multiple: true, misVotos: ['a'] }, 'b')).toEqual(['a', 'b']);
    expect(nextChoice({ multiple: true, misVotos: ['a', 'b'] }, 'a')).toEqual(['b']);
  });
});
