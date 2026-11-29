/**
 * "Pull to refresh" for the installed app: every data loader on screen registers here, and one
 * pull reloads them all. Resolves when every loader has finished (or failed: the screen shows its
 * own error), so the spinner stays exactly as long as the refresh takes.
 */
type Reload = () => unknown;
const loaders = new Set<Reload>();

export function onRefresh(reload: Reload): () => void {
  loaders.add(reload);
  return () => { loaders.delete(reload); };
}

export async function refreshAll(): Promise<void> {
  await Promise.allSettled([...loaders].map((reload) => Promise.resolve().then(reload)));
}
