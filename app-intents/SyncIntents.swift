import AppIntents
internal import ExpoAppIntents

// The campus fetch runs in JS, so each intent opens the app and hands the work over; JS queues the sync (src/lib/intents.ts).
struct SyncTimetableIntent: AppIntent {
  static let title: LocalizedStringResource = "Sync timetable"
  static let description = IntentDescription("Fetch the latest class timetable from the campus.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(name: "syncTt", params: [:])
    return .result()
  }
}

struct SyncExamsIntent: AppIntent {
  static let title: LocalizedStringResource = "Sync exams"
  static let description = IntentDescription("Fetch the latest exam schedule from the campus.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(name: "syncEx", params: [:])
    return .result()
  }
}

struct SyncLmsIntent: AppIntent {
  static let title: LocalizedStringResource = "Sync LMS"
  static let description = IntentDescription("Fetch the latest assignments and deadlines from the LMS.")
  static let openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    await AppIntentDispatcher.shared.dispatch(name: "syncLms", params: [:])
    return .result()
  }
}
