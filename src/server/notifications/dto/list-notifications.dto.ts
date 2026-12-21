
/** Query params for `GET /notifications`. */
export class ListNotificationsDto {
  /** Page size. */
  limit?: number = 20;

  /**
   * How many notifications to skip.
   *
   * A plain offset: the inbox is a small, bounded list sorted newest-first, so
   * the extra machinery of a keyset cursor buys nothing here.
   */
  offset?: number = 0;
}
