/** One course from the enrolled-courses response (the fields we read). */
export interface MoodleEnrolledCourse {
  /** Moodle `course.id`, the cache and catalog key. */
  id?: number | null;
  fullname?: string | null;
  shortname?: string | null;
  /** Epoch seconds, as Moodle emits. `0` means "unset". */
  startdate?: number | null;
  enddate?: number | null;
  visible?: boolean | null;
  hidden?: boolean | null;
  /** Display string, e.g. `"Học kỳ 1"`. */
  coursecategory?: string | null;
}
