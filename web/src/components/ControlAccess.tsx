import { FormEvent, useCallback, useEffect, useState } from 'react';

interface ControlAccessProps {
  connected: boolean;
  isController: boolean;
  controllerPresent: boolean;
  claimPending: boolean;
  claimError: string | null;
  onClaim: (username: string, password: string) => void;
  onRelease: () => void;
}

export function ControlAccess({
  connected,
  isController,
  controllerPresent,
  claimPending,
  claimError,
  onClaim,
  onRelease,
}: ControlAccessProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const closeDialog = useCallback(() => {
    setDialogOpen(false);
    setUsername('');
    setPassword('');
  }, []);

  useEffect(() => {
    if (isController) {
      closeDialog();
    }
  }, [isController, closeDialog]);

  const openDialog = useCallback(() => {
    setUsername('');
    setPassword('');
    setDialogOpen(true);
  }, []);

  const handleSubmit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onClaim(username, password);
    setPassword('');
  }, [onClaim, password, username]);

  const roleLabel = isController ? 'MASTER' : 'VIEWER';
  const heldByOther = !isController && controllerPresent;

  return (
    <>
      <div className="flex items-center gap-2">
        <span className={`text-xs tracking-wider ${isController ? 'text-fpv-accent' : 'text-gray-500'}`}>
          {roleLabel}
        </span>
        {isController ? (
          <button
            type="button"
            onClick={onRelease}
            className="px-2 py-1 border border-fpv-border rounded text-xs text-gray-300 hover:border-fpv-accent hover:text-fpv-accent"
          >
            RELEASE CONTROL
          </button>
        ) : (
          <button
            type="button"
            onClick={openDialog}
            disabled={!connected || heldByOther}
            className="px-2 py-1 border border-fpv-border rounded text-xs text-fpv-accent hover:bg-fpv-accent/10 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {heldByOther ? 'CONTROL TAKEN' : 'GAIN CONTROL'}
          </button>
        )}
      </div>

      {dialogOpen && !isController && (
        <div className="control-dialog-backdrop">
          <form className="control-dialog panel" onSubmit={handleSubmit}>
            <div className="panel-header">Gain Control</div>
            <div className="p-3 space-y-3">
              <p className="text-xs text-gray-400">
                Enter the operator username and password to drive the car.
              </p>
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">Username</span>
                <input
                  className="control-dialog-input"
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoFocus
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">Password</span>
                <input
                  className="control-dialog-input"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>
              {claimError && (
                <p className="text-xs text-fpv-danger">{claimError}</p>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={closeDialog}
                  className="px-3 py-1 border border-fpv-border rounded text-xs text-gray-400"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={claimPending || username.length === 0 || password.length === 0}
                  className="px-3 py-1 border border-fpv-accent rounded text-xs text-fpv-accent disabled:opacity-40"
                >
                  {claimPending ? 'CHECKING...' : 'UNLOCK'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
