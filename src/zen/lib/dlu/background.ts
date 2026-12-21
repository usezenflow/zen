import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";

const NAME = "dlu-sync";
// The shortest Android allows; iOS still runs it when it chooses.
const MIN_INTERVAL_MINUTES = 15;

export async function stopBackgroundSync(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(NAME)) await BackgroundTask.unregisterTaskAsync(NAME);
}

/** Defines the task (at module load, as the OS requires) running `run`. */
export function defineBackgroundSync(run: () => Promise<void>): void {
  if (TaskManager.isTaskDefined(NAME)) return;
  TaskManager.defineTask(NAME, async () => {
    try {
      await run();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** Registers the periodic task, again at the shorter interval when an older build registered it at a longer one. */
export async function registerBackgroundSync(): Promise<void> {
  if ((await BackgroundTask.getStatusAsync()) !== BackgroundTask.BackgroundTaskStatus.Available) return;
  const prev = await TaskManager.getTaskOptionsAsync<{ minimumInterval?: number }>(NAME).catch(() => undefined);
  if (prev?.minimumInterval === MIN_INTERVAL_MINUTES) return;
  if (await TaskManager.isTaskRegisteredAsync(NAME)) await BackgroundTask.unregisterTaskAsync(NAME);
  await BackgroundTask.registerTaskAsync(NAME, { minimumInterval: MIN_INTERVAL_MINUTES });
}
