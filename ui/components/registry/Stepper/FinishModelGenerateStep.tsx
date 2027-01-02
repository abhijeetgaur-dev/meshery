import React from 'react';
import { useContext } from 'react';
import { capitalize } from 'lodash';
import type { FetchBaseQueryError } from '@reduxjs/toolkit/query';
import { Alert, AlertTitle, RenderMarkdown } from '@sistent/sistent';
import { Loading } from '@/components/designs/lifecycle/common';
import { NotificationCenterContext } from '@/components/layout/NotificationCenter';
import { useEffect } from 'react';
import { OPERATION_CENTER_EVENTS } from 'machines/operationsCenter';
import { useImportMeshModelMutation } from '@/rtk-query/meshModel';
import {
  ModelImportedSection,
  ModelImportMessages,
} from '@/components/layout/NotificationCenter/formatters/model_registration';
import { ErrorMetadataFormatter } from '@/components/layout/NotificationCenter/formatters/error';
import { normalizeEventError } from '@/components/layout/NotificationCenter/formatters/event_error';
import { formatApiError } from '@/utils/helpers/meshkitError';

const SESSION_EXPIRED_MESSAGE =
  'The server returned an invalid response. Your session may have expired; log in again and retry.';

const hasErrorDetails = (eventError: unknown): boolean => {
  const details = normalizeEventError(eventError);
  return (
    !!details &&
    [
      details.longDescription,
      details.causes,
      details.probableCause,
      details.suggestedRemediation,
    ].some((entries) => entries.length > 0)
  );
};

const formatRequestError = (error: unknown): string => {
  const requestError = error as FetchBaseQueryError;
  if (requestError.status !== 'PARSING_ERROR') {
    return formatApiError(error, 'No further details available.').message;
  }
  const { originalStatus } = requestError;
  // An expired session redirects to the login page, which arrives as a successful HTML
  // response. Other statuses come from elsewhere, e.g. a gateway's own error page.
  const mayBeExpiredSession =
    (originalStatus >= 200 && originalStatus < 300) || [401, 403].includes(originalStatus);
  return mayBeExpiredSession
    ? SESSION_EXPIRED_MESSAGE
    : `The server returned an invalid response (HTTP ${originalStatus}).`;
};

const FinishModelGenerateStep = ({
  requestBody,
  generateType,
}: {
  requestBody: any;
  generateType: string;
}) => {
  const [generateEvent, setGenerateEvent] = React.useState<any>();
  const { operationsCenterActorRef } = useContext(NotificationCenterContext);
  const [importMeshModel, { isLoading, error }] = useImportMeshModelMutation();

  useEffect(() => {
    const performImport = async () => {
      await importMeshModel({ importBody: requestBody });
    };

    performImport();
  }, []);

  useEffect(() => {
    const subscription = operationsCenterActorRef.on(
      OPERATION_CENTER_EVENTS.EVENT_RECEIVED_FROM_SERVER,
      (event) => {
        const serverEvent = event.data.event;
        if (serverEvent.action === generateType) {
          setGenerateEvent(serverEvent);
        }
      },
    );

    return () => subscription.unsubscribe();
  }, [operationsCenterActorRef, generateType]);

  const progressMessage = `${capitalize(generateType)}ing model`;

  if (isLoading) {
    return <Loading message={progressMessage} />;
  }
  if (error) {
    const eventError = generateEvent?.metadata?.error;
    if (hasErrorDetails(eventError)) {
      return <ErrorMetadataFormatter metadata={eventError} event={generateEvent} />;
    }
    // The server event carries the full details, but it may never arrive, e.g. when the
    // network drops or the session expires. Show the request's own error until it does.
    return (
      <Alert severity="error" variant="outlined">
        <AlertTitle>Failed to import model</AlertTitle>
        <RenderMarkdown content={formatRequestError(error)} />
      </Alert>
    );
  }

  return (
    <>
      <ModelImportMessages message={generateEvent?.metadata?.ModelImportMessage} />
      <ModelImportedSection modelDetails={generateEvent?.metadata?.ModelDetails} />
    </>
  );
};

export default FinishModelGenerateStep;
