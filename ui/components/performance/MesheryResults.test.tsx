import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const trigger = vi.fn();
const notify = vi.fn();

vi.mock('react-redux', () => ({
  useSelector: (selector: (state: unknown) => unknown) =>
    selector({
      ui: { providerCapabilities: {} },
      prefTest: { results_selection: {} },
    }),
  useDispatch: () => vi.fn(),
}));
vi.mock('@/rtk-query/meshResult', () => ({
  useLazyGetResultsQuery: () => [trigger, { data: undefined, error: undefined, isFetching: false }],
}));
vi.mock('../../utils/hooks/useNotification', () => ({
  useNotification: () => ({ notify }),
}));
vi.mock('@/store/slices/mesheryUi', () => ({
  updateProgress: vi.fn(),
}));
vi.mock('../MesheryResultDialog', () => ({ default: () => null }));
vi.mock('../MesheryChart', () => ({ default: () => null }));
vi.mock('../CustomToolbarSelect', () => ({ default: () => null }));
vi.mock('@sistent/mui-datatables', () => ({
  default: () => <div data-testid="results-table" />,
}));

import MesheryResults from './MesheryResults';

describe('MesheryResults error notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    [
      'RTK Query error with data.message',
      { status: 500, data: { message: 'database unavailable' } },
      'There was an error fetching results: database unavailable',
    ],
    [
      'MeshKit error envelope',
      {
        status: 500,
        meshkit: {
          message: 'Unable to read performance results',
          code: 'meshery-server-1003',
          suggestedRemediation: ['Check the database connection'],
        },
      },
      'There was an error fetching results: **Unable to read performance results**\n\n*Try:*\n- Check the database connection\n\n`meshery-server-1003`',
    ],
    [
      'standard Error instance',
      new Error('network down'),
      'There was an error fetching results: network down',
    ],
    ['string rejection', 'Server Error', 'There was an error fetching results: Server Error'],
    ['null', null, 'There was an error fetching results'],
    ['undefined', undefined, 'There was an error fetching results'],
    ['empty object', {}, 'There was an error fetching results'],
    [
      'exact context match',
      'There was an error fetching results',
      'There was an error fetching results',
    ],
  ])('formats %s without "Unknown error" or [object Object]', async (_label, error, expected) => {
    trigger.mockReturnValue({
      unwrap: () => Promise.reject(error),
    });

    render(<MesheryResults />);

    await waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        message: expected,
        event_type: expect.objectContaining({ type: 'error' }),
      }),
    );
  });
});
