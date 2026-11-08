import Button from './Button';

export default function ErrorState({ message = 'Could not load this.', onRetry }) {
  return (
    <div className="ui-empty ui-empty--error" role="alert">
      <p className="ui-empty__title">{message}</p>
      {onRetry && (
        <div className="ui-empty__action">
          <Button size="sm" variant="secondary" onClick={onRetry}>
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}
