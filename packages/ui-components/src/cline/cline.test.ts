import { describe, expect, it } from 'vitest';
import { autoApproveToToolPolicies, DEFAULT_AUTO_APPROVE } from './types.js';

describe('autoApproveToToolPolicies', () => {
  it('returns undefined when auto-approve is disabled so conservative defaults apply', () => {
    expect(autoApproveToToolPolicies(DEFAULT_AUTO_APPROVE)).toBeUndefined();
  });

  it('maps read/edit/safe-command toggles into explicit tool policies', () => {
    expect(
      autoApproveToToolPolicies({
        enabled: true,
        readFiles: true,
        editFiles: false,
        executeSafeCommands: false,
        useMcp: false,
      })
    ).toEqual({
      read_file: 'allow',
      list_files: 'allow',
      search_code: 'allow',
      find_symbol: 'allow',
      git_diff: 'allow',
      get_diagnostics: 'allow',
      write_file: 'review',
      apply_patch: 'review',
      run_tests: 'ask',
      run_command: 'ask',
    });

    expect(
      autoApproveToToolPolicies({
        enabled: true,
        readFiles: false,
        editFiles: true,
        executeSafeCommands: true,
        useMcp: true,
      })
    ).toMatchObject({
      read_file: 'ask',
      write_file: 'allow',
      apply_patch: 'allow',
      run_tests: 'allow',
      run_command: 'allow',
    });
  });
});
