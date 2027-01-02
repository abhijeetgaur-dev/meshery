import React from 'react';
import { SistentThemeProvider } from '@sistent/sistent';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const importMeshModel = vi.fn();
let mutationReturn: any = [importMeshModel, { isLoading: false, error: null }];
let sendServerEvent: (_event: any) => void = () => {};

vi.mock('@/components/designs/lifecycle/common', () => ({
  Loading: ({ message }: any) => <div data-testid="loading">{message}</div>,
}));

vi.mock('@/components/layout/NotificationCenter', () => {
  const ctx = (require('react') as typeof import('react')).createContext({
    operationsCenterActorRef: {
      on: (_event: any, cb: any) => {
        sendServerEvent = (event) => cb({ data: { event } });
        return { unsubscribe: () => {} };
      },
    },
  });
  return { NotificationCenterContext: ctx };
});

vi.mock('machines/operationsCenter', () => ({
  OPERATION_CENTER_EVENTS: {
    EVENT_RECEIVED_FROM_SERVER: 'event-received-from-server',
  },
}));

vi.mock('@/rtk-query/meshModel', () => ({
  useImportMeshModelMutation: () => mutationReturn,
}));

vi.mock('@/components/layout/NotificationCenter/formatters/model_registration', () => ({
  ModelImportedSection: ({ modelDetails }: any) => (
    <div data-testid="imported-section">{JSON.stringify(modelDetails || null)}</div>
  ),
  ModelImportMessages: ({ message }: any) => (
    <div data-testid="import-messages">{JSON.stringify(message || null)}</div>
  ),
}));

vi.mock('@/components/layout/NotificationCenter/notification', () => ({
  canTruncateDescription: () => false,
}));

import FinishModelGenerateStep from './FinishModelGenerateStep';

const renderFailedImport = (error: unknown) => {
  mutationReturn = [importMeshModel, { isLoading: false, error }];
  render(
    <SistentThemeProvider>
      <FinishModelGenerateStep requestBody={{}} generateType="register" />
    </SistentThemeProvider>,
  );
};

describe('FinishModelGenerateStep', () => {
  beforeEach(() => {
    importMeshModel.mockReset();
    mutationReturn = [importMeshModel, { isLoading: false, error: null }];
  });

  it('renders a Loading message capitalized while loading', () => {
    mutationReturn = [importMeshModel, { isLoading: true, error: null }];

    render(<FinishModelGenerateStep requestBody={{}} generateType="generate" />);

    expect(screen.getByTestId('loading')).toHaveTextContent('Generateing model');
  });

  it.each([
    [
      'the network drops',
      { status: 'FETCH_ERROR', error: 'TypeError: Failed to fetch' },
      'TypeError: Failed to fetch',
    ],
    [
      'the session expires and the login page is returned',
      {
        status: 'PARSING_ERROR',
        originalStatus: 200,
        data: '<!DOCTYPE html><html><body><h1>Choose a provider</h1></body></html>',
        error: 'SyntaxError: Unexpected token <',
      },
      'The server returned an invalid response. Your session may have expired; log in again and retry.',
    ],
    [
      'the session is rejected with an HTML page',
      {
        status: 'PARSING_ERROR',
        originalStatus: 401,
        data: '<!DOCTYPE html><html><body><h1>Choose a provider</h1></body></html>',
        error: 'SyntaxError: Unexpected token <',
      },
      'The server returned an invalid response. Your session may have expired; log in again and retry.',
    ],
    [
      'the server returns a MeshKit error',
      {
        status: 500,
        data: 'token missing',
        meshkit: {
          message: 'Failed to retrieve user token',
          suggestedRemediation: ['Log in again'],
        },
      },
      'Log in again',
    ],
    ['the error has no message', { status: 404 }, 'No further details available.'],
  ])('shows the request error when %s and no server event arrives', (_name, error, expected) => {
    renderFailedImport(error);

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to import model');
    expect(screen.getByRole('alert')).toHaveTextContent(expected);
    expect(document.body).not.toHaveTextContent(/Choose a provider|DOCTYPE|SyntaxError/);
  });

  it('shows the HTTP status, not a login hint, when a gateway returns its own error page', () => {
    renderFailedImport({
      status: 'PARSING_ERROR',
      originalStatus: 504,
      data: '<html><body><h1>Gateway Time-out</h1></body></html>',
      error: 'SyntaxError: Unexpected token <',
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The server returned an invalid response (HTTP 504).',
    );
    expect(document.body).not.toHaveTextContent(/log in again|Gateway Time-out/);
  });

  it.each([
    ['a long description', { LongDescription: ['The model version is invalid'] }],
    ['a message', { code: 'meshery-server-1', message: 'The model version is invalid' }],
    ['a probable cause', { ProbableCause: ['The model version is invalid'] }],
    ['a suggested remediation', { SuggestedRemediation: ['The model version is invalid'] }],
    [
      'a cause paired with its remediations',
      {
        code: 'meshery-server-1',
        probableCauses: [
          { id: 'bad-version', description: 'The model version is invalid', remediations: [] },
        ],
      },
    ],
  ])('replaces the request error once a server event arrives with %s', (_name, eventError) => {
    renderFailedImport({ status: 400, data: 'bad request' });
    act(() => sendServerEvent({ action: 'register', metadata: { error: eventError } }));

    expect(screen.getByText('The model version is invalid')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each([
    ['no metadata', undefined],
    ['no error', {}],
    ['an empty error', { error: {} }],
    ['a number as its error', { error: 4 }],
    ['an error that only has a code', { error: { code: 'meshery-server-1' } }],
  ])('keeps the request error when the server event has %s', (_name, metadata) => {
    renderFailedImport({ status: 400, data: 'bad request' });
    act(() => sendServerEvent({ action: 'register', metadata }));

    expect(screen.getByRole('alert')).toHaveTextContent('bad request');
  });

  it('invokes importMeshModel on mount with the request body', () => {
    render(<FinishModelGenerateStep requestBody={{ foo: 'bar' }} generateType="generate" />);

    expect(importMeshModel).toHaveBeenCalledWith({ importBody: { foo: 'bar' } });
  });

  it('renders import messages and imported section in the success state', () => {
    render(<FinishModelGenerateStep requestBody={{}} generateType="generate" />);

    expect(screen.getByTestId('import-messages')).toBeInTheDocument();
    expect(screen.getByTestId('imported-section')).toBeInTheDocument();
  });
});
